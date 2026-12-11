// Text-message replies to alerts. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSmsReply, smsAlertText, smsConfirmation, REPLY_HINT } from "../supabase/functions/_shared/smsReply.ts";

test("replies people really send are understood", () => {
  for (const t of ["1", " 1. ", "Yes", "YES!", "yes please", "ok", "Yee", "kituufu", "correct"]) assert.equal(parseSmsReply(t), "yes", t);
  for (const t of ["2", "2.", "No", "no thanks", "WRONG", "Nedda", "si kituufu"]) assert.equal(parseSmsReply(t), "no", t);
  for (const t of ["STOP", "stop", "Stop please", "unsubscribe"]) assert.equal(parseSmsReply(t), "stop", t);
  for (const t of ["", null, "hello", "3", "maybe", "12", "the beans are yellow"]) assert.equal(parseSmsReply(t), null, String(t));
});

test("an alert SMS is one message and always ends with how to answer", () => {
  const short = smsAlertText("Crop health dropped in North plot", "Possible dry spell. Check the soil.");
  assert.ok(short.endsWith(REPLY_HINT));
  assert.ok(short.length <= 160);
  const long = smsAlertText("Crop health dropped in North plot", "x ".repeat(200));
  assert.equal(long.length, 160);
  assert.ok(long.endsWith("..." + REPLY_HINT));
});

test("thank-you texts fit in one SMS, and strangers get nothing", () => {
  for (const r of ["saved_yes", "saved_no", "stopped", "no_open_alert", "not_understood"]) {
    const t = smsConfirmation(r)!;
    assert.ok(t && t.length <= 160 && !t.includes("—"), r);
  }
  for (const r of ["unknown_number", "shared_number", "repeat", "error"]) assert.equal(smsConfirmation(r), null);
});
