"""Typical NDVI and NDRE through the season, per crop group, learned from
readings with a known planting date (Growell's own fields) or a known
season start (sample maize places from WorldCereal, aligned to the area's
usual planting date).

The output has the same shape as CURVES in
supabase/functions/_shared/cropHealth.ts: points through the season
(0 = planting, 1 = harvest) with low / typical / high values. A group's
learned curve is only proposed when there is enough data at EVERY point.
"""
from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pandas as pd

# The app's curve groups (cropHealth.ts CURVE_FOR_GROUP).
CURVE_FOR_GROUP = {
    "Cereals": "cereals", "Beans and pulses": "pulses", "Roots and tubers": "roots", "Vegetables": "vegetables",
    "Cash crops": "cereals", "Oil crops": "cereals",
}
# What low / typical / high mean, as percentiles of healthy readings.
PCTL = {"low": 20, "typical": 50, "high": 90}
MIN_FIELDS = 30         # different places per curve
MIN_PER_POINT = 40      # readings near each point of the curve
WINDOW = 0.075          # readings within +/- 7.5% of the season count for a point


def current_curves(repo_root: str | Path) -> dict[str, list[tuple[float, float, float, float]]]:
    """Reads CURVES from cropHealth.ts, so the comparison is always against what the app uses now."""
    text = (Path(repo_root) / "supabase/functions/_shared/cropHealth.ts").read_text()
    block = text[text.index("const CURVES"):text.index("};", text.index("const CURVES"))]
    out = {}
    for m in re.finditer(r"(\w+):\s*\[(.*?)\],\n\s*(?://|\w+:|$)", block + "\n  end:", re.S):
        pts = re.findall(r"\[([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\]", m.group(2))
        if pts:
            out[m.group(1)] = [tuple(float(x) for x in p) for p in pts]
    return out


def learn_curves(readings: pd.DataFrame, points=(0, 0.15, 0.3, 0.45, 0.6, 0.8, 1.0), value: str = "ndvi") -> pd.DataFrame:
    """readings: columns curve (cereals, pulses...), place_id, stage_fraction, and `value`.
    Returns one row per curve and point with low / typical / high, the count,
    and how many places it came from."""
    rows = []
    for curve, g in readings.dropna(subset=["stage_fraction", value]).groupby("curve"):
        for x in points:
            near = g[(g["stage_fraction"] - x).abs() <= WINDOW]
            vals = near[value].to_numpy()
            rows.append({
                "curve": curve, "point": x, "n": len(vals), "places": near["place_id"].nunique(),
                **({k: float(np.percentile(vals, p)) for k, p in PCTL.items()} if len(vals) else {k: np.nan for k in PCTL}),
            })
    return pd.DataFrame(rows)


def good_enough(learned: pd.DataFrame) -> dict[str, bool]:
    out = {}
    for curve, g in learned.groupby("curve"):
        out[curve] = bool((g["n"] >= MIN_PER_POINT).all() and g["places"].max() >= MIN_FIELDS and g["places"].min() >= MIN_FIELDS // 2)
    return out


def compare(learned: pd.DataFrame, current: dict) -> pd.DataFrame:
    """Learned values next to the app's current ones at the app's own points."""
    rows = []
    for curve, pts in current.items():
        g = learned[learned["curve"] == curve].sort_values("point")
        if g.empty:
            continue
        for f, lo, ty, hi in pts:
            interp = {k: float(np.interp(f, g["point"], g[k])) if g[k].notna().all() else np.nan for k in PCTL}
            rows.append({"curve": curve, "point": f, "app_low": lo, "learned_low": interp["low"], "app_typical": ty,
                         "learned_typical": interp["typical"], "app_high": hi, "learned_high": interp["high"]})
    return pd.DataFrame(rows)


def proposed_ts(learned: pd.DataFrame, current: dict, ok: dict[str, bool]) -> str:
    """TypeScript for CURVES: learned values where good enough, the app's
    current ones otherwise, with a comment saying which is which."""
    lines = ["const CURVES: Record<string, Curve> = {"]
    for curve, pts in current.items():
        g = learned[learned["curve"] == curve].sort_values("point")
        use = ok.get(curve, False)
        lines.append(f"  // {curve}: {'LEARNED from Ugandan data (notebook 02)' if use else 'unchanged: not enough data yet'}")
        lines.append(f"  {curve}: [")
        for f, lo, ty, hi in pts:
            if use:
                lo, ty, hi = (round(float(np.interp(f, g['point'], g[k])), 2) for k in ("low", "typical", "high"))
                lo, ty = min(lo, ty), max(ty, lo)
                hi = max(hi, ty)
            lines.append(f"    [{f}, {lo}, {ty}, {hi}],")
        lines.append("  ],")
    lines.append("};")
    return "\n".join(lines)
