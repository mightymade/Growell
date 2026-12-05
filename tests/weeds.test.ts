// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { weedCheck, weedAdvisoryText, ADVISE_FROM, type WeedInput } from "../supabase/functions/_shared/weeds.ts";
import { expectedNdvi } from "../supabase/functions/_shared/cropHealth.ts";
import { rankCauses, type DropEvidence } from "../supabase/functions/_shared/causes.ts";

const maize = { group: "Cereals", days: 120 };

/** A maize field 4 weeks after planting, clear image, nothing odd. */
function maizeAt(days: number, ndvi: number, more: Partial<WeedInput> = {}): WeedInput {
  return {
    cropName: "Maize",
    cropDays: 120,
    longLived: false,
    daysSincePlanting: days,
    expected: expectedNdvi(maize, days),
    ndvi,
    ndre: ndvi * 0.55,
    ndviSd: 0.05,
    previous: null,
    nearbyReports: 0,
    cloudPct: 3,
    approximate: false,
    clearPixels: 50,
    ...more,
  };
}

test("young maize at a normal greenness raises nothing", () => {
  const r = weedCheck(maizeAt(28, 0.3));
  assert.equal(r.level, "none");
  assert.equal(r.signals.length, 0);
});

test("maize 4 weeks old that is as green as a grown crop looks like weeds", () => {
  const r = weedCheck(maizeAt(28, 0.6));
  assert.ok(r.score >= ADVISE_FROM, `score ${r.score}`);
  assert.equal(r.signals[0].key, "too_green_early");
  const t = weedAdvisoryText(maizeAt(28, 0.6), r);
  assert.match(t.message, /greener than young maize/);
  assert.match(t.message, /Walk the field/);
});

test("green before the planting date points to weeds or grass", () => {
  const r = weedCheck(maizeAt(-10, 0.55, { expected: null }));
  assert.equal(r.signals[0]?.key, "green_when_bare");
  assert.ok(r.score >= ADVISE_FROM);
  assert.match(weedAdvisoryText(maizeAt(-10, 0.55), r).message, /before the planting date/);
});

test("still green well after harvest time is flagged, and mentions replanting", () => {
  const r = weedCheck(maizeAt(170, 0.6, { expected: null }));
  assert.equal(r.signals[0]?.key, "green_when_bare");
  assert.match(weedAdvisoryText(maizeAt(170, 0.6), r).message, /update the planting date/);
});

test("green but a low red edge is a weak sign on its own", () => {
  const r = weedCheck(maizeAt(60, 0.55, { ndre: 0.18 }));
  assert.equal(r.signals[0]?.key, "red_edge_low");
  assert.ok(r.score < ADVISE_FROM, "one weak sign must not raise an advisory");
});

test("low red edge plus a field that got patchier adds up to an advisory", () => {
  const r = weedCheck(maizeAt(60, 0.55, { ndre: 0.15, ndviSd: 0.14, previous: { ndvi: 0.54, ndviSd: 0.06, daysAgo: 10 } }));
  assert.deepEqual(r.signals.map((s) => s.key).sort(), ["more_uneven", "red_edge_low"]);
  assert.ok(r.score >= ADVISE_FROM, `score ${r.score}`);
});

test("reports from nearby farmers alone never raise an advisory", () => {
  const r = weedCheck(maizeAt(60, 0.5, { nearbyReports: 5 }));
  assert.equal(r.score, 0);
  assert.equal(r.level, "none");
});

test("nearby reports add a little to a sign from the field itself", () => {
  const alone = weedCheck(maizeAt(28, 0.5)).score;
  const withReports = weedCheck(maizeAt(28, 0.5, { nearbyReports: 2 })).score;
  assert.ok(withReports > alone && withReports - alone < 0.15);
});

test("a cloudy image or a centre-square reading is not judged", () => {
  assert.ok(weedCheck(maizeAt(28, 0.6, { cloudPct: 45 })).skipped);
  assert.ok(weedCheck(maizeAt(28, 0.6, { approximate: true })).skipped);
});

test("the app is never more than medium sure", () => {
  const r = weedCheck(maizeAt(21, 0.9, { ndre: 0.1, nearbyReports: 9 }));
  assert.equal(r.level, "medium");
  assert.ok(r.score <= 1);
});

test("on a drop, a strong weed sign moves weeds up the cause list", () => {
  const e: DropEvidence = {
    ndvi: 0.44, baselineNdvi: 0.55, dropPct: 20, cloudPct: 2, clearPixels: 60, approximate: false, areaHectares: 0.6,
    ndviSd: 0.05, shareBelow: 0.4, ndmi: 0.2, ndre: 0.25, rain7: 12, rain14: 30, rain30: 70,
    rain14Normal: 32, rain30Normal: 75, daysSinceRain: 3, tmax7: 27, stageFraction: 0.5, perennial: false,
  };
  const before = rankCauses(e).find((c) => c.cause === "weeds")?.pct ?? 0;
  const after = rankCauses({ ...e, weedScore: 0.7, weedReasons: ["test reason"] }).find((c) => c.cause === "weeds");
  assert.ok(after && after.pct > before, `weeds ${before}% -> ${after?.pct}%`);
  assert.ok(after!.reasons.includes("test reason"));
});
