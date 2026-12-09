# Part F report: training data from Uganda

## What was built

All the Python runs in **Google Colab** with **Google Earth Engine** (your choice), so nothing needs installing on your PC.

- **`supabase/patch_017_ml_export.sql`**: an anonymous export of Growell's own data, in a separate `ml` schema that the app's API does not serve and app users cannot read.
  - Views: `ml.drop_events` (each drop with its evidence, the rules' top cause and the farmer's answer), `ml.ndvi_series`, `ml.ndre_series`, `ml.weed_labels` and `ml.label_counts`.
  - Field ids become salted hashes and places are rounded to about 5 km.
  - No names, phone numbers, notes or boundaries; deleted fields and deactivated accounts are left out.
- **`ml/growell_ml/`**: the shared, tested Python code.
  - `rules.py`: the Part C rules in Python, checked to give **exactly** the app's answers on 500 saved cases.
  - `features.py`: drops and rain worked out the same way the app does.
  - `labels.py`: weak labels, from what happened after a drop, FEWS NET dry seasons and CHIRPS rain.
  - `evaluate.py`: split by place and season, macro F1, threshold tuning.
  - `curves.py`: crop curves.
  - `gee.py`: Earth Engine exports.
  - `dataset.py`: builds the table.
  - `demo.py`: made-up data, clearly marked.
- **Notebooks** (`ml/notebooks/`):
  - `01_build_dataset`: builds the training table and the label counts.
  - `02_crop_curves`: typical NDVI and NDRE per crop group, compared with the app. It proposes a new `CURVES` block only where there is enough data.
  - `03_thresholds`: scores the old 3 mm / 12 mm rule, the current rules and tuned rules on the same held-out set.
- **Docs:**
  - `ml/README.md`: step by step for someone new to Colab.
  - `ml/DATA_SOURCES.md`: every source with its licence and the citation to use, checked on 6 December 2026.
  - `ml/DATA_REPORT.md`: honest gaps.

## Design choices worth knowing

- **Features from ERA5-Land, labels from CHIRPS.** The app's rain comes from Open-Meteo, which is built on ERA5, so the training features use ERA5-Land to match. CHIRPS is used only for the drought and flood labels, so labels are not made from the exact same numbers as the features.
- **Weak labels only where they can be honest.** Bad images, harvest, ripening, drought and floods can be recognised afterwards. Pests, nutrients, weeds and boundary problems cannot, so they only come from farmers.
- **No planting date is invented for sample places.** Guessing it from the calendar would leak into the ripening labels.
- **Split by place and season**, never row by row.

## Sources (details in ml/DATA_SOURCES.md)

All the sources the prompt named were found and are usable:
- CHIRPS: public domain.
- ESA WorldCover and WorldCereal: CC BY 4.0.
- Sentinel-2: Copernicus open terms.
- ERA5-Land: Copernicus licence, with citation.
- FEWS NET: public information, with attribution.

The old Radiant MLHub Uganda dataset (Dalberg Data Insights, 2017) does exist on Source Cooperative. It is CC BY-SA 4.0 according to WorldCereal's licence list, but is **not used yet**: it covers only the 2017 harvest, and Earth Engine's Sentinel-2 data for Africa is incomplete for 2017 and 2018. The FAO crop calendar and MAAIF manual are listed as references; the app's season dates still need checking against them.

## Checks

- `npm test`: 57 of 57 pass. This includes 5 new export tests on real Postgres (PGlite):
  - no names, phones, notes, field ids or exact places come out;
  - deleted fields and deactivated accounts are left out;
  - app users get "permission denied".
- Python tests: 15 of 15 pass, including:
  - the rules matching the TypeScript on 500 cases;
  - the season calendar matching `seasons.ts` on every day of the year;
  - rain windows, 29 February, and the drop rule;
  - an end-to-end run.
- All three notebooks were run start to finish here in demo mode with no errors.
- `npx tsc -b` and `npm run build` pass. No app code changed.

## Bugs found and fixed while testing

- Python 3.12's `sum()` adds more accurately than JavaScript, which broke ties differently in 3 of 500 cases. The Python now adds the same way the app does.
- A test of "usual rain" across 29 February was wrong, not the code: in leap years the app uses 29 February itself.

## What I could not do

- **Run anything on real Earth Engine or real Growell data.** There's no Google account or Supabase access here. Real numbers come when you run the notebooks.
- So **`DATA_REPORT.md` has no numbers yet**, on purpose. Notebook 01 writes the table for you to paste in.

## What you need to do

1. Run `supabase/patch_017_ml_export.sql` in the SQL Editor.
2. Register a Google Cloud project for Earth Engine (`ml/README.md`, about 10 minutes, no card).
3. Run notebooks 01, 02 and 03 in Colab, then paste the label counts into `ml/DATA_REPORT.md`.

## A decision for you

The privacy policy covers using data "to measure how well Growell works". It does not clearly say that farmers' answers will **train a model**. Before Part G trains on farmer answers, consider adding a line to "How we use it". The policy itself says that a change like this means asking farmers to accept again.

**Done in Part G:** the policy now says so (version 2026-12-09), everyone is asked to accept again, and `patch_018_training_consent.sql` holds back answers from farmers who have not accepted yet.
