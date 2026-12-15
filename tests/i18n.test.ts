// The language files. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { EN, LG } from "../src/i18nStrings.ts";
import { CAUSE_KEYS, CAUSE_NAME } from "../supabase/functions/_shared/causes.ts";

test("every cause has an English name, the same as the server's", () => {
  for (const k of CAUSE_KEYS) assert.equal(EN[`cause.${k}` as keyof typeof EN], CAUSE_NAME[k], k);
});

test("Luganda only has keys that exist in English, with the same {placeholders}", () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [k, v] of Object.entries(LG)) {
    assert.ok(k in EN, `unknown key ${k}`);
    assert.equal(holes(v!), holes(EN[k as keyof typeof EN]), `placeholders differ for ${k}`);
    assert.ok(v!.trim().length > 0, `empty ${k}`);
  }
});

test("no em dashes in any text", () => {
  for (const v of [...Object.values(EN), ...Object.values(LG)]) assert.ok(!v!.includes("—"), v);
});

test("every What to do now sentence has a Luganda draft, and no stale ones are left", async () => {
  const { ADVICE_CAUSES, adviceSteps } = await import("../supabase/functions/_shared/advice.ts");
  const { LG_ADVICE } = await import("../src/adviceLg.ts");
  const all = new Set<string>();
  for (const c of ADVICE_CAUSES)
    for (const g of [null, "Cereals", "Beans and pulses", "Roots and tubers"] as const) {
      const a = adviceSteps(c, g);
      a.steps.forEach((s) => all.add(s));
      if (a.avoid) all.add(a.avoid);
    }
  for (const s of all) assert.ok(LG_ADVICE[s], `no Luganda for: ${s}`);
  for (const s of Object.keys(LG_ADVICE)) assert.ok(all.has(s), `Luganda for a step that no longer exists: ${s}`);
});
