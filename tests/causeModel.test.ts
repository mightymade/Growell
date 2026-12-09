// Part G: the TypeScript model must give the same answers as the Python one.
// The cases come from ml/tools/make_model_cases.py (a model trained on DEMO data).
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankCauses, type DropEvidence } from "../supabase/functions/_shared/causes.ts";
import { blendShares, checkModel, rankCausesBest, savedModel, type CauseModel } from "../supabase/functions/_shared/causeModel.ts";

type Input = Record<string, number | boolean | null>;
const file = JSON.parse(readFileSync(new URL("../ml/tests/model_cases.json", import.meta.url), "utf8")) as {
  model: CauseModel;
  cases: { input: Input; shares: number[]; output: { cause: string; pct: number; rank: number }[] }[];
};

const evidence = (i: Input): DropEvidence => ({
  ndvi: i.ndvi as number, baselineNdvi: i.baseline_ndvi as number, dropPct: i.drop_pct as number,
  cloudPct: i.cloud_pct as number | null, clearPixels: i.clear_pixels as number | null, approximate: i.approximate as boolean,
  areaHectares: i.area_ha as number | null, ndviSd: i.ndvi_sd as number | null, shareBelow: i.share_below as number | null,
  ndmi: i.ndmi as number | null, ndre: i.ndre as number | null, rain7: i.rain_7 as number | null, rain14: i.rain_14 as number | null,
  rain30: i.rain_30 as number | null, rain14Normal: i.rain_14_normal as number | null, rain30Normal: i.rain_30_normal as number | null,
  daysSinceRain: i.days_since_rain as number | null, tmax7: i.tmax_7 as number | null, stageFraction: i.stage_fraction as number | null,
  perennial: i.perennial as boolean, weedScore: i.weed_score as number | null,
});

// A demo model is refused by checkModel, so these tests use a copy marked real.
const model = checkModel({ ...file.model, demo: false });

test("the demo model file is refused as it is, and accepted when marked real", () => {
  assert.equal(checkModel(file.model), null);
  assert.ok(model);
});

test("the shares match Python's blend() for every saved case", () => {
  for (const c of file.cases) {
    const got = blendShares(model!, evidence(c.input)).map((x) => x.share);
    got.forEach((v, i) => assert.ok(Math.abs(v - c.shares[i]) < 1e-9, `share ${i}: ${v} vs ${c.shares[i]}`));
  }
});

test("the ranked percentages match Python's", () => {
  for (const c of file.cases) {
    const got = rankCausesBest(evidence(c.input), model).ranked.map(({ cause, pct, rank }) => ({ cause, pct, rank }));
    assert.deepEqual(got, c.output);
  }
});

test("causes the model never learned keep the rules' share", () => {
  const unseen = ["pest_disease", "nutrient", "weeds", "boundary", "natural_senescence", "harvest_or_clearing", "data_problem", "drought", "excess_rainfall"]
    .filter((k) => !model!.classes.includes(k as never));
  assert.ok(unseen.length > 0, "the demo model learned every cause; pick a case another way");
  const e = evidence(file.cases[0].input);
  const blended = blendShares(model!, e);
  const rules = blendShares({ ...model!, weight: 1e-12 }, e);
  for (const k of unseen) {
    assert.ok(Math.abs(blended.find((x) => x.cause === k)!.share - rules.find((x) => x.cause === k)!.share) < 1e-9);
  }
});

test("with no saved model the app uses the rules alone", () => {
  assert.equal(savedModel(), null);
  const e = evidence(file.cases[3].input);
  const r = rankCausesBest(e);
  assert.equal(r.source, "rules");
  assert.equal(r.modelVersion, null);
  assert.deepEqual(r.ranked, rankCauses(e));
});

test("broken or unsafe model files are refused", () => {
  const good = { ...file.model, demo: false };
  assert.equal(checkModel(null), null);
  assert.equal(checkModel({ format: 1, version: null }), null);
  assert.equal(checkModel({ ...good, format: 2 }), null);
  assert.equal(checkModel({ ...good, weight: 0 }), null);
  assert.equal(checkModel({ ...good, features: [...good.features.slice(1), "made_up"] }), null);
  assert.equal(checkModel({ ...good, classes: ["drought", "locusts"] }), null);
  assert.equal(checkModel({ ...good, coef: good.coef.slice(1) }), null);
  assert.equal(checkModel({ ...good, medians: good.medians.map(() => Number.NaN) }), null);
});
