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
