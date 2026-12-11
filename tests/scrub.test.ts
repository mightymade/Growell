// Error reports never carry emails, phone numbers or ids. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { scrub } from "../src/lib/scrub.ts";

test("emails, phone numbers and ids are blanked out", () => {
  assert.equal(scrub("Couldn't save sarah.n+farm@gmail.com"), "Couldn't save [email]");
  assert.equal(scrub("SMS to +256 772 123 456 failed"), "SMS to [number] failed");
  assert.equal(scrub("SMS to 0772123456 failed"), "SMS to [number] failed");
  assert.equal(scrub("field 3f2b1c4d-1234-4abc-9def-0123456789ab missing"), "field [id] missing");
});

test("ordinary messages are left alone", () => {
  assert.equal(scrub("Cannot read properties of undefined (reading 'map')"), "Cannot read properties of undefined (reading 'map')");
  assert.equal(scrub("Drop of 18% on 2026-12-04"), "Drop of 18% on 2026-12-04");
});
