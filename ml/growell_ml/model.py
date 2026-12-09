"""Part G: a learned cause model that sits ON TOP of the rules.

Why on top, and not instead of the rules:
- Pests, nutrients, weeds and boundary problems can only be labelled by
  farmers (labels.py), so for a long time the model will have few or no
  examples of them. The rules still know about them.
- So the model only RE-SHARES the rules' confidence among the causes it has
  learned. A cause the model never saw keeps exactly the rules' share.
  With weight 0 the result is the rules; with weight 1 the learned causes
  are split purely by the model.

The model is a multinomial logistic regression:
- small, fast and easy to explain (one weight per input per cause);
- it can be copied to TypeScript in a few lines (causeModel.ts), so the
  daily pipeline needs no Python server.

Inputs: FEATURES plus the weed score. Missing values are filled with the
training median and a 0/1 "was missing" input is added for each, because
a missing reading (no clear pixels, no rain record) is itself a clue.

The blend weight and regularisation are chosen by grouped cross-validation
on the TRAINING rows only (place + season groups, like evaluate.py). The
test rows are used once, at the end, for the scores in the report.
"""
from __future__ import annotations

import hashlib
import json
import math
import warnings
from datetime import date

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, log_loss

from .evaluate import enough_data, predict_rules, reliability, scores_table, split_by_group
from .features import FEATURES
from .rules import CAUSE_KEYS, RULES, probabilities

MODEL_FEATURES = FEATURES + ["weed_score"]
FORMAT = 1  # bump if the JSON layout changes; causeModel.ts checks it

# Gates before a model may be used in the app. A model trained mostly on
# weak labels can learn the labelling rules back; only farmers' answers
# show whether it is really better, so they decide.
MIN_FARMER_TEST = 30      # farmer-answered drops in the test set
MIN_GAIN = 0.02           # macro F1 it must beat the rules by, on those drops

# Columns of every probability table, in the rules' order (as in causes.ts),
# so equal values break the same way in Python and TypeScript.
ORDER = [k for k, _ in RULES]

WEIGHTS = [0.0, 0.25, 0.5, 0.75, 1.0]
C_VALUES = [0.1, 0.3, 1.0, 3.0]


# ---- Inputs -----------------------------------------------------------------------

def _raw(df: pd.DataFrame) -> np.ndarray:
    cols = []
    for f in MODEL_FEATURES:
        v = df[f] if f in df else pd.Series([None] * len(df), index=df.index)
        cols.append(pd.to_numeric(v.map(lambda x: float(x) if isinstance(x, bool) else x), errors="coerce").to_numpy(dtype=float))
    return np.column_stack(cols) if cols else np.zeros((len(df), 0))


def _design(raw: np.ndarray, medians: np.ndarray, means: np.ndarray, stds: np.ndarray) -> np.ndarray:
    missing = np.isnan(raw)
    filled = np.where(missing, medians, raw)
    return np.hstack([(filled - means) / stds, missing.astype(float)])


def _scaling(raw: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # an input missing in every row
        medians = np.nanmedian(raw, axis=0)
    medians = np.where(np.isnan(medians), 0.0, medians)
    filled = np.where(np.isnan(raw), medians, raw)
    means = filled.mean(axis=0)
    stds = filled.std(axis=0)
    stds = np.where(stds < 1e-9, 1.0, stds)
    return medians, means, stds


# ---- Fitting and predicting -------------------------------------------------------

def fit(train: pd.DataFrame, label_col: str = "label", C: float = 1.0) -> dict:
    """Train on labelled rows. Returns plain numbers (see to_json)."""
    raw = _raw(train)
    medians, means, stds = _scaling(raw)
    X = _design(raw, medians, means, stds)
    y = train[label_col].astype(str).to_numpy()
    classes = sorted(set(y), key=CAUSE_KEYS.index)
    if len(classes) < 2:
        raise ValueError("Need at least two causes in the training labels.")
    clf = LogisticRegression(C=C, class_weight="balanced", max_iter=5000)
    clf.fit(X, y)
    order = [list(clf.classes_).index(c) for c in classes]
    return {
        "features": list(MODEL_FEATURES),
        "medians": medians.tolist(), "means": means.tolist(), "stds": stds.tolist(),
        "classes": classes,
        "coef": clf.coef_[order].tolist(), "intercept": clf.intercept_[order].tolist(),
        "C": C,
    }


def model_proba(model: dict, df: pd.DataFrame) -> np.ndarray:
    """Model probabilities over model["classes"] (rows sum to 1)."""
    X = _design(_raw(df), np.array(model["medians"]), np.array(model["means"]), np.array(model["stds"]))
    z = X @ np.array(model["coef"]).T + np.array(model["intercept"])
    z -= z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def rule_proba(df: pd.DataFrame) -> np.ndarray:
    """Rules' share per cause, columns in ORDER."""
    rows = [probabilities(r) for r in df.to_dict("records")]
    return np.array([[r[k] for k in ORDER] for r in rows]) if rows else np.zeros((0, len(ORDER)))


def blend(model: dict, df: pd.DataFrame, weight: float) -> np.ndarray:
    """Final probabilities, columns in ORDER. The causes the model learned
    share the rules' total for them, split (1 - w) by the rules and w by the
    model. Other causes keep the rules' share exactly."""
    r = rule_proba(df)
    if weight <= 0 or len(df) == 0:
        return r
    m = model_proba(model, df)
    idx = [ORDER.index(c) for c in model["classes"]]
    out = r.copy()
    mass = r[:, idx].sum(axis=1, keepdims=True)
    # If the rules gave the learned causes nothing at all, they stay at nothing.
    out[:, idx] = (1 - weight) * r[:, idx] + weight * m * mass
    return out


def top(p: np.ndarray) -> list[str]:
    # First of equal values wins, like the stable sort in causes.ts.
    return [ORDER[int(i)] for i in p.argmax(axis=1)]


# ---- Choosing settings on training rows only --------------------------------------

def _folds(df: pd.DataFrame, k: int) -> pd.Series:
    keys = df[["place_id", "season"]].astype(str).agg("|".join, axis=1)
    return keys.map(lambda s: int(hashlib.sha256(f"modelfold:{s}".encode()).hexdigest()[:8], 16) % k)


def _macro(y, pred) -> float:
    present = sorted(set(y))
    return float(f1_score(y, pred, labels=present, average="macro", zero_division=0))


def choose(train: pd.DataFrame, label_col: str = "label", folds: int = 4, log=print) -> dict:
    """Pick C and the blend weight by grouped cross-validation on train.
    Ties go to the smaller weight (closer to the rules) and smaller C."""
    fold = _folds(train, folds)
    grid = {(c, w): [] for c in C_VALUES for w in WEIGHTS}
    for f in range(folds):
        tr, va = train[fold != f], train[fold == f]
        if va.empty or tr[label_col].nunique() < 2:
            continue
        r_only = None
        for c in C_VALUES:
            m = fit(tr, label_col, C=c)
            for w in WEIGHTS:
                if w == 0 and r_only is not None:
                    grid[(c, w)].append(r_only)
                    continue
                s = _macro(va[label_col].tolist(), top(blend(m, va, w)))
                if w == 0:
                    r_only = s
                grid[(c, w)].append(s)
    means = {k: float(np.mean(v)) for k, v in grid.items() if v}
    if not means:
        return {"C": 1.0, "weight": 0.0, "cv": {}}
    best = max(means.values())
    # Smallest weight, then smallest C, within 0.005 of the best (gains that small are noise).
    pick = min((k for k, v in means.items() if v >= best - 0.005), key=lambda k: (k[1], k[0]))
    log(f"cross-validated macro F1: rules {means.get((C_VALUES[0], 0.0), float('nan')):.3f}, "
        f"best {best:.3f}; chosen C={pick[0]}, weight={pick[1]}")
    return {"C": pick[0], "weight": pick[1], "cv": {f"C={c},w={w}": round(v, 4) for (c, w), v in means.items()}}


# ---- The whole Part G run ---------------------------------------------------------

def _score(y, p) -> dict:
    pred = top(p)
    s = scores_table(list(y), pred, labels=CAUSE_KEYS)
    present = sorted(set(y))  # log_loss wants labels in sorted order
    cols = [ORDER.index(k) for k in present]
    # Log loss over the causes that appear: lower is better; it rewards
    # honest confidence, not just a right top cause.
    pp = np.clip(p[:, cols], 1e-6, 1)
    pp = pp / pp.sum(axis=1, keepdims=True)
    s["log_loss"] = float(log_loss(list(y), pp, labels=present)) if len(present) > 1 else float("nan")
    s["prob_top"] = p.max(axis=1)
    s["pred"] = pred
    return s


def train_and_evaluate(ds: pd.DataFrame, label_col: str = "label", min_farmer_test: int = MIN_FARMER_TEST,
                       min_gain: float = MIN_GAIN, log=print) -> dict:
    """Split, choose settings on train, score once on test, decide.

    Returns a dict with: ok (enough data), split sizes, settings, scores for
    rules / model / blend on all test rows and on farmer rows, a reliability
    table, the decision (use or not, and why) and, if used, the model refit
    on ALL labelled rows with the chosen settings.
    """
    lab = ds[ds[label_col].notna()].copy()
    ok, why = enough_data(lab, label_col)
    if not ok:
        return {"ok": False, "why": why, "use": False}
    is_test = split_by_group(lab)
    train, test = lab[~is_test], lab[is_test]
    if train[label_col].nunique() < 2 or test.empty:
        return {"ok": False, "why": "The place/season split left too little to train or test on.", "use": False}
    log(f"train {len(train)} drops, test {len(test)} drops (split by place and season)")

    settings = choose(train, label_col, log=log)
    model = fit(train, label_col, C=settings["C"])
    y = test[label_col].tolist()
    res = {
        "ok": True, "n_train": len(train), "n_test": len(test), "settings": settings,
        "classes": model["classes"],
        "test": {
            "rules": _score(y, rule_proba(test)),
            "model": _score(y, blend(model, test, 1.0)),
            "blend": _score(y, blend(model, test, settings["weight"])),
        },
    }
    farmer = (test["label_source"] == "farmer").to_numpy() if "label_source" in test else np.zeros(len(test), bool)
    res["n_farmer_test"] = int(farmer.sum())
    if farmer.any():
        ft = test[farmer]
        fy = ft[label_col].tolist()
        res["farmer"] = {
            "rules": _score(fy, rule_proba(ft)),
            "blend": _score(fy, blend(model, ft, settings["weight"])),
        }
    b = res["test"]["blend"]
    res["reliability"] = reliability(y, b["prob_top"], b["pred"])

    # The decision.
    if settings["weight"] == 0:
        use, reason = False, "Cross-validation chose weight 0: the model did not help on the training rows."
    elif res["n_farmer_test"] < min_farmer_test:
        use, reason = False, (f"Only {res['n_farmer_test']} farmer-answered drops in the test set; "
                              f"{min_farmer_test} are needed to trust a change. Keep the rules.")
    else:
        gain = res["farmer"]["blend"]["macro_f1"] - res["farmer"]["rules"]["macro_f1"]
        if gain >= min_gain:
            use, reason = True, f"Beats the rules on farmers' answers by {gain:.3f} macro F1."
        else:
            use, reason = False, f"Gain on farmers' answers is {gain:.3f} macro F1, under {min_gain}. Keep the rules."
    res["use"], res["why"] = use, reason
    log(("USE: " if use else "DO NOT USE: ") + reason)
    if use:
        res["final"] = fit(lab, label_col, C=settings["C"])  # refit on everything with the chosen settings
    return res


# ---- Saving for the app -----------------------------------------------------------

def _round(x, n=6):
    if isinstance(x, list):
        return [_round(v, n) for v in x]
    return float(round(x, n)) if isinstance(x, float) and math.isfinite(x) else x


def to_json(model: dict, weight: float, res: dict | None = None, demo: bool = False, trained_on: str | None = None) -> dict:
    """The file causeModel.ts reads. `demo` models are refused by the app."""
    metrics = {}
    if res and res.get("ok"):
        f = res.get("farmer", {})
        metrics = {
            "n_train": res["n_train"], "n_test": res["n_test"], "n_farmer_test": res["n_farmer_test"],
            "test_macro_f1_rules": round(res["test"]["rules"]["macro_f1"], 4),
            "test_macro_f1_blend": round(res["test"]["blend"]["macro_f1"], 4),
            "farmer_macro_f1_rules": round(f["rules"]["macro_f1"], 4) if f else None,
            "farmer_macro_f1_blend": round(f["blend"]["macro_f1"], 4) if f else None,
        }
    trained_on = trained_on or date.today().isoformat()
    return {
        "format": FORMAT,
        "version": f"lr-{trained_on}",
        "trained_on": trained_on,
        "demo": bool(demo),
        "weight": weight,
        "features": model["features"],
        "medians": _round(model["medians"]), "means": _round(model["means"]), "stds": _round(model["stds"]),
        "classes": model["classes"],
        "coef": _round(model["coef"]), "intercept": _round(model["intercept"]),
        "metrics": metrics,
    }


def save(obj: dict, path) -> None:
    with open(path, "w") as fh:
        json.dump(obj, fh, indent=1)
        fh.write("\n")


def from_json(obj: dict) -> dict:
    return {k: obj[k] for k in ("features", "medians", "means", "stds", "classes", "coef", "intercept")}
