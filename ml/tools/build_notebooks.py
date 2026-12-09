"""Writes ml/notebooks/*.ipynb from the cells below, so the notebooks stay
tidy in git. Edit here, then run:  python3 ml/tools/build_notebooks.py"""
from pathlib import Path

import nbformat as nbf

OUT = Path(__file__).resolve().parents[1] / "notebooks"

SETUP = r'''# --- Setup: run this first. It gets Growell's code and the helper module. ---
import os, sys, pathlib
IN_COLAB = "google.colab" in sys.modules
BRANCH = "main"  # the Growell branch to use

if IN_COLAB:
    if not pathlib.Path("Growell").exists():
        !git clone --depth 1 --branch {BRANCH} https://github.com/mightymade/Growell.git
    REPO = pathlib.Path("Growell").resolve()
else:
    REPO = pathlib.Path(os.environ.get("GROWELL_REPO", "../..")).resolve()
sys.path.insert(0, str(REPO / "ml"))
OUT = pathlib.Path(os.environ.get("GROWELL_OUT", "/content/growell_ml_out" if IN_COLAB else "out")); OUT.mkdir(parents=True, exist_ok=True)

# DEMO = True runs everything on MADE-UP data (no Earth Engine, no uploads),
# only to check the notebook works. Never report demo numbers.
DEMO = os.environ.get("GROWELL_DEMO") == "1"
if DEMO:
    print("DEMO MODE: every number below is made up. Do not use it in a report.")
import pandas as pd, numpy as np
pd.set_option("display.width", 160); pd.set_option("display.max_columns", 40)
print("Growell code at", REPO, "| outputs go to", OUT)
'''

UPLOAD = r'''def get_csv(name, required=False):
    """Asks you to upload a CSV in Colab (or reads it from OUT if it is already there)."""
    path = OUT / name
    if path.exists():
        return pd.read_csv(path)
    if IN_COLAB:
        from google.colab import files
        print(f"Upload {name} (or press Cancel to skip):")
        up = files.upload()
        if up:
            data = next(iter(up.values()))
            path.write_bytes(data)
            return pd.read_csv(path)
    if required:
        raise FileNotFoundError(f"{name} is needed. Put it in {OUT}.")
    print(f"No {name}: carrying on without it.")
    return None
'''


def md(s):
    return nbf.v4.new_markdown_cell(s.strip())


def code(s):
    return nbf.v4.new_code_cell(s.strip())


def save(name, cells):
    nb = nbf.v4.new_notebook()
    nb["cells"] = cells
    nb["metadata"] = {"kernelspec": {"name": "python3", "display_name": "Python 3"}, "colab": {"provenance": []}}
    nbf.write(nb, OUT / name)
    print("wrote", OUT / name)


# ---------------------------------------------------------------------------
save("01_build_dataset.ipynb", [
    md("""
# 01. Build the training table

**What this does.** Makes one table with one row per drop in crop health, with the same evidence the app collects (Part C) and a cause label where one is known. Part G trains on this table.

Two kinds of rows:
- **Growell's own drops**, with the cause the farmer picked. These are the best labels. You export them from Supabase (step 1).
- **Sample places across Uganda's cropland**, from Sentinel-2 history in Google Earth Engine. Their labels are *weak*: worked out from what happened after the drop, FEWS NET reports of dry seasons, and CHIRPS rainfall. See `ml/growell_ml/labels.py`.

**Time:** about 1 to 2 hours, mostly waiting for Earth Engine. **Cost:** free (Earth Engine Community tier).

Read `ml/README.md` first if you have not used Colab or Earth Engine before.
"""),
    code(SETUP),
    md("""
## Settings
Change `PROJECT_ID` to your Google Cloud project (the one you registered for Earth Engine). The other values are fine to start with.
"""),
    code(r'''
PROJECT_ID = "your-earth-engine-project"   # <- change this
N_PER_ZONE = 100           # sample places in each rain zone (two zones)
YEARS = list(range(2019, 2026))   # Sentinel-2 years to read
WEATHER_FROM = YEARS[0] - 10      # 10 earlier years, for "usual rain"
DRIVE_FOLDER = "growell_ml"       # Earth Engine writes its CSV files here in your Google Drive
PREFIX = "ug"
SEED = 42
'''),
    md("""
## Step 1. Growell's own drops (optional, but the most valuable)
In Supabase, open the SQL Editor and run:

```sql
select * from ml.drop_events;
```

Then click **Download CSV**, name the file `drop_events.csv` and upload it when asked below. (This needs `patch_017_ml_export.sql` to have been run once.) No names, phone numbers or exact places are in it.
"""),
    code(UPLOAD + r'''
if DEMO:
    from growell_ml import demo
    places, s2, era5, chirps, growell = demo.make()
else:
    growell = get_csv("drop_events.csv")
print("Growell drops:", 0 if growell is None else len(growell))
'''),
    md("""
## Step 2. Sample places and Earth Engine exports
This picks random cropland places in Uganda (ESA WorldCover), the same number in the two-season south and the one-season north. Then it starts export tasks that write CSV files to your Google Drive:
- Sentinel-2 readings per place and image (one task per year);
- ERA5-Land daily rain and heat (used as features, like the app's Open-Meteo weather);
- CHIRPS daily rain (used only for the drought and flood labels).

The cell waits until all tasks finish. You can close the tab and come back: the tasks keep running on Google's side.
"""),
    code(r'''
if not DEMO:
    from growell_ml import gee
    gee.init(PROJECT_ID)
    places_fc = gee.number_places(gee.sample_places(N_PER_ZONE, seed=SEED), PREFIX)
    tasks = [gee.places_task(places_fc, DRIVE_FOLDER, PREFIX)]
    tasks += [gee.s2_task(places_fc, y, DRIVE_FOLDER, PREFIX) for y in YEARS]
    tasks += [gee.weather_task(places_fc, y, DRIVE_FOLDER, PREFIX, "era5") for y in range(WEATHER_FROM, YEARS[-1] + 1)]
    tasks += [gee.weather_task(places_fc, y, DRIVE_FOLDER, PREFIX, "chirps") for y in range(WEATHER_FROM, YEARS[-1] + 1)]
    ok = gee.run_and_wait(tasks)
    print("All exports finished." if ok else "Some exports failed: see above. You can re-run this cell.")
'''),
    md("## Step 3. Read the exported files from Google Drive"),
    code(r'''
if not DEMO:
    from google.colab import drive
    drive.mount("/content/drive")
    folder = pathlib.Path("/content/drive/MyDrive") / DRIVE_FOLDER
    read = lambda pat: pd.concat([pd.read_csv(p) for p in sorted(folder.glob(pat))], ignore_index=True)
    places = read(f"{PREFIX}_places*.csv")
    s2 = read(f"{PREFIX}_s2_*.csv")
    era5 = read(f"{PREFIX}_era5_*.csv")
    chirps = read(f"{PREFIX}_chirps_*.csv")
print(f"{len(places)} places, {len(s2)} satellite readings, {len(era5)} ERA5 days, {len(chirps)} CHIRPS days")
'''),
    md("""
## Step 4. Find the drops and build the table
For each sample place this finds every drop the app would have flagged (15% below the mean of up to 30 earlier readings, cloud 40% or less, at most one per 14 days), computes the same evidence as the app, and adds a weak label where a rule fits.
"""),
    code(r'''
from growell_ml import dataset
parts = [dataset.from_samples(places, s2, era5, chirps)]
if growell is not None and len(growell):
    parts.insert(0, dataset.from_growell(growell))
ds = pd.concat(parts, ignore_index=True)
if DEMO:
    ds["DEMO_NOT_REAL"] = True
ds.to_csv(OUT / "ml_dataset.csv", index=False)
print(f"Saved {len(ds)} drops to {OUT / 'ml_dataset.csv'}")
ds.head()
'''),
    md("""
## Step 5. How many labels per cause (be honest about this)
Copy this table into `ml/DATA_REPORT.md`. Zeros are shown on purpose: they are the gaps.
"""),
    code(r'''
table = dataset.summary(ds)
display(table) if "display" in dir() else print(table)
rules_used = ds.dropna(subset=["label"]).groupby(["label_source", "label"]).size().rename("drops")
print("\nWhere the labels came from:"); print(rules_used.to_string())
text = "| Cause | From farmers | Weak (sample places) | Total |\n|---|---|---|---|\n" + "\n".join(
    f"| {i} | {r.farmer} | {r.weak} | {r.total} |" for i, r in table.iterrows())
(OUT / "data_report_numbers.md").write_text(("DEMO DATA, NOT REAL\n\n" if DEMO else "") + text + "\n")
print(f"\nWritten to {OUT / 'data_report_numbers.md'}")
'''),
    code(r'''
if IN_COLAB and not DEMO:
    from google.colab import files
    files.download(str(OUT / "ml_dataset.csv"))
    files.download(str(OUT / "data_report_numbers.md"))
'''),
])

# ---------------------------------------------------------------------------
save("02_crop_curves.ipynb", [
    md("""
# 02. Typical NDVI and NDRE per crop in Uganda

**What this does.** Learns what healthy crop health readings look like through the season for each crop group, from:
- **Growell's own fields** with a planting date (best: real Ugandan fields, real dates), and
- **sample maize places** from the ESA WorldCereal 2021 maize map, lined up to the area's usual planting date (more data, but the planting date is a guess, so the curve is blurred).

It then compares the learned curves with the estimates the app uses now (`supabase/functions/_shared/cropHealth.ts`) and writes a proposed replacement **only for groups with enough data** at every point of the season.
"""),
    code(SETUP),
    code(r'''
PROJECT_ID = "your-earth-engine-project"   # <- change this (only for the WorldCereal maize part)
USE_WORLDCEREAL = True     # add sample maize places from the WorldCereal 2021 map
N_MAIZE_PER_ZONE = 75
DRIVE_FOLDER = "growell_ml"
PREFIX = "maize21"
'''),
    md("""
## Step 1. Growell's own readings
In the Supabase SQL Editor run `select * from ml.ndvi_series;` and download it as `ndvi_series.csv`. Optionally also `select * from ml.ndre_series;` as `ndre_series.csv` (red-edge readings start with Part D, so there may be few).
"""),
    code(UPLOAD + r'''
from growell_ml.features import load_crops
from growell_ml import curves
crops = load_crops(REPO)

if DEMO:
    from growell_ml import demo
    series = demo.make_series()
    ndre = series.copy()
else:
    series = get_csv("ndvi_series.csv")
    ndre = get_csv("ndre_series.csv")

def prepare(df, value):
    if df is None or df.empty:
        return pd.DataFrame(columns=["curve", "place_id", "stage_fraction", value, "source"])
    df = df.copy()
    info = df["crop_type"].str.lower().map(crops)
    df["crop_group"] = info.map(lambda c: c["group"] if isinstance(c, dict) else None)
    df["crop_days"] = info.map(lambda c: c["days"] if isinstance(c, dict) else None)
    df["curve"] = df["crop_group"].map(curves.CURVE_FOR_GROUP)
    df["stage_fraction"] = df["days_since_planting"] / df["crop_days"]
    df["place_id"] = df["field_hash"]
    if "is_approximate" in df:
        df = df[~df["is_approximate"].astype(bool)]
    if "cloud_pct" in df:
        df = df[df["cloud_pct"].fillna(0) <= 40]
    df = df.dropna(subset=["curve", "stage_fraction", value])
    df = df[(df["stage_fraction"] >= 0) & (df["stage_fraction"] <= 1.1)]
    df["source"] = "growell"
    return df[["curve", "place_id", "stage_fraction", value, "source"]]

g_ndvi, g_ndre = prepare(series, "ndvi"), prepare(ndre, "ndre")
print("Growell NDVI readings usable:", len(g_ndvi), "from", g_ndvi["place_id"].nunique(), "fields")
print(g_ndvi.groupby("curve")["place_id"].nunique().rename("fields").to_string())
'''),
    md("""
## Step 2. Sample maize places (WorldCereal 2021)
Picks places mapped as maize in the 2021 main season, reads their 2021 Sentinel-2 history, and lines each reading up against the area's usual first planting date (1 March in the two-season south, 11 April in the north), with a 120-day maize season. Real planting dates vary by weeks, so treat this curve's *shape* as more reliable than its exact levels.
"""),
    code(r'''
from datetime import date
from growell_ml.labels import zone_for
maize = pd.DataFrame(columns=g_ndvi.columns)
if USE_WORLDCEREAL and not DEMO:
    from growell_ml import gee
    gee.init(PROJECT_ID)
    fc = gee.number_places(gee.sample_places(N_MAIZE_PER_ZONE, seed=7, maize_only=True), PREFIX)
    ok = gee.run_and_wait([gee.places_task(fc, DRIVE_FOLDER, PREFIX), gee.s2_task(fc, 2021, DRIVE_FOLDER, PREFIX)])
    from google.colab import drive
    drive.mount("/content/drive")
    folder = pathlib.Path("/content/drive/MyDrive") / DRIVE_FOLDER
    mp = pd.read_csv(next(folder.glob(f"{PREFIX}_places*.csv")))
    ms = pd.read_csv(next(folder.glob(f"{PREFIX}_s2_2021*.csv")))
    ms["cloud_pct"] = 100 * (1 - ms["ndvi_count"] / ms["all_count"])
    ms = ms[ms["cloud_pct"] <= 40].merge(mp, on="place_id")
    start = ms.apply(lambda r: date(2021, 4, 11) if zone_for(r.lat, r.lon) == "unimodal" else date(2021, 3, 1), axis=1)
    ms["stage_fraction"] = [(date.fromisoformat(d) - s).days / 120 for d, s in zip(ms["date"], start)]
    ms = ms[(ms["stage_fraction"] >= 0) & (ms["stage_fraction"] <= 1.1)]
    maize = pd.DataFrame({"curve": "cereals", "place_id": ms["place_id"], "stage_fraction": ms["stage_fraction"],
                          "ndvi": ms["ndvi_mean"], "source": "worldcereal"})
print("WorldCereal maize readings:", len(maize))
'''),
    md("## Step 3. Learn the curves and compare with the app"),
    code(r'''
all_ndvi = pd.concat([g_ndvi, maize], ignore_index=True)
learned = curves.learn_curves(all_ndvi, value="ndvi")
ok = curves.good_enough(learned)
current = curves.current_curves(REPO)
print("Enough data to replace the estimate?", ok)
cmp = curves.compare(learned, current)
cmp.round(2)
'''),
    code(r'''
import matplotlib.pyplot as plt
fig, axes = plt.subplots(1, len(current), figsize=(4 * len(current), 3.4), sharey=True)
for ax, (name, pts) in zip(np.atleast_1d(axes), current.items()):
    x = [p[0] for p in pts]
    ax.fill_between(x, [p[1] for p in pts], [p[3] for p in pts], color="#8A918B", alpha=0.25, label="app now (low to high)")
    ax.plot(x, [p[2] for p in pts], color="#5f6660", label="app now (typical)")
    g = learned[learned["curve"] == name].sort_values("point")
    if len(g) and g["typical"].notna().any():
        ax.plot(g["point"], g["typical"], color="#2F7FE0", marker="o", label="learned (typical)")
        ax.fill_between(g["point"], g["low"], g["high"], color="#2F7FE0", alpha=0.15, label="learned (low to high)")
    ax.set_title(f"{name}{'' if ok.get(name) else ' (not enough data)'}")
    ax.set_xlabel("share of season (0 = planting, 1 = harvest)")
axes[0].set_ylabel("NDVI")
axes[-1].legend(fontsize=8, loc="lower center")
plt.suptitle("DEMO DATA, NOT REAL" if DEMO else "Crop health through the season: app estimate vs Ugandan data")
plt.tight_layout(); plt.savefig(OUT / "crop_curves.png", dpi=120); plt.show()
'''),
    md("""
## Step 4. Red edge (NDRE)
The app has no NDRE curve yet; this shows what Growell's data says, for Part D and Part G. It needs the weed checks (Part D) to have run for a while.
"""),
    code(r'''
learned_ndre = curves.learn_curves(g_ndre, value="ndre") if len(g_ndre) else pd.DataFrame()
learned_ndre.round(3) if len(learned_ndre) else print("No NDRE readings yet.")
'''),
    md("""
## Step 5. The proposed change
`crop_curves_proposed.ts` has the new `CURVES` block: learned values for groups with enough data, the current values for the rest (each marked). To use it, replace the `CURVES` block in `supabase/functions/_shared/cropHealth.ts`, run `npm test`, and redeploy `field-frame` and `daily-pipeline` (they use the same file).
"""),
    code(r'''
ts = curves.proposed_ts(learned, current, ok)
(OUT / "crop_curves_proposed.ts").write_text(("// DEMO DATA, NOT REAL\n" if DEMO else "") + ts + "\n")
learned.to_csv(OUT / "crop_curves_learned.csv", index=False)
print(ts)
if IN_COLAB and not DEMO:
    from google.colab import files
    for f in ("crop_curves_proposed.ts", "crop_curves_learned.csv", "crop_curves.png"):
        files.download(str(OUT / f))
'''),
])

# ---------------------------------------------------------------------------
save("03_thresholds.ipynb", [
    md("""
# 03. Better thresholds for the cause rules

**What this does.** Measures how often the cause rules pick the right cause on labelled drops, and tries better thresholds (how little rain counts as dry, how much cloud makes an image doubtful, and so on). It compares three things on the same held-out test set:
1. the **old rule** (rain on the image day: under 3 mm means drought, over 12 mm means too much rain, anything else means pests);
2. the **current rules** (Part C);
3. the current rules with **tuned thresholds**.

Train and test are split **by place and season**, so a field is never in both. Tuning only looks at the training part. The main score is **macro F1**: every cause counts equally.

Needs `ml_dataset.csv` from notebook 01.
"""),
    code(SETUP),
    code(UPLOAD + r'''
from growell_ml import evaluate
from growell_ml.rules import CAUSE_KEYS, THRESHOLDS
if DEMO:
    ds = pd.read_csv(OUT / "ml_dataset.csv") if (OUT / "ml_dataset.csv").exists() else None
    assert ds is not None, "Run notebook 01 in demo mode first."
else:
    ds = get_csv("ml_dataset.csv", required=True)
lab = ds.dropna(subset=["label"]).copy()
lab = lab.astype(object).where(pd.notna(lab), None)   # empty cells become None, as the rules expect
print(lab["label"].value_counts().to_string())
ENOUGH, why = evaluate.enough_data(lab)
print("\nEnough to score?", ENOUGH, why)
'''),
    md("## Step 1. Split by place and season"),
    code(r'''
is_test = evaluate.split_by_group(lab)
train, test = lab[~is_test], lab[is_test]
print(f"train {len(train)} drops ({train['place_id'].nunique()} places), test {len(test)} drops ({test['place_id'].nunique()} places)")
print("farmer-labelled in test:", int((test["label_source"] == "farmer").sum()))
'''),
    md("## Step 2. How the old rule and the current rules do on the test set"),
    code(r'''
def show(name, df, pred):
    r = evaluate.scores_table(list(df["label"]), pred, labels=CAUSE_KEYS)
    print(f"{name}: accuracy {r['accuracy']:.2f}, macro F1 {r['macro_f1']:.2f} (n={r['n']})")
    return r

if ENOUGH:
    old = show("Old 3 mm / 12 mm rule", test, evaluate.predict_old(test))
    now = show("Current rules (Part C)", test, evaluate.predict_rules(test))
    print("\nCurrent rules, per cause:")
    print(now["per_cause"].round(2).to_string())
'''),
    md("## Step 3. Tune thresholds on the training part only"),
    code(r'''
if ENOUGH:
    changes = evaluate.tune_thresholds(train)
    print("\nProposed changes:", changes or "none (the current values are as good as any tried)")
    tuned = {**THRESHOLDS, **changes}
    new = show("Tuned rules", test, evaluate.predict_rules(test, tuned))
'''),
    md("""
## Step 4. Compare, and check on farmer answers alone
Weak labels are partly made from rain, so rain-based rules can look better on them than they really are. The farmer-labelled drops are the honest test, even if there are few.
"""),
    code(r'''
if ENOUGH:
    summary = pd.DataFrame([
        {"method": "Old 3 mm / 12 mm rule", "accuracy": old["accuracy"], "macro F1": old["macro_f1"]},
        {"method": "Current rules", "accuracy": now["accuracy"], "macro F1": now["macro_f1"]},
        {"method": "Tuned rules", "accuracy": new["accuracy"], "macro F1": new["macro_f1"]},
    ]).round(3)
    print(summary.to_string(index=False))
    farm = test[test["label_source"] == "farmer"]
    if len(farm) >= 10:
        print(f"\nFarmer answers only (n={len(farm)}):")
        for nm, pr in [("old", evaluate.predict_old(farm)), ("current", evaluate.predict_rules(farm)), ("tuned", evaluate.predict_rules(farm, tuned))]:
            r = evaluate.scores_table(list(farm["label"]), pr)
            print(f"  {nm}: accuracy {r['accuracy']:.2f}, macro F1 {r['macro_f1']:.2f}")
    else:
        print(f"\nOnly {len(farm)} farmer-labelled drops in the test set: too few to judge on their own yet.")
    print("\nWhat the current rules mix up (rows = truth):")
    print(evaluate.confusion(list(test["label"]), evaluate.predict_rules(test)).to_string())
'''),
    md("""
## Step 5. Save the result
Only change `supabase/functions/_shared/causes.ts` if the tuned rules beat the current ones on the test set **by a clear margin** (say 0.03 macro F1 or more) and do not do worse on farmer answers. Then update the numbers in `ml/growell_ml/rules.py` too, re-run `node --experimental-strip-types ml/tools/make_rule_cases.ts`, and run the tests.
"""),
    code(r'''
import json
if ENOUGH:
    out = {"demo": DEMO, "changes": changes, "test_n": int(len(test)),
           "macro_f1": {"old": round(old["macro_f1"], 3), "current": round(now["macro_f1"], 3), "tuned": round(new["macro_f1"], 3)},
           "accuracy": {"old": round(old["accuracy"], 3), "current": round(now["accuracy"], 3), "tuned": round(new["accuracy"], 3)}}
    (OUT / "thresholds_proposed.json").write_text(json.dumps(out, indent=2))
    print(json.dumps(out, indent=2))
    if IN_COLAB and not DEMO:
        from google.colab import files
        files.download(str(OUT / "thresholds_proposed.json"))
else:
    print("Not enough labelled drops yet:", why)
'''),
])

# ---------------------------------------------------------------------------
save("04_train_model.ipynb", [
    md("""
# 04. Part G: train the cause model

**What this does.** Trains a small learned model (logistic regression) that sits **on top of** the cause rules, checks it honestly, and saves it for the app **only if it is clearly better on farmers' own answers**.

How it works with the rules:
- The rules give every cause a share. The model only **re-shares** that among the causes it has learned. A cause it has few or no examples of (pests, nutrients, weeds, boundary come only from farmers) keeps exactly the rules' share.
- How much the model counts (the *weight*, 0 to 1) and how strongly it is held back (*C*) are chosen on the **training part only**, with folds split by place and season.
- The test part is used once, at the end.

The decision: use the model only if, on farmer-answered drops in the test set (at least 30 of them), it beats the current rules by 0.02 macro F1 or more. Weak labels are partly made from rain, so a model can look good on them by learning the labelling rules back; farmers' answers are the honest test.

Needs `ml_dataset.csv` from notebook 01.
"""),
    code(SETUP),
    code(UPLOAD + r'''
from growell_ml import evaluate, model
if DEMO:
    ds = pd.read_csv(OUT / "ml_dataset.csv") if (OUT / "ml_dataset.csv").exists() else None
    assert ds is not None, "Run notebook 01 in demo mode first."
else:
    ds = get_csv("ml_dataset.csv", required=True)
lab = ds.dropna(subset=["label"])
print(pd.crosstab(lab["label"], lab["label_source"]).to_string())
'''),
    md("## Step 1. Choose settings, train, and score once on the test set"),
    code(r'''
res = model.train_and_evaluate(ds)
if not res["ok"]:
    print("Not enough labelled drops yet:", res["why"])
'''),
    md("## Step 2. Rules vs model vs blend on the test set"),
    code(r'''
if res["ok"]:
    rows = []
    for name, r in res["test"].items():
        rows.append({"on": "all test drops", "method": name, "n": r["n"], "accuracy": r["accuracy"], "macro F1": r["macro_f1"], "log loss": r["log_loss"]})
    for name, r in res.get("farmer", {}).items():
        rows.append({"on": "farmer answers", "method": name, "n": r["n"], "accuracy": r["accuracy"], "macro F1": r["macro_f1"], "log loss": r["log_loss"]})
    print(pd.DataFrame(rows).round(3).to_string(index=False))
    print("\nChosen:", {k: v for k, v in res["settings"].items() if k != "cv"})
    print("\nBlend, per cause:")
    print(res["test"]["blend"]["per_cause"].round(2).to_string())
'''),
    md("""
## Step 3. Is the stated confidence honest?
In each band of stated confidence for the top cause, how often it was really right. Good calibration means the two columns are close. Bands with few drops mean little.
"""),
    code(r'''
if res["ok"]:
    rel = res["reliability"]
    print(rel.round(2).to_string(index=False))
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(4.5, 4.5))
    ax.plot([0, 1], [0, 1], color="#999", lw=1, ls="--", label="perfect")
    ax.plot(rel["stated"], rel["actual"], marker="o", color="#2f7d4f", lw=2, label="blend")
    ax.set_xlabel("stated confidence of top cause"); ax.set_ylabel("share actually right")
    ax.set_xlim(0, 1); ax.set_ylim(0, 1); ax.legend(frameon=False)
    ax.set_title("Reliability (test set)" + (" - DEMO, NOT REAL" if DEMO else ""))
    plt.tight_layout(); plt.savefig(OUT / "reliability.png", dpi=150); plt.show()
'''),
    md("""
## Step 4. Decide and save
If the model passed, it is refit on **all** labelled drops with the chosen settings and saved as `cause_model.json`. Put that file at `supabase/functions/_shared/cause_model.json`, run `npm test`, and deploy `daily-pipeline`. New alerts then show `source = model` in `inferred_causes`, so the next round of farmer answers can check it again.

If it did not pass, nothing is saved and the app keeps using the rules. That is the expected result until enough farmers have answered.
"""),
    code(r'''
import json
summary = {"demo": DEMO, "use": bool(res.get("use")), "why": res.get("why")}
if res.get("ok"):
    summary.update(n_train=res["n_train"], n_test=res["n_test"], n_farmer_test=res["n_farmer_test"], settings={k: v for k, v in res["settings"].items() if k != "cv"})
(OUT / "model_report.json").write_text(json.dumps(summary, indent=2, default=str))
print(json.dumps(summary, indent=2, default=str))

if res.get("use"):
    saved = model.to_json(res["final"], res["settings"]["weight"], res, demo=DEMO)
    model.save(saved, OUT / "cause_model.json")
    print("Saved", OUT / "cause_model.json", "(DEMO: the app will refuse it)" if DEMO else "")
    if IN_COLAB and not DEMO:
        from google.colab import files
        files.download(str(OUT / "cause_model.json"))
'''),
])
