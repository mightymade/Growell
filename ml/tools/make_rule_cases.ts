// Saves cases from the real TypeScript rules (causes.ts) to
// ml/tests/rule_cases.json, so the Python copy (ml/growell_ml/rules.py) can be
// checked against them. Run again whenever causes.ts changes:
//   node --experimental-strip-types ml/tools/make_rule_cases.ts
import { writeFileSync } from "node:fs";
import { rankCauses, type DropEvidence } from "../../supabase/functions/_shared/causes.ts";

// Small fixed random generator, so the file is the same on every run.
let seed = 20261206;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const maybe = (v: number, pNull = 0.15) => (rnd() < pNull ? null : Math.round(v * 1000) / 1000);

const cases = [];
for (let i = 0; i < 500; i++) {
  const baseline = 0.3 + rnd() * 0.5;
  const dropPct = 15 + rnd() * 60;
  const e: DropEvidence = {
    ndvi: Math.round(baseline * (1 - dropPct / 100) * 1000) / 1000,
    baselineNdvi: Math.round(baseline * 1000) / 1000,
    dropPct: Math.round(dropPct * 10) / 10,
    cloudPct: maybe(rnd() * 45),
    clearPixels: rnd() < 0.15 ? null : Math.floor(rnd() * 80),
    approximate: rnd() < 0.15,
    areaHectares: maybe(0.05 + rnd() * 3),
    ndviSd: maybe(rnd() * 0.25),
    shareBelow: maybe(rnd()),
    ndmi: maybe(-0.2 + rnd() * 0.6),
    ndre: maybe(0.05 + rnd() * 0.4),
    rain7: maybe(pick([0, 2, 10, 30, 40, 70, 120]) * rnd() * 1.5),
    rain14: maybe(rnd() * 150),
    rain30: maybe(rnd() * 250),
    rain14Normal: maybe(pick([3, 20, 40, 60])),
    rain30Normal: maybe(40 + rnd() * 120),
    daysSinceRain: rnd() < 0.15 ? null : Math.floor(rnd() * 25),
    tmax7: maybe(22 + rnd() * 12),
    stageFraction: maybe(rnd() * 1.1, 0.3),
    perennial: rnd() < 0.2,
    weedScore: rnd() < 0.3 ? Math.round(rnd() * 100) / 100 : undefined,
  };
  cases.push({
    input: {
      ndvi: e.ndvi, baseline_ndvi: e.baselineNdvi, drop_pct: e.dropPct, cloud_pct: e.cloudPct, clear_pixels: e.clearPixels,
      approximate: e.approximate, area_ha: e.areaHectares, ndvi_sd: e.ndviSd, share_below: e.shareBelow, ndmi: e.ndmi, ndre: e.ndre,
      rain_7: e.rain7, rain_14: e.rain14, rain_30: e.rain30, rain_14_normal: e.rain14Normal, rain_30_normal: e.rain30Normal,
      days_since_rain: e.daysSinceRain, tmax_7: e.tmax7, stage_fraction: e.stageFraction, perennial: e.perennial,
      weed_score: e.weedScore ?? null,
    },
    output: rankCauses(e).map((c) => ({ cause: c.cause, pct: c.pct, rank: c.rank })),
  });
}
writeFileSync(new URL("../tests/rule_cases.json", import.meta.url), JSON.stringify(cases));
console.log(`saved ${cases.length} cases`);
