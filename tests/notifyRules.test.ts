// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PREFS,
  MAX_PUSH_ATTEMPTS,
  inQuietHours,
  localMinutes,
  planChannels,
  prefsFromRow,
  pushRetryStep,
  quietEndsAt,
  type NotificationPrefs,
} from "../supabase/functions/_shared/notifyRules.ts";
import { harvestReminder, plantingReminders } from "../supabase/functions/_shared/reminders.ts";

/** A time given as Kampala local time (UTC+3, no daylight saving). */
const kampala = (iso: string) => new Date(`${iso}+03:00`);
const all = { push: true, email: false, sms: false };
const plan = (p: ReturnType<typeof planChannels>, c: string) => p.find((x) => x.channel === c)!;

test("Kampala clock is read in Kampala time, not the server's", () => {
  assert.equal(localMinutes(new Date("2026-12-06T18:30:00Z")), 21 * 60 + 30);
});

test("quiet hours run across midnight in Kampala", () => {
  assert.equal(inQuietHours(kampala("2026-12-06T20:59:00"), DEFAULT_PREFS), false);
  assert.equal(inQuietHours(kampala("2026-12-06T21:00:00"), DEFAULT_PREFS), true);
  assert.equal(inQuietHours(kampala("2026-12-06T23:59:00"), DEFAULT_PREFS), true);
  assert.equal(inQuietHours(kampala("2026-12-07T00:30:00"), DEFAULT_PREFS), true);
  assert.equal(inQuietHours(kampala("2026-12-07T06:59:00"), DEFAULT_PREFS), true);
  assert.equal(inQuietHours(kampala("2026-12-07T07:00:00"), DEFAULT_PREFS), false);
});

test("quiet hours inside one day, and none when start equals end", () => {
  const day = { ...DEFAULT_PREFS, quietStart: "13:00", quietEnd: "14:00" };
  assert.equal(inQuietHours(kampala("2026-12-06T13:30:00"), day), true);
  assert.equal(inQuietHours(kampala("2026-12-06T22:00:00"), day), false);
  assert.equal(inQuietHours(kampala("2026-12-06T22:00:00"), { ...DEFAULT_PREFS, quietStart: "07:00", quietEnd: "07:00" }), false);
});

test("a push at 23:00 waits until 07:00 the next morning", () => {
  const now = kampala("2026-12-06T23:00:00");
  const p = planChannels("weekly_report", "normal", DEFAULT_PREFS, now, all);
  assert.equal(plan(p, "push").action, "queue");
  assert.equal(plan(p, "push").notBefore!.toISOString(), kampala("2026-12-07T07:00:00").toISOString());
  assert.equal(plan(p, "in_app").action, "send", "history is saved straight away");
  assert.equal(quietEndsAt(kampala("2026-12-07T02:10:00"), DEFAULT_PREFS).toISOString(), kampala("2026-12-07T07:00:00").toISOString());
});

test("an urgent alert comes through quiet hours only if the farmer allows it", () => {
  const night = kampala("2026-12-07T02:00:00");
  assert.equal(plan(planChannels("alert", "high", DEFAULT_PREFS, night, all), "push").action, "send");
  const strict: NotificationPrefs = { ...DEFAULT_PREFS, allowUrgentInQuiet: false };
  assert.equal(plan(planChannels("alert", "high", strict, night, all), "push").action, "queue");
  assert.equal(plan(planChannels("alert", "normal", DEFAULT_PREFS, night, all), "push").action, "queue");
});

test("a channel the farmer turned off is skipped, the app history still gets it", () => {
  const prefs = prefsFromRow({ channels: { weekly_report: { push: false } } });
  const p = planChannels("weekly_report", "normal", prefs, kampala("2026-12-07T09:00:00"), all);
  assert.equal(plan(p, "push").action, "skip");
  assert.match(plan(p, "push").reason!, /turned off/);
  assert.equal(plan(p, "in_app").action, "send");
  // Other types are not affected.
  assert.equal(plan(planChannels("alert", "high", prefs, kampala("2026-12-07T09:00:00"), all), "push").action, "send");
});

test("new satellite images stay in the app unless asked for; SMS stays off until set up", () => {
  const now = kampala("2026-12-07T09:00:00");
  assert.equal(plan(planChannels("new_image", "normal", DEFAULT_PREFS, now, all), "push").action, "skip");
  const wantsSms = prefsFromRow({ channels: { alert: { sms: true } } });
  assert.match(plan(planChannels("alert", "high", wantsSms, now, all), "sms").reason!, /not set up/);
  assert.equal(plan(planChannels("alert", "high", wantsSms, now, { ...all, sms: true }), "sms").action, "send");
});

test("low priority never leaves the app", () => {
  const p = planChannels("alert", "low", DEFAULT_PREFS, kampala("2026-12-07T09:00:00"), all);
  assert.equal(plan(p, "push").action, "skip");
});

test("a failed push is retried with growing waits, then given up", () => {
  const now = new Date("2026-12-07T06:00:00Z");
  const fail = { ok: false, status: 503, gone: false };
  const waits = [1, 2, 3].map((n) => pushRetryStep(fail, n, now));
  assert.deepEqual(waits.map((w) => w.status), ["queued", "queued", "queued"]);
  const mins = waits.map((w) => (w.nextAttemptAt!.getTime() - now.getTime()) / 60000);
  assert.ok(mins[0] < mins[1] && mins[1] < mins[2], `waits ${mins}`);
  const last = pushRetryStep(fail, MAX_PUSH_ATTEMPTS, now);
  assert.equal(last.status, "failed");
  assert.equal(last.deleteSubscription, false);
});

test("a device that is gone (404 or 410) is removed, not retried", () => {
  for (const status of [404, 410]) {
    const r = pushRetryStep({ ok: false, status, gone: true }, 1, new Date());
    assert.equal(r.status, "failed");
    assert.equal(r.deleteSubscription, true);
    assert.equal(r.nextAttemptAt, null);
  }
});

test("a bad request is not retried; a sent push is done", () => {
  assert.equal(pushRetryStep({ ok: false, status: 400, gone: false }, 1, new Date()).status, "failed");
  assert.equal(pushRetryStep({ ok: true, status: 201, gone: false }, 1, new Date()).status, "sent");
});

test("harvest reminder fires once about 2 weeks before the usual harvest", () => {
  const field = { id: "f1", field_name: "North plot", planted_date: "2026-08-10" };
  const maize = { name: "Maize", days: 120 };
  // Harvest around 7 December.
  assert.equal(harvestReminder(field, maize, "2026-11-10"), null);
  const r = harvestReminder(field, maize, "2026-11-23");
  assert.ok(r);
  assert.equal(r!.title, "Harvest is about 2 weeks away");
  assert.equal(r!.dedupeKey, "harvest:f1:2026-08-10");
  assert.equal(harvestReminder(field, maize, "2026-12-01"), null);
  assert.equal(harvestReminder(field, { name: "Coffee", days: 1095, perennial: true }, "2026-11-23"), null);
});

test("planting reminders follow the area's seasons", () => {
  const mukono = { lat: 0.35, lon: 32.75 }; // two rainy seasons
  const gulu = { lat: 3.0, lon: 32.3 }; // one long season
  const feb20 = plantingReminders([mukono], "2026-02-20");
  assert.equal(feb20.length, 1);
  assert.match(feb20[0].body, /Long rains/);
  assert.equal(plantingReminders([mukono], "2026-08-20")[0]?.dedupeKey.includes("Short rains"), true);
  assert.equal(plantingReminders([gulu], "2026-02-20").length, 0, "the north plants later");
  assert.equal(plantingReminders([gulu], "2026-04-01").length, 1);
  assert.equal(plantingReminders([mukono], "2026-06-15").length, 0);
  assert.equal(plantingReminders([{ lat: 51.5, lon: 0 }], "2026-02-20").length, 0, "outside Uganda");
});
