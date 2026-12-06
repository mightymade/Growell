"""MADE-UP data with the same columns as the real exports, so the notebooks
can be run from start to finish without Earth Engine (to check the code,
or to see what the outputs look like).

Nothing made here is real. Every table it returns has a column
`DEMO_NOT_REAL = True`, and the notebooks print a warning when it is used.
NEVER use these numbers in a report.
"""
from __future__ import annotations

import json
from datetime import date, timedelta

import numpy as np
import pandas as pd


def _season_ndvi(d: date, zone: str) -> float:
    """A rough green-up and dry-down curve per season, plus a floor."""
    doy = d.timetuple().tm_yday
    if zone == "unimodal":
        peak = np.exp(-(((doy - 200) / 45) ** 2))
    else:
        peak = max(np.exp(-(((doy - 110) / 30) ** 2)), np.exp(-(((doy - 290) / 28) ** 2)) * 0.9)
    return 0.22 + 0.5 * peak


def make(n_places: int = 16, years=(2019, 2023), seed: int = 7):
    rng = np.random.default_rng(seed)
    places = []
    for i in range(n_places):
        north = i % 4 == 0
        lat = rng.uniform(3.1, 3.8) if north else rng.uniform(-0.5, 1.6)
        lon = rng.uniform(33.5, 34.3) if (north and i % 8 == 0) else rng.uniform(31.0, 33.9)
        places.append({"place_id": f"demo-{i + 1:04d}", "lat": lat, "lon": lon, "zone": int(north)})
    places = pd.DataFrame(places)

    s2, era5, chirps = [], [], []
    start, end = date(years[0] - 10, 1, 1), date(years[1], 12, 31)
    for _, p in places.iterrows():
        zone = "unimodal" if p["lat"] >= 3 else "bimodal"
        # Weather for 10 extra years, for the usual-rain numbers.
        d = start
        while d <= end:
            wet = (3 <= d.month <= 5 or 9 <= d.month <= 11) if zone == "bimodal" else (4 <= d.month <= 9)
            drought = d.year == 2022 and 3 <= d.month <= 6 and zone == "bimodal"
            mm = 0.0 if rng.random() > (0.45 if wet else 0.12) else float(rng.gamma(1.4, 7 if wet else 3))
            if drought:
                mm *= 0.15
            if d.year == 2020 and d.month == 5 and 5 <= d.day <= 9 and zone == "bimodal":
                mm += 25  # a very wet week
            era5.append({"place_id": p["place_id"], "date": d.isoformat(), "rain": mm * rng.uniform(0.7, 1.2), "tmax": 27 + rng.normal(0, 2) + (3 if drought else 0)})
            chirps.append({"place_id": p["place_id"], "date": d.isoformat(), "rain": mm})
            d += timedelta(days=1)
        # Satellite every 5 days from the first study year.
        d = date(years[0], 1, 3)
        while d <= end:
            base = _season_ndvi(d, zone)
            if d.year == 2022 and 4 <= d.month <= 6 and zone == "bimodal":
                base *= 0.65
            cloud = float(np.clip(rng.beta(1.2, 3) * 100, 0, 100))
            ndvi = base + rng.normal(0, 0.025)
            if cloud > 25:
                ndvi *= rng.uniform(0.55, 0.85)  # haze drags the reading down
            if d.month in (7, 12) and d.day > 20:
                ndvi = 0.18 + rng.normal(0, 0.02)  # harvested
            total = 100
            clear = int(total * (1 - cloud / 100))
            bins = np.arange(-0.2, 1.0, 0.02)
            counts = np.histogram(np.clip(rng.normal(ndvi, 0.06, clear), -0.2, 0.999), bins=np.append(bins, 1.0))[0]
            s2.append({
                "place_id": p["place_id"], "date": d.isoformat(), "ndvi_mean": ndvi, "ndvi_stdDev": float(rng.uniform(0.03, 0.12)),
                "ndvi_count": clear, "ndre_mean": ndvi * rng.uniform(0.45, 0.6), "ndmi_mean": ndvi * 0.4 - 0.05, "all_count": total,
                "histogram": json.dumps([[round(float(b), 2), int(c)] for b, c in zip(bins, counts)]),
            })
            d += timedelta(days=5)

    growell = []
    causes = ["drought", "pest_disease", "pest_disease", "nutrient", "weeds", "excess_rainfall", "data_problem", "not_sure", None]
    for i in range(40):
        c = causes[i % len(causes)]
        growell.append({
            "field_hash": f"f{i % 12:02d}", "date_detected": (date(2026, 3, 1) + timedelta(days=7 * i)).isoformat(),
            "lat_r": 0.35, "lon_r": 32.75, "crop_group": "Cereals", "ndvi": 0.42, "baseline_ndvi": 0.55, "drop_pct": 23.6,
            "cloud_pct": 5 if c != "data_problem" else 35, "clear_pixels": 60, "approximate": False, "area_ha": 0.5,
            "ndvi_sd": 0.12 if c == "pest_disease" else 0.05, "share_below": 0.3 if c == "pest_disease" else 0.7,
            "ndmi": 0.02 if c == "drought" else 0.2, "ndre": 0.15 if c == "nutrient" else 0.26,
            "rain_7": 80 if c == "excess_rainfall" else (0 if c == "drought" else 12), "rain_14": 3 if c == "drought" else 30,
            "rain_30": 60, "rain_14_normal": 35, "rain_30_normal": 80, "days_since_rain": 14 if c == "drought" else 3,
            "tmax_7": 29, "stage_fraction": 0.4, "perennial": False, "rain_1d": 0, "weed_score": 0.6 if c == "weeds" else None,
            "actual_cause_key": c,
        })
    out = [places, pd.DataFrame(s2), pd.DataFrame(era5), pd.DataFrame(chirps), pd.DataFrame(growell)]
    for t in out:
        t["DEMO_NOT_REAL"] = True
    return tuple(out)


def make_series(seed: int = 3) -> pd.DataFrame:
    """Made-up ml.ndvi_series export (Growell fields with planting dates)."""
    rng = np.random.default_rng(seed)
    rows = []
    for f in range(60):
        group = ["Cereals", "Beans and pulses", "Roots and tubers"][f % 3]
        days = {"Cereals": 120, "Beans and pulses": 90, "Roots and tubers": 300}[group]
        for k in range(0, days, 5):
            frac = k / days
            ndvi = 0.18 + 0.45 * np.sin(np.pi * min(frac * 1.1, 1)) ** 1.5 + rng.normal(0, 0.05)
            rows.append({"field_hash": f"s{f:03d}", "crop_type": {"Cereals": "Maize", "Beans and pulses": "Beans", "Roots and tubers": "Cassava"}[group],
                         "crop_group": group, "days_since_planting": k, "crop_days": days, "ndvi": ndvi, "ndre": ndvi * 0.55,
                         "is_approximate": False, "DEMO_NOT_REAL": True})
    return pd.DataFrame(rows)
