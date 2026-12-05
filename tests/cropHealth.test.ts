// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { expectedNdvi, healthScore, judgeReading, scoreWord, daysBetween } from "../supabase/functions/_shared/cropHealth.ts";
import { findCrop } from "../supabase/functions/_shared/crops.ts";

const maize = findCrop("Maize");
const beans = findCrop("Beans");
const coffee = findCrop("Coffee");

test("the plain scale keeps the old words", () => {
  assert.equal(scoreWord(healthScore(0.1, null)), "Poor");
  assert.equal(scoreWord(healthScore(0.3, null)), "Fair");
  assert.equal(scoreWord(healthScore(0.5, null)), "Good");
  assert.equal(scoreWord(healthScore(0.65, null)), "Very good");
});

test("young maize with a low reading is not called poor", () => {
  // 10 days after planting, 0.22 is normal for maize, though it is "Fair" on the plain scale.
  const r = judgeReading(maize, "2026-09-01", "2026-09-11", 0.22);
  assert.ok(r.comparedToCrop);
  assert.ok(r.word === "Good" || r.word === "Very good", r.word);
  assert.equal(scoreWord(healthScore(0.22, null)), "Fair");
});

test("maize at peak season with a low reading is flagged", () => {
  const r = judgeReading(maize, "2026-06-01", "2026-08-15", 0.25); // day 75 of 120
  assert.ok(r.word === "Poor" || r.word === "Fair", r.word);
});

test("a typical healthy field is very good, the bottom of normal is good", () => {
  const e = expectedNdvi(beans, 50)!;
  assert.equal(scoreWord(healthScore(e.typical, e)), "Very good");
  assert.equal(scoreWord(healthScore(e.low, e)), "Good");
  assert.equal(scoreWord(healthScore(e.low * 0.7, e)), "Fair");
  assert.equal(scoreWord(healthScore(e.low * 0.3, e)), "Poor");
});

test("scores always stay between 0 and 100 and rise with the reading", () => {
  const e = expectedNdvi(maize, 60)!;
  let last = -1;
  for (let v = -0.2; v <= 1.0; v += 0.01) {
    const s = healthScore(v, e);
    assert.ok(s >= 0 && s <= 100);
    assert.ok(s >= last);
    last = s;
  }
});

test("cannot judge: unknown crop, before planting, long after harvest", () => {
  assert.equal(expectedNdvi(findCrop("Something new"), 30), null);
  assert.equal(expectedNdvi(maize, -5), null);
  assert.equal(expectedNdvi(maize, 200), null);
  assert.equal(expectedNdvi(maize, null), null);
});

test("coffee with no planting date is judged as an established garden", () => {
  const e = expectedNdvi(coffee, null);
  assert.ok(e);
  assert.ok(expectedNdvi(coffee, 100)!.typical < e!.typical, "young coffee is expected lower");
});

test("days between planting and a reading", () => {
  assert.equal(daysBetween("2026-01-01", "2026-01-31"), 30);
  assert.equal(daysBetween(null, "2026-01-31"), null);
});
