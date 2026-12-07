"""Scoring cause guesses honestly.

- Train and test are split by PLACE and SEASON, never row by row, so
  readings from one field never sit in both (that would flatter the score).
- Macro F1 is the main score: every cause counts the same, so getting the
  common cause right cannot hide getting the rare ones wrong.
- With few labels, results are shown with their counts and a warning.
"""
from __future__ import annotations

import hashlib
from itertools import product

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support

from .rules import CAUSE_KEYS, THRESHOLDS, old_rule, top_cause

MIN_ROWS_TO_SCORE = 30
MIN_PER_CAUSE = 5


def split_by_group(df: pd.DataFrame, test_share: float = 0.25, group_cols=("place_id", "season"), salt: str = "growell") -> pd.Series:
    """True for test rows. A group (place + season) is wholly in train or test,
    chosen by a hash so the split is the same on every run."""
    keys = df[list(group_cols)].astype(str).agg("|".join, axis=1)
    h = keys.map(lambda k: int(hashlib.sha256(f"{salt}:{k}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF)
    return h < test_share


def scores_table(y_true, y_pred, labels=None) -> dict:
    labels = labels or sorted(set(y_true) | set(y_pred))
    p, r, f, n = precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0)
    present = [lab for lab in labels if lab in set(y_true)]
    return {
        "n": len(y_true),
        "accuracy": float(accuracy_score(y_true, y_pred)) if len(y_true) else float("nan"),
        # Macro F1 over the causes that actually appear in the labels.
        "macro_f1": float(f1_score(y_true, y_pred, labels=present, average="macro", zero_division=0)) if present else float("nan"),
        "per_cause": pd.DataFrame({"precision": p, "recall": r, "f1": f, "count": n}, index=labels),
    }


def confusion(y_true, y_pred, labels=None) -> pd.DataFrame:
    labels = labels or sorted(set(y_true) | set(y_pred))
    return pd.DataFrame(confusion_matrix(y_true, y_pred, labels=labels), index=[f"true {x}" for x in labels], columns=labels)


def predict_rules(df: pd.DataFrame, thresholds: dict | None = None) -> list[str]:
    return [top_cause(row, thresholds) for row in df.to_dict("records")]


def predict_old(df: pd.DataFrame) -> list[str]:
    return [old_rule(row) for row in df.to_dict("records")]


def enough_data(df: pd.DataFrame, label_col: str = "label") -> tuple[bool, str]:
    counts = df[label_col].value_counts()
    if len(df) < MIN_ROWS_TO_SCORE:
        return False, f"Only {len(df)} labelled drops. At least {MIN_ROWS_TO_SCORE} are needed before any score means much."
    if (counts >= MIN_PER_CAUSE).sum() < 2:
        return False, f"Fewer than 2 causes have {MIN_PER_CAUSE} or more examples: {counts.to_dict()}."
    return True, ""


# ---- Better thresholds ------------------------------------------------------------

# Values to try for each threshold. Kept small and sensible: this is tuning
# the rules, not replacing them.
SEARCH_GRID = {
    "rain_ratio_very_low": [0.25, 0.3, 0.4, 0.5, 0.6],
    "rain_ratio_low": [0.6, 0.7, 0.8, 0.9],
    "dry_days_long": [7, 10, 14, 18],
    "rain7_heavy_mm": [40, 50, 60, 80, 100],
    "rain7_lot_mm": [20, 25, 35, 45],
    "rain_ratio_wet": [1.4, 1.6, 1.8, 2.2],
    "cloud_heavy_pct": [15, 20, 30, 40],
    "cloud_some_pct": [5, 10, 15, 20],
    "patchy_share_min": [0.05, 0.1, 0.2],
    "field_wide_share": [0.5, 0.6, 0.7, 0.8],
    "ripe_stage": [0.8, 0.85, 0.9],
    "harvest_ndvi": [0.2, 0.25, 0.3, 0.35],
    "big_sudden_drop_pct": [35, 45, 55],
    "red_edge_ratio_low": [0.35, 0.4, 0.45, 0.5],
}


def _macro(df, th, label_col):
    pred = predict_rules(df, th)
    present = sorted(set(df[label_col]))
    return f1_score(df[label_col], pred, labels=present, average="macro", zero_division=0)


def tune_thresholds(train: pd.DataFrame, label_col: str = "label", rounds: int = 2, folds: int = 3, log=print) -> dict:
    """Coordinate search: change one threshold at a time, keep a change only
    if the average macro F1 over grouped folds of the TRAINING data improves.
    The test set is never looked at here."""
    keys = train[["place_id", "season"]].astype(str).agg("|".join, axis=1)
    fold_of = keys.map(lambda k: int(hashlib.sha256(f"fold:{k}".encode()).hexdigest()[:8], 16) % folds)

    def cv(th):
        vals = [_macro(train[fold_of == f], th, label_col) for f in range(folds) if (fold_of == f).sum() > 0]
        return float(np.mean(vals)) if vals else 0.0

    best = dict(THRESHOLDS)
    best_score = cv(best)
    log(f"start: cross-validated macro F1 {best_score:.3f}")
    for r in range(rounds):
        changed = False
        for name, values in SEARCH_GRID.items():
            for v in values:
                if v == best[name]:
                    continue
                trial = {**best, name: v}
                s = cv(trial)
                if s > best_score + 0.005:  # ignore tiny gains: they are usually noise
                    log(f"  round {r + 1}: {name} {best[name]} -> {v} (macro F1 {best_score:.3f} -> {s:.3f})")
                    best, best_score, changed = trial, s, True
        if not changed:
            break
    return {k: v for k, v in best.items() if v != THRESHOLDS[k]}


def reliability(y_true, prob_top, pred, bins: int = 10) -> pd.DataFrame:
    """For a calibration (reliability) chart: in each band of stated
    confidence, how often the top cause was actually right."""
    df = pd.DataFrame({"conf": prob_top, "right": np.array(y_true) == np.array(pred)})
    df["band"] = pd.cut(df["conf"], np.linspace(0, 1, bins + 1), include_lowest=True)
    return df.groupby("band", observed=True).agg(stated=("conf", "mean"), actual=("right", "mean"), n=("right", "size")).reset_index()
