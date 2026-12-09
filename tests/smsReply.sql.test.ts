// patch_019 on a small in-process Postgres: replies by SMS answer the right
// alert, never guess a shared number, STOP turns texts off, and only the
// server may call it. Run with: npm test
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

let db: PGlite;
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const C = "33333333-3333-3333-3333-333333333333";
let alertNew = "";
let alertOld = "";

const reply = async (from: string, kind: string | null, id: string | null = null, text = "1") =>
  (await db.query<{ r: string }>(`select record_sms_reply($1, $2, $3, $4) r`, [from, text, kind, id])).rows[0].r;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table farmers (id uuid primary key, phone_number text, is_active boolean default true);
    create table fields (id uuid primary key default gen_random_uuid(), farmer_id uuid references farmers(id), deleted_at timestamptz);
    create table anomalies (id uuid primary key default gen_random_uuid(), field_id uuid references fields(id), status text default 'open');
    create table alerts (id uuid primary key default gen_random_uuid(), anomaly_id uuid references anomalies(id),
                         date_sent timestamptz default now(), viewed_flag boolean default false);
    create table inferred_causes (anomaly_id uuid, cause_type text, confidence_pct numeric, rank int);
    create table farmer_feedback (id uuid primary key default gen_random_uuid(), alert_id uuid unique, farmer_id uuid,
                                  actual_cause text, actual_cause_key text, note text, date_submitted timestamptz);
    create table notification_preferences (farmer_id uuid primary key references farmers(id), channels jsonb not null default '{}',
                                           updated_at timestamptz default now());
  `);
  await db.query(`insert into farmers values ($1, '0772 123456', true), ($2, '+256 701 000000', true), ($3, '0701000000', true)`, [A, B, C]);
  const field = (await db.query<{ id: string }>(`insert into fields (farmer_id) values ($1) returning id`, [A])).rows[0].id;
  const mk = async (daysAgo: number) => {
    const an = (await db.query<{ id: string }>(`insert into anomalies (field_id) values ($1) returning id`, [field])).rows[0].id;
    await db.query(`insert into inferred_causes values ($1, 'drought', 60, 1), ($1, 'pest_disease', 25, 2)`, [an]);
    return (await db.query<{ id: string }>(`insert into alerts (anomaly_id, date_sent) values ($1, now() - ($2 || ' days')::interval) returning id`, [an, daysAgo])).rows[0].id;
  };
  alertOld = await mk(3);
  alertNew = await mk(1);
  await mk(20); // too old to answer by SMS
  const patch = readFileSync(new URL("../supabase/patch_019_sms_replies.sql", import.meta.url), "utf8");
  await db.exec(patch);
  await db.exec(patch); // safe to run twice
});

test("phone numbers in any common form match", async () => {
  const r = await db.query<{ k: string | null }>(`select phone_key(x) k from unnest(array['0772 123456', '+256772123456', '00256-772-123-456', '772123456', '12345', null]) x`);
  assert.deepEqual(r.rows.map((x) => x.k), ["256772123456", "256772123456", "256772123456", null, null, null]);
});

test("1 answers the newest open alert as right, using its top cause", async () => {
  assert.equal(await reply("+256772123456", "yes", "m1"), "saved_yes");
  const fb = (await db.query<Record<string, unknown>>(`select * from farmer_feedback where alert_id = $1`, [alertNew])).rows[0];
  assert.equal(fb.actual_cause_key, "drought");
  const st = (await db.query<{ status: string }>(`select a.status from anomalies a join alerts al on al.anomaly_id = a.id where al.id = $1`, [alertNew])).rows[0];
  assert.equal(st.status, "reviewed");
});

test("the same message twice is saved once", async () => {
  assert.equal(await reply("+256772123456", "no", "m1"), "repeat");
});

test("2 answers the next open alert as wrong, with no cause (not used for training)", async () => {
  assert.equal(await reply("0772123456", "no", "m2", "2"), "saved_no");
  const fb = (await db.query<Record<string, unknown>>(`select * from farmer_feedback where alert_id = $1`, [alertOld])).rows[0];
  assert.equal(fb.actual_cause_key, null);
  assert.match(String(fb.note), /SMS/);
  const st = (await db.query<{ status: string }>(`select a.status from anomalies a join alerts al on al.anomaly_id = a.id where al.id = $1`, [alertOld])).rows[0];
  assert.equal(st.status, "dismissed");
});

test("nothing left to answer (the 20-day-old alert is too old)", async () => {
  assert.equal(await reply("0772123456", "yes", "m3"), "no_open_alert");
});

test("unknown and shared numbers are never guessed", async () => {
  assert.equal(await reply("0755000000", "yes", "m4"), "unknown_number");
  assert.equal(await reply("0701000000", "yes", "m5"), "shared_number");
  assert.equal(await reply("0772123456", null, "m6", "hello"), "not_understood");
});

test("STOP turns off texts for every message type and keeps other settings", async () => {
  await db.query(`insert into notification_preferences (farmer_id, channels) values ($1, '{"alert": {"push": false, "sms": true}, "custom": {"x": 1}}')`, [A]);
  assert.equal(await reply("0772123456", "stop", "m7", "STOP"), "stopped");
  const ch = (await db.query<{ channels: Record<string, Record<string, unknown>> }>(`select channels from notification_preferences where farmer_id = $1`, [A])).rows[0].channels;
  assert.equal(ch.alert.sms, false);
  assert.equal(ch.alert.push, false);
  assert.equal(ch.weekly_report.sms, false);
  assert.deepEqual(ch.custom, { x: 1 });
});

test("every reply is logged", async () => {
  const n = (await db.query<{ n: number }>(`select count(*)::int n from sms_inbound`)).rows[0].n;
  assert.equal(n, 7); // m1 to m7; the repeat of m1 is not logged again
});

test("only the server may record replies", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(db.query(`select record_sms_reply('0772123456', '1', 'yes', 'x')`), /permission denied/);
      await assert.rejects(db.query(`select * from sms_inbound`), /permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  }
});
