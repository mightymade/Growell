"""Builds the one table Part G trains on: one row per drop, with the Part C
features, a label and where the label came from.

Inputs (all CSV):
- Growell's own drops: export of the view ml.drop_events (patch_017).
- Sample places across Uganda, exported from Earth Engine by gee.py:
  places, Sentinel-2 readings, ERA5-Land weather (features), CHIRPS rain
  (labels only).
"""
from __future__ import annotations

from datetime import date

import pandas as pd

from .features import FEATURES, _d, clean, detect_drops, parse_histogram, season_of, share_below_from_histogram, weather_features
from .labels import weak_label, zone_for

COLUMNS = (["source", "place_id", "season", "date", "lat_r", "lon_r", "zone", "crop_group"] + FEATURES
           + ["rain_1d", "weed_score", "label", "label_source", "label_rule"])

FARMER_SKIP = {None, "", "not_sure", "unknown"}


def _round_loc(v: float) -> float:
    return round(round(float(v) / 0.05) * 0.05, 2)  # about 5 km


def from_growell(drops: pd.DataFrame) -> pd.DataFrame:
    """Rows from ml.drop_events. Only drops a farmer answered with a cause
    are labelled; the rest are kept unlabelled (they still show how often
    each kind of drop happens)."""
    if drops is None or drops.empty:
        return pd.DataFrame(columns=COLUMNS)
    d = drops.copy()
    out = pd.DataFrame({
        "source": "growell",
        "place_id": d["field_hash"],
        "season": [season_of(x, zone_for(la, lo)) for x, la, lo in zip(d["date_detected"], d["lat_r"], d["lon_r"])],
        "date": d["date_detected"].astype(str).str[:10],
        "lat_r": d["lat_r"], "lon_r": d["lon_r"],
        "zone": [zone_for(la, lo) for la, lo in zip(d["lat_r"], d["lon_r"])],
        "crop_group": d.get("crop_group"),
    })
    for f in FEATURES + ["rain_1d", "weed_score"]:
        out[f] = d[f] if f in d else None
    key = d.get("actual_cause_key")
    out["label"] = [None if k in FARMER_SKIP or pd.isna(k) else k for k in (key if key is not None else [None] * len(d))]
    out["label_source"] = ["farmer" if lab else None for lab in out["label"]]
    out["label_rule"] = ["farmer's answer in Growell" if lab else None for lab in out["label"]]
    return out[COLUMNS]


def _daily(df: pd.DataFrame, col: str) -> dict[str, dict[date, float]]:
    out: dict[str, dict[date, float]] = {}
    for pid, g in df.dropna(subset=[col]).groupby("place_id"):
        out[pid] = {_d(x): float(v) for x, v in zip(g["date"], g[col])}
    return out


def from_samples(places: pd.DataFrame, s2: pd.DataFrame, era5: pd.DataFrame, chirps: pd.DataFrame, log=print) -> pd.DataFrame:
    s2 = s2.copy()
    s2["ndvi"] = s2["ndvi_mean"]
    s2["ndvi_sd"] = s2["ndvi_stdDev"]
    s2["clear_pixels"] = s2["ndvi_count"]
    s2["cloud_pct"] = 100 * (1 - s2["ndvi_count"] / s2["all_count"].where(s2["all_count"] > 0))
    s2["ndre"] = s2["ndre_mean"]
    s2["ndmi"] = s2["ndmi_mean"]
    s2 = s2.dropna(subset=["ndvi"])
    # Two satellite tiles can cover one place on one day: keep the clearer one.
    s2 = s2.sort_values("clear_pixels").drop_duplicates(["place_id", "date"], keep="last")

    rain, tmax, crain = _daily(era5, "rain"), _daily(era5, "tmax"), _daily(chirps, "rain")
    rows = []
    for _, p in places.iterrows():
        pid, lat, lon = p["place_id"], float(p["lat"]), float(p["lon"])
        zone = zone_for(lat, lon)
        series = s2[s2["place_id"] == pid].sort_values("date").reset_index(drop=True)
        if len(series) < 4:
            continue
        events = detect_drops(series)
        usable = series[series["cloud_pct"].fillna(0) <= 40].reset_index(drop=True)
        for _, ev in events.iterrows():
            d = _d(ev["date"])
            later = usable[usable["date"].map(_d) > d]
            w = weather_features(rain.get(pid, {}), tmax.get(pid, {}), d)
            label, rule = weak_label(ev.to_dict(), later, lat, lon, crain.get(pid, {}))
            row = {
                "source": "sample", "place_id": pid, "season": season_of(d, zone), "date": d.isoformat(),
                "lat_r": _round_loc(lat), "lon_r": _round_loc(lon), "zone": zone, "crop_group": None,
                "ndvi": float(ev["ndvi"]), "baseline_ndvi": float(ev["baseline_ndvi"]), "drop_pct": float(ev["drop_pct"]),
                "cloud_pct": clean(ev.get("cloud_pct")), "clear_pixels": clean(ev.get("clear_pixels")),
                "approximate": False, "area_ha": 1.0,
                "ndvi_sd": clean(ev.get("ndvi_sd")),
                "share_below": share_below_from_histogram(parse_histogram(ev.get("histogram")), float(ev["baseline_ndvi"])),
                "ndmi": clean(ev.get("ndmi")), "ndre": clean(ev.get("ndre")),
                **w,
                # No planting date for sample places. Left empty on purpose:
                # guessing it from the calendar would leak into the labels.
                "stage_fraction": None, "perennial": False, "weed_score": None,
                "label": label, "label_source": "weak" if label else None, "label_rule": rule,
            }
            rows.append(row)
    log(f"{len(places)} places -> {len(rows)} drops found")
    return pd.DataFrame(rows, columns=COLUMNS)


def summary(ds: pd.DataFrame) -> pd.DataFrame:
    """Labelled drops per cause and source. Zeros are shown, not hidden."""
    from .rules import CAUSE_KEYS

    t = (ds.dropna(subset=["label"]).groupby(["label", "label_source"]).size().unstack(fill_value=0)
         .reindex(CAUSE_KEYS, fill_value=0))
    for c in ("farmer", "weak"):
        if c not in t:
            t[c] = 0
    t = t[["farmer", "weak"]]
    t["total"] = t.sum(axis=1)
    t.loc["all causes"] = t.sum()
    t.loc["unlabelled drops"] = [int((ds["label"].isna() & (ds["source"] == "growell")).sum()),
                                 int((ds["label"].isna() & (ds["source"] == "sample")).sum()),
                                 int(ds["label"].isna().sum())]
    return t
