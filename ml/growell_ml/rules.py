"""The Part C cause rules, in Python.

A line-for-line copy of supabase/functions/_shared/causes.ts, so the
notebooks can measure the rules on labelled data and try better
thresholds. tests/test_rules.py checks that this copy gives exactly the
same answers as the TypeScript on saved cases (ml/tests/rule_cases.json).

Every number the rules use is in THRESHOLDS, so notebook 03 can try other
values without editing the rules.

Features use the dataset's snake_case names (see features.FEATURES).
"""
from __future__ import annotations

import math
from copy import deepcopy

CAUSE_KEYS = [
    "drought",
    "excess_rainfall",
    "pest_disease",
    "nutrient",
    "weeds",
    "natural_senescence",
    "harvest_or_clearing",
    "data_problem",
    "boundary",
]

# The values in causes.ts today. Names say where each is used.
THRESHOLDS: dict[str, float] = {
    # data problem
    "cloud_heavy_pct": 30, "cloud_some_pct": 15, "few_clear_pixels": 6, "big_sudden_drop_pct": 45,
    # drought
    "rain_ratio_very_low": 0.4, "rain_ratio_low": 0.7, "rain14_low_mm": 10,
    "dry_days_long": 10, "dry_days_some": 7, "ndmi_dry": 0.05, "hot_tmax": 30,
    # too much rain
    "rain7_heavy_mm": 60, "rain7_lot_mm": 35, "rain_ratio_wet": 1.8,
    # pests and disease
    "rain_ratio_normal_low": 0.7, "rain_ratio_normal_high": 1.5,
    # patches
    "field_wide_share": 0.6, "patchy_share_min": 0.1, "patchy_sd_min": 0.06,
    # nutrient
    "red_edge_ratio_low": 0.45, "gentle_drop_pct": 25,
    # ripening
    "ripe_stage": 0.85, "ripening_stage": 0.75,
    # harvest
    "harvest_ndvi": 0.25, "harvest_stage": 0.9,
    # boundary
    "boundary_sd": 0.18, "small_field_ha": 0.25,
}


def _plain_sum(values) -> float:
    """Adds left to right like JavaScript's reduce. Python's sum() is more
    accurate since 3.12, which changes the last digit and so breaks ties
    differently from the app."""
    total = 0.0
    for v in values:
        total += v
    return total


def _has(v) -> bool:
    return v is not None and not (isinstance(v, float) and math.isnan(v))


def _ratio(e, T):
    r14, n14 = e.get("rain_14"), e.get("rain_14_normal")
    if not _has(r14) or not _has(n14) or n14 < 5:
        return None
    return r14 / n14


def _field_wide(e, T):
    s = e.get("share_below")
    return _has(s) and s >= T["field_wide_share"]


def _patchy(e, T):
    s, sd = e.get("share_below"), e.get("ndvi_sd")
    return _has(s) and T["patchy_share_min"] <= s < T["field_wide_share"] and (not _has(sd) or sd >= T["patchy_sd_min"])


def rule_data_problem(e, T):
    s = 0.05
    cloud, clear = e.get("cloud_pct"), e.get("clear_pixels")
    if _has(cloud) and cloud > T["cloud_heavy_pct"]:
        s += 0.6
    elif _has(cloud) and cloud > T["cloud_some_pct"]:
        s += 0.25
    if _has(clear) and clear < T["few_clear_pixels"]:
        s += 0.35
    if e.get("approximate"):
        s += 0.2
    if e["drop_pct"] >= T["big_sudden_drop_pct"] and _has(cloud) and cloud > 10:
        s += 0.15
    return s


def rule_drought(e, T):
    s = 0.05
    ratio = _ratio(e, T)
    r14 = e.get("rain_14")
    if ratio is not None and ratio < T["rain_ratio_very_low"]:
        s += 0.6
    elif ratio is not None and ratio < T["rain_ratio_low"]:
        s += 0.3
    elif ratio is None and _has(r14) and r14 < T["rain14_low_mm"]:
        s += 0.35
    dry = e.get("days_since_rain")
    if _has(dry) and dry >= T["dry_days_long"]:
        s += 0.3
    elif _has(dry) and dry >= T["dry_days_some"]:
        s += 0.15
    if _has(e.get("ndmi")) and e["ndmi"] < T["ndmi_dry"]:
        s += 0.25
    if _has(e.get("tmax_7")) and e["tmax_7"] >= T["hot_tmax"]:
        s += 0.1
    if s > 0.3 and _field_wide(e, T):
        s += 0.1
    return s


def rule_excess_rain(e, T):
    s = 0.03
    ratio = _ratio(e, T)
    r7 = e.get("rain_7")
    if _has(r7) and r7 >= T["rain7_heavy_mm"]:
        s += 0.55
    elif _has(r7) and r7 >= T["rain7_lot_mm"]:
        s += 0.3
    if ratio is not None and ratio >= T["rain_ratio_wet"]:
        s += 0.25
    if s > 0.2 and _patchy(e, T):
        s += 0.15
    return s


def rule_pest_disease(e, T):
    s = 0.12
    if _patchy(e, T):
        s += 0.4
    ratio = _ratio(e, T)
    r14, r7 = e.get("rain_14"), e.get("rain_7")
    if ratio is not None and T["rain_ratio_normal_low"] <= ratio <= T["rain_ratio_normal_high"]:
        s += 0.25
    elif ratio is None and _has(r14) and r14 >= 10 and (not _has(r7) or r7 < T["rain7_lot_mm"]):
        s += 0.15
    return s


def rule_nutrient(e, T):
    s = 0.05
    ndre, ndvi = e.get("ndre"), e["ndvi"]
    if _has(ndre) and ndvi > 0.2 and ndre / ndvi < T["red_edge_ratio_low"]:
        s += 0.35
    ratio = _ratio(e, T)
    if _field_wide(e, T) and e["drop_pct"] < T["gentle_drop_pct"] and (
        ratio is None or T["rain_ratio_normal_low"] <= ratio <= T["rain_ratio_normal_high"]
    ):
        s += 0.15
    st = e.get("stage_fraction")
    if _has(st) and 0.3 <= st <= 0.7:
        s += 0.05
    return s


def rule_weeds(e, T):
    s = 0.03
    st, sd = e.get("stage_fraction"), e.get("ndvi_sd")
    if _has(st) and st < 0.35 and _has(sd) and sd >= 0.1 and e["drop_pct"] < 25:
        s += 0.12
    w = e.get("weed_score")
    if _has(w) and w > 0:
        s += 0.5 * w
    return s


def rule_ripening(e, T):
    s = 0.0
    st = e.get("stage_fraction")
    if not e.get("perennial") and _has(st):
        if st >= T["ripe_stage"]:
            s += 0.8
        elif st >= T["ripening_stage"]:
            s += 0.4
        if s > 0 and _field_wide(e, T):
            s += 0.1
    return s


def rule_harvest(e, T):
    s = 0.02
    if e["drop_pct"] >= T["big_sudden_drop_pct"] and e["ndvi"] < T["harvest_ndvi"]:
        s += 0.55
    st = e.get("stage_fraction")
    if not e.get("perennial") and _has(st) and st >= T["harvest_stage"] and e["ndvi"] < 0.3:
        s += 0.3
    sb = e.get("share_below")
    if s > 0.2 and _has(sb) and sb >= 0.8:
        s += 0.1
    return s


def rule_boundary(e, T):
    s = 0.02
    sd, area = e.get("ndvi_sd"), e.get("area_ha")
    if _has(sd) and sd >= T["boundary_sd"]:
        s += 0.2
    if _has(area) and area < T["small_field_ha"]:
        s += 0.08
    return s


RULES = [
    ("data_problem", rule_data_problem),
    ("drought", rule_drought),
    ("excess_rainfall", rule_excess_rain),
    ("pest_disease", rule_pest_disease),
    ("nutrient", rule_nutrient),
    ("weeds", rule_weeds),
    ("natural_senescence", rule_ripening),
    ("harvest_or_clearing", rule_harvest),
    ("boundary", rule_boundary),
]


def scores(e: dict, thresholds: dict | None = None) -> dict[str, float]:
    """Raw score per cause (before turning into percentages)."""
    T = THRESHOLDS if thresholds is None else {**THRESHOLDS, **thresholds}
    return {key: max(0.0, fn(e, T)) for key, fn in RULES}


def rank_causes(e: dict, thresholds: dict | None = None) -> list[dict]:
    """Same output as rankCauses() in causes.ts: whole percentages adding to
    100, best first; the top three plus any other cause above 10%."""
    sc = scores(e, thresholds)
    total = _plain_sum(sc.values()) or 1.0
    return rank_shares({k: sc[k] / total for k, _ in RULES})


def rank_shares(shares: dict[str, float]) -> list[dict]:
    """Shares (0 to 1, in rule order) to the ranked whole percentages the app
    shows. Same as rankShares() in causes.ts. Used by the rules and by the
    Part G model."""
    order = [k for k, _ in RULES]
    items = [{"cause": k, "pct": shares[k] * 100} for k in order]
    # JavaScript's sort is stable: equal percentages keep the rule order.
    items.sort(key=lambda c: -c["pct"])
    floors = [math.floor(c["pct"]) for c in items]
    spare = 100 - int(_plain_sum(floors))
    by_remainder = sorted(range(len(items)), key=lambda i: -(items[i]["pct"] - floors[i]))
    for i in by_remainder:
        if spare <= 0:
            break
        floors[i] += 1
        spare -= 1
    out = [{"cause": c["cause"], "pct": floors[i], "rank": i + 1} for i, c in enumerate(items)]
    return [c for c in out if c["rank"] <= 3 or c["pct"] > 10]


def top_cause(e: dict, thresholds: dict | None = None) -> str:
    return rank_causes(e, thresholds)[0]["cause"]


def probabilities(e: dict, thresholds: dict | None = None) -> dict[str, float]:
    """Each cause's share of the total score (0 to 1). For calibration charts."""
    sc = scores(e, thresholds)
    total = _plain_sum(sc.values()) or 1.0
    return {k: v / total for k, v in sc.items()}


def old_rule(e: dict) -> str:
    """Growell's first rule (before Part C), from the first commit's
    daily-pipeline: rain on the image day under 3 mm is drought, over 12 mm
    is too much rain, anything else is pests or disease; near harvest
    (85% of the season) it is ripening."""
    st = e.get("stage_fraction")
    if _has(st) and st >= 0.85 and not e.get("perennial"):
        return "natural_senescence"
    rain = e.get("rain_1d")
    if not _has(rain):
        return "pest_disease"
    if rain < 3:
        return "drought"
    if rain > 12:
        return "excess_rainfall"
    return "pest_disease"


def with_thresholds(**changes) -> dict:
    t = deepcopy(THRESHOLDS)
    t.update(changes)
    return t
