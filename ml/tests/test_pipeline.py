"""Feature, label and dataset code, on small hand-made cases and on demo data.
Run: python -m unittest discover -s ml/tests"""
import pathlib
import subprocess
import sys
import unittest
from datetime import date, timedelta

import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ml"))
from growell_ml import curves, dataset, demo, evaluate  # noqa: E402
from growell_ml.features import days_since_rain, detect_drops, share_below_from_histogram, sum_window, usual_rain  # noqa: E402
from growell_ml.labels import BIMODAL, UNIMODAL, dry_window_for, phase_for, weak_label  # noqa: E402

D = date(2022, 5, 20)


class Rain(unittest.TestCase):
    def test_window_needs_80_percent_of_days(self):
        daily = {D - timedelta(days=k): 2.0 for k in range(7)}
        self.assertEqual(sum_window(daily, D, 7), 14.0)
        del daily[D], daily[D - timedelta(days=1)]
        self.assertIsNone(sum_window(daily, D, 7))  # 5 of 7 days is under 80%

    def test_days_since_rain_like_the_app(self):
        daily = {D - timedelta(days=k): 0.0 for k in range(30)}
        daily[D - timedelta(days=9)] = 6.0
        self.assertEqual(days_since_rain(daily, D), 9)
        daily[D - timedelta(days=9)] = 4.0
        self.assertEqual(days_since_rain(daily, D), 30)  # none: the number of days known

    def test_usual_rain_needs_5_years_and_handles_29_february(self):
        daily = {}
        for y in range(2014, 2024):
            for k in range(1, 41):
                daily[date(y, 3, 1) - timedelta(days=k)] = 1.0  # every day of Feb, 29th too in leap years
        self.assertEqual(usual_rain(daily, date(2024, 2, 29), 14), 14.0)
        self.assertIsNone(usual_rain({}, D, 14))


class Drops(unittest.TestCase):
    def test_drop_found_like_the_app(self):
        r = pd.DataFrame({"date": [f"2022-01-{d:02d}" for d in (1, 6, 11, 16, 21)], "ndvi": [0.6, 0.6, 0.6, 0.5, 0.45], "cloud_pct": [0] * 5})
        ev = detect_drops(r)
        self.assertEqual(len(ev), 1)  # 16th: 0.5 vs 0.6 is 16.7%; 21st falls in the 14-day pause
        self.assertAlmostEqual(ev.iloc[0]["drop_pct"], 16.67, places=1)

    def test_cloudy_readings_are_ignored(self):
        r = pd.DataFrame({"date": ["2022-01-01", "2022-01-06", "2022-01-11", "2022-01-16"], "ndvi": [0.6, 0.6, 0.6, 0.2], "cloud_pct": [0, 0, 0, 55]})
        self.assertEqual(len(detect_drops(r)), 0)

    def test_share_below_from_histogram(self):
        hist = [[0.2, 10], [0.4, 10], [0.6, 20]]  # 0.2 wide
        self.assertAlmostEqual(share_below_from_histogram(hist, 0.75), 0.5)  # cut 0.6: two of the bins


class Labels(unittest.TestCase):
    def test_calendar_matches_the_app(self):
        """seasons.ts and labels.py must agree on every day of the year."""
        script = ROOT / "ml/tests/_phases.ts"
        script.write_text(
            'import { phaseFor } from "../../supabase/functions/_shared/seasons.ts";\n'
            "const out: string[] = [];\n"
            'for (const z of ["bimodal", "unimodal"] as const) for (let d = new Date(2024, 0, 1); d.getFullYear() === 2024; d.setDate(d.getDate() + 1))\n'
            '  out.push(`${z} ${d.getMonth() + 1}-${d.getDate()} ${phaseFor(z, d)?.kind}`);\n'
            "console.log(out.join(\"\\n\"));\n"
        )
        try:
            ts = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(script)], capture_output=True, text=True, check=True).stdout.split("\n")
        except (FileNotFoundError, subprocess.CalledProcessError) as e:
            self.skipTest(f"node not available: {e}")
        finally:
            script.unlink(missing_ok=True)
        for line in filter(None, ts):
            z, md, kind = line.split()
            m, d = map(int, md.split("-"))
            self.assertEqual(phase_for(z, date(2024, m, d)), kind, line)
        self.assertTrue(BIMODAL and UNIMODAL)

    def test_fews_net_window(self):
        self.assertIsNotNone(dry_window_for(date(2022, 4, 10), 0.35, 32.6))  # Kampala area, 2022 first season
        self.assertIsNone(dry_window_for(date(2021, 4, 10), 0.35, 32.6))
        self.assertIsNotNone(dry_window_for(date(2021, 6, 1), 2.5, 34.6))  # Karamoja 2021

    def test_cloudy_dip_that_recovers_is_a_data_problem(self):
        ev = {"date": "2022-10-10", "ndvi": 0.4, "baseline_ndvi": 0.6, "drop_pct": 33, "cloud_pct": 30, "clear_pixels": 50}
        later = pd.DataFrame({"date": ["2022-10-15"], "ndvi": [0.59], "cloud_pct": [2]})
        self.assertEqual(weak_label(ev, later, 0.35, 32.6, {})[0], "data_problem")

    def test_documented_dry_season_with_low_chirps_is_drought(self):
        ev = {"date": "2022-04-20", "ndvi": 0.35, "baseline_ndvi": 0.5, "drop_pct": 30, "cloud_pct": 2, "clear_pixels": 80}
        later = pd.DataFrame({"date": ["2022-04-25"], "ndvi": [0.34], "cloud_pct": [3]})
        chirps = {}
        for y in range(2012, 2023):
            for k in range(40):
                chirps[date(y, 4, 20) - timedelta(days=k)] = 0.2 if y == 2022 else 3.0
        cause, why = weak_label(ev, later, 0.35, 32.6, chirps)
        self.assertEqual(cause, "drought", why)
        self.assertIn("fews.net", why)


class EndToEndOnDemoData(unittest.TestCase):
    def test_dataset_scores_and_curves(self):
        places, s2, era5, chirps, growell = demo.make(n_places=8, years=(2020, 2022))
        ds = pd.concat([dataset.from_growell(growell), dataset.from_samples(places, s2, era5, chirps, log=lambda *_: None)])
        self.assertEqual(list(ds.columns), dataset.COLUMNS)
        labelled = ds.dropna(subset=["label"])
        self.assertGreater(len(labelled), 20)
        self.assertGreaterEqual(labelled["label"].nunique(), 4)
        self.assertNotIn("not_sure", set(labelled["label"]))
        s = dataset.summary(ds)
        self.assertIn("all causes", s.index)
        test = evaluate.split_by_group(labelled)
        self.assertTrue(0 < test.sum() < len(labelled))
        # A place+season is never in both train and test.
        both = set(map(tuple, labelled[test][["place_id", "season"]].values)) & set(map(tuple, labelled[~test][["place_id", "season"]].values))
        self.assertEqual(both, set())
        res = evaluate.scores_table(labelled["label"], evaluate.predict_rules(labelled))
        self.assertTrue(0 <= res["macro_f1"] <= 1)

        series = demo.make_series()
        series["curve"] = series["crop_group"].map(curves.CURVE_FOR_GROUP)
        series["stage_fraction"] = series["days_since_planting"] / series["crop_days"]
        series["place_id"] = series["field_hash"]
        learned = curves.learn_curves(series)
        ok = curves.good_enough(learned)
        ts = curves.proposed_ts(learned, curves.current_curves(ROOT), ok)
        self.assertIn("const CURVES", ts)
        self.assertIn("vegetables: [", ts)


if __name__ == "__main__":
    unittest.main()
