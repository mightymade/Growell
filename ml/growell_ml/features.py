"""Features for one drop, computed the same way the app computes them.

The app (supabase/functions/daily-pipeline and _shared/evidence.ts):
- keeps readings with cloud at most 40%;
- compares each new reading with the mean of up to 30 earlier readings and
  calls it a drop at 15% or more (with at least 3 earlier readings);
- sums rain over 7, 14 and 30 days ending on the image date, but only if at
  least 80% of those days are known;
- "usual rain" is the mean of the same 14 or 30 days in each of the 10
  previous years (needs at least 5 years);
- "days since rain" counts back to the last day with 5 mm or more.

Keep this file in step with those files. The tests check the edge cases.
"""
from __future__ import annotations

import json
import math
import re
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

# The model's inputs, in a fixed order. Names match drop_evidence columns
# (patch_014) and the export view ml.drop_events (patch_017).
FEATURES = [
    "ndvi", "baseline_ndvi", "drop_pct", "cloud_pct", "clear_pixels", "approximate", "area_ha",
    "ndvi_sd", "share_below", "ndmi", "ndre",
    "rain_7", "rain_14", "rain_30", "rain_14_normal", "rain_30_normal", "days_since_rain", "tmax_7",
    "stage_fraction", "perennial",
]
# Also kept: rain on the image day (only the old rule uses it).
EXTRA = ["rain_1d"]

DROP_THRESHOLD_PCT = 15
CLOUD_LIMIT_PCT = 40
MIN_HISTORY = 3
HISTORY_N = 30
GOOD_RAIN_MM = 5
NORMAL_YEARS = 10
COOLDOWN_DAYS = 14  # the app raises no new alert for a field within 14 days of an unanswered one


def _d(s) -> date:
    return s if isinstance(s, date) else date.fromisoformat(str(s)[:10])


# ---- Crops (read from the app's own list, so names and days always match) ----

def load_crops(repo_root: str | Path) -> dict[str, dict]:
    """Parses UGANDA_CROPS from supabase/functions/_shared/crops.ts."""
    text = (Path(repo_root) / "supabase/functions/_shared/crops.ts").read_text()
    out = {}
    for m in re.finditer(r'\{\s*name:\s*"([^"]+)",\s*group:\s*"([^"]+)",\s*days:\s*(\d+)([^}]*)\}', text):
        name, group, days, rest = m.group(1), m.group(2), int(m.group(3)), m.group(4)
        out[name.lower()] = {"name": name, "group": group, "days": days, "perennial": "perennial: true" in rest}
    return out


def long_lived(crop: dict | None) -> bool:
    return bool(crop) and (crop["perennial"] or crop["days"] >= 365 or crop["group"] in ("Fodder", "Bananas"))


# ---- Rain -------------------------------------------------------------------

def sum_window(daily: dict[date, float], end: date, days: int) -> float | None:
    """Rain over `days` days ending on `end`, or None if under 80% of days are known."""
    vals = [daily[end - timedelta(days=k)] for k in range(days) if (end - timedelta(days=k)) in daily]
    if len(vals) < days * 0.8:
        return None
    total = 0.0
    for v in vals:
        total += v
    return total


def days_since_rain(daily: dict[date, float], end: date) -> int | None:
    """Days since the last day with 5 mm or more, looking back 30 days, as the app does."""
    rows = sorted((d, mm) for d, mm in daily.items() if end - timedelta(days=29) <= d <= end)
    if len(rows) < 7:
        return None
    for d, mm in reversed(rows):
        if mm >= GOOD_RAIN_MM:
            return (end - d).days
    return len(rows)


def usual_rain(daily: dict[date, float], end: date, days: int) -> float | None:
    """Mean rain over the same `days` days in each of the previous 10 years (at least 5 years)."""
    sums = []
    for y in range(end.year - NORMAL_YEARS, end.year):
        try:
            e = end.replace(year=y)
        except ValueError:  # 29 February in a year without one
            e = date(y, 2, 28)
        s = sum_window(daily, e, days)
        if s is not None:
            sums.append(s)
    if len(sums) < 5:
        return None
    total = 0.0
    for v in sums:
        total += v
    return total / len(sums)


def weather_features(rain: dict[date, float], tmax: dict[date, float], image_date) -> dict:
    end = _d(image_date)
    t7 = [tmax[end - timedelta(days=k)] for k in range(7) if (end - timedelta(days=k)) in tmax]
    return {
        "rain_1d": rain.get(end),
        "rain_7": sum_window(rain, end, 7),
        "rain_14": sum_window(rain, end, 14),
        "rain_30": sum_window(rain, end, 30),
        "rain_14_normal": usual_rain(rain, end, 14),
        "rain_30_normal": usual_rain(rain, end, 30),
        "days_since_rain": days_since_rain(rain, end),
        "tmax_7": max(t7) if t7 else None,
    }


# ---- Drops --------------------------------------------------------------------

def share_below_from_histogram(hist: list[list[float]] | None, baseline: float) -> float | None:
    """Share of clear pixels with NDVI more than 20% below the baseline.
    hist is Earth Engine's fixedHistogram output: [[bin_start, count], ...]."""
    if not hist:
        return None
    cut = baseline * 0.8
    total = below = 0.0
    width = hist[1][0] - hist[0][0] if len(hist) > 1 else 0.02
    for start, count in hist:
        total += count
        if start + width <= cut:
            below += count
        elif start < cut:
            below += count * (cut - start) / width  # part of the bin, spread evenly
    return below / total if total > 0 else None


def detect_drops(readings: pd.DataFrame) -> pd.DataFrame:
    """Readings for ONE place: columns date, ndvi, cloud_pct (and any others).
    Returns one row per drop the app would have flagged, with baseline_ndvi
    and drop_pct, keeping at most one per 14 days (as the app does)."""
    r = readings[readings["cloud_pct"].fillna(0) <= CLOUD_LIMIT_PCT].sort_values("date").reset_index(drop=True)
    out = []
    last_event: date | None = None
    for i in range(len(r)):
        prior = r.iloc[max(0, i - HISTORY_N):i]
        if len(prior) < MIN_HISTORY:
            continue
        baseline = float(prior["ndvi"].mean())
        ndvi = float(r.loc[i, "ndvi"])
        drop = (baseline - ndvi) / baseline * 100 if baseline > 0 else 0
        if drop < DROP_THRESHOLD_PCT:
            continue
        d = _d(r.loc[i, "date"])
        if last_event and (d - last_event).days < COOLDOWN_DAYS:
            continue
        last_event = d
        row = r.loc[i].to_dict()
        row.update({"baseline_ndvi": baseline, "drop_pct": drop, "event_index": i})
        out.append(row)
    return pd.DataFrame(out)


def stage_fraction(planted: date | None, image: date, crop: dict | None) -> float | None:
    if not planted or not crop or long_lived(crop):
        return None
    return (image - planted).days / crop["days"]


def season_of(d, zone: str = "bimodal") -> str:
    """A season label for splitting train and test by season, e.g. '2022A'."""
    d = _d(d)
    if zone == "unimodal":
        return f"{d.year}"
    return f"{d.year}{'A' if d.month <= 7 else 'B'}"


def clean(v):
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    return v


def parse_histogram(cell) -> list | None:
    """Earth Engine's histogram column comes back as text like [[-0.2, 0], [-0.18, 3], ...]."""
    if cell is None or isinstance(cell, float) or cell == "":
        return None
    try:
        return json.loads(cell)
    except (TypeError, ValueError):
        return None
