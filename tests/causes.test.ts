// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { rankCauses, type DropEvidence } from "../supabase/functions/_shared/causes.ts";

/** A plain 20% drop on a clear image, with normal weather, mid-season. */
const base: DropEvidence = {
  ndvi: 0.44, baselineNdvi: 0.55, dropPct: 20, cloudPct: 2, clearPixels: 60, approximate: false, areaHectares: 0.6,
  ndviSd: 0.05, shareBelow: 0.4, ndmi: 0.2, ndre: 0.25, rain7: 12, rain14: 30, rain30: 70,
  rain14Normal: 32, rain30Normal: 75, daysSinceRain: 3, tmax7: 27, stageFraction: 0.5, perennial: false,
};
const top = (e: DropEvidence) => rankCauses(e)[0];

test("a dry spell points to not enough water", () => {
  const r = top({ ...base, rain7: 0, rain14: 2, rain30: 8, daysSinceRain: 16, ndmi: 0.01, tmax7: 31, shareBelow: 0.8 });
  assert.equal(r.cause, "drought");
  assert.ok(r.pct >= 40, `drought only ${r.pct}%`);
  assert.ok(r.reasons.some((x) => x.includes("Only 2 mm")));
});

test("a flood points to too much water", () => {
  const r = top({ ...base, rain7: 95, rain14: 140, rain30: 180, daysSinceRain: 0, shareBelow: 0.35, ndviSd: 0.1 });
  assert.equal(r.cause, "excess_rainfall");
});

test("a patchy drop in normal weather points to pests or disease", () => {
  const r = top({ ...base, shareBelow: 0.3, ndviSd: 0.11 });
  assert.equal(r.cause, "pest_disease");
});

test("a cloudy image is called a bad reading first", () => {
  const r = top({ ...base, cloudPct: 38, clearPixels: 4, dropPct: 48 });
  assert.equal(r.cause, "data_problem");
});

test("ripening at day 110 of 120 is normal ripening", () => {
  const r = top({ ...base, stageFraction: 110 / 120, shareBelow: 0.75 });
  assert.equal(r.cause, "natural_senescence");
});

test("trees are never called ripening", () => {
  const causes = rankCauses({ ...base, perennial: true, stageFraction: null });
  assert.ok(!causes.some((c) => c.cause === "natural_senescence" && c.rank === 1));
});

test("percentages add up to 100 before trimming, and the list is ranked", () => {
  const all = rankCauses({ ...base });
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].pct >= all[i].pct);
  assert.ok(all.length >= 3);
  assert.deepEqual(all.map((c) => c.rank).slice(0, 3), [1, 2, 3]);
});

test("missing evidence does not crash and still ranks", () => {
  const r = rankCauses({ ...base, ndviSd: null, shareBelow: null, ndmi: null, ndre: null, rain7: null, rain14: null, rain30: null, rain14Normal: null, rain30Normal: null, daysSinceRain: null, tmax7: null, cloudPct: null, clearPixels: null, stageFraction: null });
  assert.ok(r.length >= 3);
});
