"""Labels for drops.

Two kinds:
- FARMER labels: the cause a farmer picked when answering an alert in
  Growell (farmer_feedback.actual_cause_key). These are the real thing.
- WEAK labels: for sample places across Uganda with no farmer, a cause is
  guessed from information the model's features do NOT contain:
    * what happened AFTER the drop (did health bounce back on the next
      clear image? did the field stay bare?);
    * documented dry seasons from FEWS NET reports, confirmed by CHIRPS
      rainfall at that place (features use ERA5-Land rain, not CHIRPS);
    * the season calendar for the area (same dates as the app).
  Weak labels are only made for causes that can be told apart this way:
  data_problem, harvest_or_clearing, natural_senescence, drought and
  excess_rainfall. Pests, nutrients, weeds and boundary problems can only
  come from farmers. Every weak label says which rule made it.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd

from .features import _d, sum_window, usual_rain


# ---- Season calendar (copy of supabase/functions/_shared/seasons.ts) ----------
# (kind, from (month, day), to (month, day)). test_labels.py checks this
# against the TypeScript.
BIMODAL = [
    ("dry", (1, 1), (2, 14)), ("prepare", (2, 15), (2, 29)), ("plant", (3, 1), (4, 15)), ("grow", (4, 16), (5, 31)),
    ("harvest", (6, 1), (7, 15)), ("dry", (7, 16), (8, 10)), ("prepare", (8, 11), (8, 31)), ("plant", (9, 1), (9, 30)),
    ("grow", (10, 1), (11, 15)), ("harvest", (11, 16), (12, 31)),
]
UNIMODAL = [
    ("dry", (1, 1), (3, 15)), ("prepare", (3, 16), (4, 10)), ("plant", (4, 11), (5, 31)), ("grow", (6, 1), (8, 31)),
    ("harvest", (9, 1), (11, 30)), ("dry", (12, 1), (12, 31)),
]


def zone_for(lat: float, lon: float) -> str:
    if not (-1.6 <= lat <= 4.4 and 29.4 <= lon <= 35.1):
        return "outside"
    return "unimodal" if lat >= 3 else "bimodal"


def phase_for(zone: str, d) -> str | None:
    d = _d(d)
    v = d.month * 100 + d.day
    table = UNIMODAL if zone == "unimodal" else BIMODAL if zone == "bimodal" else []
    for kind, f, t in table:
        if f[0] * 100 + f[1] <= v <= t[0] * 100 + t[1]:
            return kind
    return None


# ---- Documented dry seasons (FEWS NET) --------------------------------------------

@dataclass(frozen=True)
class DryWindow:
    start: date
    end: date
    region: str  # "bimodal", "karamoja" or "north_east"
    note: str
    source: str


# Only windows a FEWS NET report states plainly. Region boxes are rough.
DRY_WINDOWS = [
    DryWindow(date(2022, 3, 1), date(2022, 6, 30), "bimodal",
              "Below-average March to June 2022 first-season rain in bimodal areas; harvest about 30 to 50% of normal.",
              "https://fews.net/east-africa/uganda/food-security-outlook-update/august-2022"),
    *[DryWindow(date(y, 4, 1), date(y, 9, 30), "karamoja",
                f"Karamoja: below-average rainfall seasons 2020 to 2022 (this is {y}).",
                "https://fews.net/east-africa/uganda/food-security-outlook-update/april-2023") for y in (2020, 2021, 2022)],
    DryWindow(date(2023, 3, 1), date(2023, 4, 30), "north_east",
              "Dry spell in March and April 2023 delayed ploughing and planting in much of northern and eastern Uganda.",
              "https://fews.net/east-africa/uganda/food-security-outlook-update/april-2023"),
    DryWindow(date(2024, 3, 1), date(2024, 5, 31), "bimodal",
              "Below-average and erratic March to May 2024 first-season rain (local, mixed results).",
              "https://fews.net/east-africa/uganda/food-security-outlook/june-2024"),
]


def in_region(region: str, lat: float, lon: float) -> bool:
    if region == "karamoja":
        return 1.4 <= lat <= 4.3 and 33.3 <= lon <= 35.1
    if region == "north_east":
        return lat >= 2.0 or lon >= 33.3
    if region == "bimodal":
        return zone_for(lat, lon) == "bimodal"
    return False


def dry_window_for(d, lat: float, lon: float) -> DryWindow | None:
    d = _d(d)
    for w in DRY_WINDOWS:
        if w.start <= d <= w.end and in_region(w.region, lat, lon):
            return w
    return None


# ---- Weak labels --------------------------------------------------------------------

# Rules, in the order they are tried (the first that fits wins).
DATA_CLOUD_PCT = 20       # the drop image was this cloudy, or had few clear pixels ...
DATA_FEW_PIXELS = 10
DATA_RECOVERY = 0.92      # ... and the next clear image (within 20 days) was back near normal
HARVEST_NDVI = 0.30       # stayed this bare for the next readings over 3+ weeks
SENESCENCE_PHASES = ("harvest",)
DROUGHT_CHIRPS_RATIO = 0.6
EXCESS_CHIRPS_7D_MM = 70
EXCESS_CHIRPS_RATIO = 2.0


def weak_label(event: dict, later: pd.DataFrame, lat: float, lon: float, chirps: dict[date, float]) -> tuple[str | None, str]:
    """(cause, rule) for one drop at a sample place, or (None, reason).

    event: the drop row (date, ndvi, baseline_ndvi, drop_pct, cloud_pct, clear_pixels).
    later: readings AFTER the drop (date, ndvi, cloud_pct), sorted.
    chirps: CHIRPS daily rain at this place {date: mm}, with 10 earlier years for the usual amount.
    """
    d = _d(event["date"])
    zone = zone_for(lat, lon)
    phase = phase_for(zone, d)
    base = float(event["baseline_ndvi"])
    clear_later = later[(later["cloud_pct"].fillna(100) <= 10) & (later["date"].map(_d) <= d + timedelta(days=20))]

    cloud = event.get("cloud_pct")
    pixels = event.get("clear_pixels")
    if ((cloud is not None and cloud >= DATA_CLOUD_PCT) or (pixels is not None and pixels < DATA_FEW_PIXELS)) and len(clear_later) > 0:
        if float(clear_later.iloc[0]["ndvi"]) >= DATA_RECOVERY * base:
            return "data_problem", "cloudy or thin image, and the next clear image was back to normal within 20 days"

    next3 = later[later["date"].map(_d) <= d + timedelta(days=40)].head(3)
    if float(event["ndvi"]) < HARVEST_NDVI and len(next3) >= 2 and (next3["ndvi"] < HARVEST_NDVI).all() \
            and (_d(next3.iloc[-1]["date"]) - d).days >= 21 and phase in ("harvest", "dry", "grow"):
        return "harvest_or_clearing", "went bare and stayed bare for 3+ weeks, in or after the growing season"

    recovered = len(clear_later) > 0 and float(clear_later.iloc[0]["ndvi"]) >= DATA_RECOVERY * base

    if phase in SENESCENCE_PHASES and not recovered and float(event["drop_pct"]) < 45:
        return "natural_senescence", f"gradual drop in the area's usual harvest time ({zone})"

    if phase in ("plant", "grow") and not recovered:
        w = dry_window_for(d, lat, lon)
        c30, n30 = sum_window(chirps, d, 30), usual_rain(chirps, d, 30)
        if w and c30 is not None and n30 and c30 <= DROUGHT_CHIRPS_RATIO * n30:
            return "drought", f"inside a FEWS NET dry season ({w.source}) and CHIRPS rain {c30:.0f} mm vs usual {n30:.0f} mm in 30 days"
        c7, n7 = sum_window(chirps, d, 7), usual_rain(chirps, d, 7)
        if c7 is not None and n7 and c7 >= EXCESS_CHIRPS_7D_MM and c7 >= EXCESS_CHIRPS_RATIO * n7:
            return "excess_rainfall", f"CHIRPS rain {c7:.0f} mm in 7 days, over twice the usual {n7:.0f} mm"

    return None, "no weak rule fits; left unlabelled"


LABEL_SOURCES = ("farmer", "weak")
