# Growell machine learning (Parts F and G)

Everything here runs in **Google Colab**, in your browser. Nothing to install on your PC.

| Notebook | What it makes | Time |
|---|---|---|
| `notebooks/01_build_dataset.ipynb` | `ml_dataset.csv`: one row per drop, with the app's evidence and a cause label where known. Also the label counts for `DATA_REPORT.md` | 1 to 2 hours (mostly waiting) |
| `notebooks/02_crop_curves.ipynb` | Typical crop health through the season per crop group, compared with the app's estimates, and a proposed replacement for `cropHealth.ts` where the data is good enough | 30 to 60 minutes |
| `notebooks/03_thresholds.ipynb` | How often the old rule, the current rules and tuned rules pick the right cause, and proposed new thresholds | 5 minutes |
| `notebooks/04_train_model.ipynb` | Part G: trains a cause model on top of the rules, scores it on a held-out test, and saves `cause_model.json` **only if** it beats the rules on farmers' own answers | 5 minutes |

The shared code is in `growell_ml/`. The notebooks load it from GitHub, so every notebook uses the same, tested code.

## One-time setup (about 15 minutes)

### 1. A Google account
Use any Google account. A university one is fine.

### 2. Register for Earth Engine (free for students)
1. Go to **https://console.cloud.google.com/earth-engine** and sign in.
2. Click **Register a noncommercial or commercial Cloud project**.
3. Choose **Unpaid usage**, then project type **Academia and Research** (or **Education**).
4. Choose **Create a new Google Cloud project**. Give it an id such as `growell-ml-yourname` and write the id down: this is your `PROJECT_ID`.
5. Answer the short questions (what you will use it for: "final-year university project on crop health in Uganda") and confirm.
6. Keep the **Community tier** (150 compute hours a month, free). The notebooks use a few hours at most.

You do **not** need to add a bank card for the Community tier.

### 3. Get the data out of Growell (Supabase)
1. Run `supabase/patch_017_ml_export.sql` once in the Supabase SQL Editor.
2. In the SQL Editor, run each line below, then click **Download CSV** under the results and save the file with the name shown:

```sql
select * from ml.drop_events;    -- save as drop_events.csv
select * from ml.ndvi_series;    -- save as ndvi_series.csv
select * from ml.ndre_series;    -- save as ndre_series.csv
select * from ml.label_counts;   -- just look at it: how many answers you have per cause
```

These files have no names, phone numbers or exact places, so they are safe to upload to Colab.

## Running a notebook in Colab

1. Open **https://colab.research.google.com**.
2. **File, Open notebook, GitHub**. Type `mightymade/Growell`, press Enter, and pick a notebook from `ml/notebooks/`.
   - (Before this part is merged into `main`, choose the `part-f` branch in the branch box, and also set `BRANCH = "part-f"` in the first cell.)
3. In the first cell with settings, change `PROJECT_ID` to your Earth Engine project id.
4. Click **Runtime, Run all**. The first time:
   - Colab asks to **connect to Google Drive**: allow it (Earth Engine writes its files there).
   - Earth Engine asks you to **sign in**: follow the link, choose your account, allow, and the notebook carries on.
   - When a cell says **Upload ...**, click **Choose files** and pick the CSV from step 3. Press **Cancel** to skip an optional file.
5. When it finishes, the results download to your computer, and are also in the `growell_ml_out` folder (Files panel on the left).

If a cell fails, read the last line of the red text. The most common problems:
- **"Project ... is not registered to use Earth Engine"**: step 2 was not finished, or `PROJECT_ID` is wrong.
- **An export task FAILED**: re-run that cell. Tasks that already finished are not repeated.
- **"No module named growell_ml"**: run the first cell (Setup) again.

Run them in order: **01, then 02, 03 and 04**. Notebooks 03 and 04 need `ml_dataset.csv` from 01, uploaded or in the output folder.

## Trying it without any data (demo mode)

To see what the notebooks do before using your Earth Engine time, run this in the first cell before Setup:

```python
import os; os.environ["GROWELL_DEMO"] = "1"
```

Everything then runs on **made-up** data and prints a warning. Demo numbers mean nothing and must never go in a report.

## Checking the shared code

In any Colab notebook, after the Setup cell:

```python
!cd Growell && python -m unittest discover -s ml/tests
```

The tests check:
- that the Python copy of the cause rules gives exactly the same answers as the app on 500 saved cases;
- that drops and rain are worked out like the app does;
- that the season calendar matches the app's (where Node is available);
- that the labels, the split and the scores work;
- that the Part G model blends with the rules correctly and only passes when farmers' answers say it should.

If `supabase/functions/_shared/causes.ts` changes, re-save the cases on your PC with:

```
node --experimental-strip-types ml/tools/make_rule_cases.ts
```

## Part G: the cause model

**What it is.** A small logistic regression that re-weights the rules' cause percentages. It does not replace the rules:
- It only re-shares confidence among the causes it has examples of. A cause with no examples yet (pests, nutrients, weeds and boundary problems can only come from farmers' answers) keeps exactly the rules' share.
- The reasons a farmer reads ("Only 2 mm of rain in 14 days") still come from the rules.
- How much the model counts (0 to 1) is chosen on the training part only. 0 means the rules alone.

**When the app uses it.** Notebook 04 saves `cause_model.json` only when, on at least 30 farmer-answered drops in the test set, it beats the current rules by 0.02 macro F1 or more. Until then the app uses the rules alone. That is the expected result for now: there are not yet enough farmer answers.

**Putting a model in the app.**
1. Copy the downloaded `cause_model.json` over `supabase/functions/_shared/cause_model.json`.
2. Run `npm test`.
3. Deploy `daily-pipeline`. New alerts show `source = model` and the model's version in `inferred_causes`, so the next round of answers checks it again.

The app refuses a file that is from demo mode, broken, or a different format, and falls back to the rules.

**Consent.** Farmers' answers are only used for training if the farmer accepted the privacy policy version that says so (2026-12-09 or later). Run `supabase/patch_018_training_consent.sql` after patch_017: the export then holds back other answers (`answer_held_back = true`). Everyone is asked to accept the new policy the next time they open Growell.

**Checking the TypeScript copy.** `tests/causeModel.test.ts` checks the app's copy against Python on 150 saved cases. If `growell_ml/model.py` changes, re-save them with:

```
python ml/tools/make_model_cases.py
```

## What to read next

- `DATA_SOURCES.md`: every source, its licence, and how to credit it.
- `DATA_REPORT.md`: how many labels there are and what that means. Fill in the numbers after running notebook 01.
