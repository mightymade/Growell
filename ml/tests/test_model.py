"""Part G model: blending, the use/do-not-use decision, and the saved file.
Run: python -m unittest discover -s ml/tests"""
import json
import pathlib
import sys
import unittest

import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ml"))
from growell_ml import dataset, demo, model  # noqa: E402

CASES = json.loads((pathlib.Path(__file__).parent / "model_cases.json").read_text())


def _demo():
    places, s2, era5, chirps, growell = demo.make(n_places=10, years=(2020, 2022))
    return pd.concat([dataset.from_growell(growell), dataset.from_samples(places, s2, era5, chirps, log=lambda *_: None)])


class Blend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = model.from_json(CASES["model"])
        cls.df = pd.DataFrame([c["input"] for c in CASES["cases"]])

    def test_rows_add_to_one(self):
        for w in model.WEIGHTS:
            p = model.blend(self.m, self.df, w)
            self.assertTrue(np.allclose(p.sum(axis=1), 1.0))

    def test_weight_zero_is_the_rules(self):
        self.assertTrue(np.allclose(model.blend(self.m, self.df, 0.0), model.rule_proba(self.df)))

    def test_unlearned_causes_keep_the_rules_share(self):
        unseen = [i for i, k in enumerate(model.ORDER) if k not in self.m["classes"]]
        self.assertTrue(unseen)
        r, b = model.rule_proba(self.df), model.blend(self.m, self.df, 1.0)
        self.assertTrue(np.allclose(r[:, unseen], b[:, unseen]))

    def test_saved_cases_still_match(self):
        p = model.blend(self.m, self.df, CASES["model"]["weight"])
        self.assertTrue(np.allclose(p, [c["shares"] for c in CASES["cases"]], atol=1e-12))

    def test_missing_inputs_are_filled(self):
        empty = pd.DataFrame([{f: None for f in model.MODEL_FEATURES}])
        p = model.model_proba(self.m, empty)
        self.assertTrue(np.isfinite(p).all())


class Decision(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ds = _demo()

    def test_too_few_farmer_answers_means_keep_the_rules(self):
        res = model.train_and_evaluate(self.ds, log=lambda *_: None)
        self.assertTrue(res["ok"])
        self.assertFalse(res["use"])
        self.assertNotIn("final", res)
        self.assertIn("rules", res["test"])

    def test_not_enough_labels(self):
        res = model.train_and_evaluate(self.ds.head(10), log=lambda *_: None)
        self.assertFalse(res["ok"])
        self.assertFalse(res["use"])

    def test_export_round_trip(self):
        res = model.train_and_evaluate(self.ds, min_farmer_test=0, min_gain=-1, log=lambda *_: None)
        if res["settings"]["weight"] == 0:
            self.skipTest("cross-validation chose the rules on this demo data")
        self.assertTrue(res["use"])
        out = model.to_json(res["final"], res["settings"]["weight"], res, demo=True)
        self.assertTrue(out["demo"])
        self.assertEqual(len(out["coef"][0]), 2 * len(out["features"]))
        back = model.from_json(json.loads(json.dumps(out)))
        sample = self.ds[self.ds["label"].notna()].head(20)
        self.assertTrue(np.allclose(model.model_proba(back, sample), model.model_proba(res["final"], sample), atol=1e-4))


if __name__ == "__main__":
    unittest.main()
