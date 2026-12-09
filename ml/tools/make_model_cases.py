"""Saves a small model trained on DEMO data, plus inputs and the Python
answers, to ml/tests/model_cases.json. tests/causeModel.test.ts checks that
the TypeScript copy (supabase/functions/_shared/causeModel.ts) gives the same
answers. Run again whenever model.py changes:
    python ml/tools/make_model_cases.py
"""
import json
import pathlib
import sys

import pandas as pd

ML = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML))
from growell_ml import dataset, demo, model  # noqa: E402
from growell_ml.rules import rank_shares  # noqa: E402

places, s2, era5, chirps, growell = demo.make(n_places=10, years=(2020, 2022))
ds = pd.concat([dataset.from_growell(growell), dataset.from_samples(places, s2, era5, chirps, log=lambda *_: None)])
lab = ds[ds["label"].notna()]
m = model.fit(lab, C=0.3)
saved = model.to_json(m, 0.6, demo=True, trained_on="2026-01-01")

inputs = [c["input"] for c in json.loads((ML / "tests" / "rule_cases.json").read_text())[:150]]
df = pd.DataFrame(inputs)
p = model.blend(model.from_json(saved), df, saved["weight"])
cases = [{"input": inp, "shares": [float(x) for x in row],
          "output": rank_shares(dict(zip(model.ORDER, row)))} for inp, row in zip(inputs, p)]
(ML / "tests" / "model_cases.json").write_text(json.dumps({"model": saved, "cases": cases}))
print(f"saved {len(cases)} cases")
