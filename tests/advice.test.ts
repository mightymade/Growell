// "What to do now" steps. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADVICE_CAUSES, adviceSteps } from "../supabase/functions/_shared/advice.ts";
import { CAUSE_KEYS } from "../supabase/functions/_shared/causes.ts";

test("every cause has steps", () => {
  assert.deepEqual([...ADVICE_CAUSES].sort(), [...CAUSE_KEYS].sort());
  for (const c of CAUSE_KEYS) assert.ok(adviceSteps(c).steps.length >= 2, c);
});

test("plain text: no em dashes, short steps, no doses or product names", () => {
  for (const c of CAUSE_KEYS) {
    for (const group of [null, "Cereals", "Beans and pulses", "Roots and tubers"] as const) {
      const a = adviceSteps(c, group);
      for (const s of [...a.steps, a.avoid ?? ""]) {
        assert.ok(!s.includes("—"), `em dash in: ${s}`);
        assert.ok(s.length <= 200, `too long: ${s}`);
        assert.ok(!/\d+\s*(ml|g|kg|l)\b|per (litre|acre|hectare)/i.test(s), `looks like a dose: ${s}`);
      }
      for (const src of a.sources) assert.match(src.url, /^https:\/\//);
    }
  }
});

test("pests in cereals: the fall armyworm check comes after walking the field", () => {
  const plain = adviceSteps("pest_disease").steps;
  const maize = adviceSteps("pest_disease", "Cereals");
  assert.equal(maize.steps.length, plain.length + 1);
  assert.match(maize.steps[2], /fall armyworm/);
  assert.match(maize.steps[1], /W shape/);
  assert.ok(maize.sources.some((s) => /fall armyworm/i.test(s.name)));
});

test("crop-specific steps only where they apply", () => {
  assert.deepEqual(adviceSteps("drought", "Cereals").steps, adviceSteps("drought").steps);
  assert.match(adviceSteps("excess_rainfall", "Roots and tubers").steps[1], /roots/);
});
