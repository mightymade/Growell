"""The Python rules must give exactly the TypeScript answers.
Run: python -m unittest discover -s ml/tests"""
import json
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from growell_ml.rules import old_rule, rank_causes, top_cause  # noqa: E402

CASES = json.loads((pathlib.Path(__file__).parent / "rule_cases.json").read_text())


class RulesMatchTypeScript(unittest.TestCase):
    def test_every_saved_case_matches(self):
        bad = []
        for i, case in enumerate(CASES):
            got = rank_causes(case["input"])
            if got != case["output"]:
                bad.append((i, got, case["output"]))
        self.assertEqual(bad[:3], [], f"{len(bad)} of {len(CASES)} cases differ")

    def test_cases_cover_many_top_causes(self):
        tops = {c["output"][0]["cause"] for c in CASES}
        self.assertGreaterEqual(len(tops), 6, tops)


class OldRule(unittest.TestCase):
    def test_old_rain_rule(self):
        self.assertEqual(old_rule({"rain_1d": 0}), "drought")
        self.assertEqual(old_rule({"rain_1d": 20}), "excess_rainfall")
        self.assertEqual(old_rule({"rain_1d": 5}), "pest_disease")
        self.assertEqual(old_rule({"rain_1d": 0, "stage_fraction": 0.9}), "natural_senescence")


class Examples(unittest.TestCase):
    def test_dry_spell(self):
        e = dict(ndvi=0.45, baseline_ndvi=0.55, drop_pct=18, cloud_pct=3, clear_pixels=60, approximate=False,
                 rain_7=0, rain_14=2, rain_14_normal=41, days_since_rain=14, ndmi=0.02, tmax_7=31, share_below=0.8)
        self.assertEqual(top_cause(e), "drought")


if __name__ == "__main__":
    unittest.main()
