// Run with: npm test
// Runs patch_016 on a small in-process Postgres (PGlite) with a stand-in
// for the Supabase parts it needs, then checks dedupe and who may read or
// change which notifications. Row level security is real Postgres here.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
let db: PGlite;

/** Run as a signed-in farmer (or as the server when uid is null). */
async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  if (uid) {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  }
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

const notify = (farmer: string, key: string, title = "Hello") =>
  db.query<{ id: string }>(
    `insert into notifications (farmer_id, type, title, body, dedupe_key) values ($1, 'system', $2, 'Body', $3)
     on conflict (farmer_id, dedupe_key) do nothing returning id`,
    [farmer, title, key],
  );

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table farmers (id uuid primary key, notify_alerts boolean default true, notify_weekly boolean default true);
    create table fields (id uuid primary key default gen_random_uuid(), farmer_id uuid references farmers(id), field_name text, deleted_at timestamptz);
    create table anomalies (id uuid primary key default gen_random_uuid(), field_id uuid references fields(id), severity text default 'moderate');
    create table alerts (id uuid primary key default gen_random_uuid(), anomaly_id uuid references anomalies(id), message_text text,
                         date_sent timestamptz default now(), viewed_flag boolean not null default false);
    create table weed_advisories (id uuid primary key default gen_random_uuid(), field_id uuid references fields(id), title text,
                                  message_text text, created_at timestamptz default now(), viewed_flag boolean not null default false);
    create table push_subscriptions (id uuid primary key default gen_random_uuid(), farmer_id uuid references farmers(id));
  `);
  await db.query(`insert into farmers (id, notify_weekly) values ($1, false), ($2, true)`, [A, B]);
  const f = (await db.query<{ id: string }>(`insert into fields (farmer_id, field_name) values ($1, 'North plot') returning id`, [A])).rows[0].id;
  const an = (await db.query<{ id: string }>(`insert into anomalies (field_id, severity) values ($1, 'high') returning id`, [f])).rows[0].id;
  await db.query(`insert into alerts (anomaly_id, message_text) values ($1, 'Crop health dropped 22%.')`, [an]);

  const patch = readFileSync(new URL("../supabase/patch_016_notifications.sql", import.meta.url), "utf8");
  await db.exec(patch);
  await db.exec(patch); // safe to run twice
});

test("old alerts are copied into the history, once", async () => {
  const r = await db.query<{ type: string; priority: string; n: number }>(
    `select type, priority, count(*)::int n from notifications where farmer_id = $1 group by 1, 2`, [A]);
  assert.deepEqual(r.rows, [{ type: "alert", priority: "high", n: 1 }]);
});

test("old settings are carried over", async () => {
  const r = await db.query<{ channels: unknown }>(`select channels from notification_preferences where farmer_id = $1`, [A]);
  assert.deepEqual(r.rows[0].channels, { weekly_report: { push: false } });
});

test("the same dedupe key is never saved twice for a farmer", async () => {
  assert.equal((await notify(A, "weekly:2026-49")).rows.length, 1);
  assert.equal((await notify(A, "weekly:2026-49")).rows.length, 0);
  // Another farmer can have the same key.
  assert.equal((await notify(B, "weekly:2026-49")).rows.length, 1);
});

test("a farmer cannot see another farmer's notifications", async () => {
  await notify(B, "only-b", "For B");
  const seenByA = await as(A, () => db.query<{ title: string }>(`select title from notifications`));
  assert.ok(seenByA.rows.length > 0);
  assert.ok(seenByA.rows.every((r) => r.title !== "For B"));
});

test("a farmer cannot mark or archive another farmer's notifications", async () => {
  const r = await as(A, () => db.query(`update notifications set read_at = now(), archived_at = now() where dedupe_key = 'only-b'`));
  assert.equal(r.affectedRows, 0);
  const still = await db.query<{ read_at: unknown }>(`select read_at from notifications where farmer_id = $1 and dedupe_key = 'only-b'`, [B]);
  assert.equal(still.rows[0].read_at, null);
});

test("a farmer can mark read and archive their own, but change nothing else", async () => {
  const id = (await notify(A, "own-1")).rows[0].id;
  const r = await as(A, () => db.query(`update notifications set read_at = now(), archived_at = now() where id = $1`, [id]));
  assert.equal(r.affectedRows, 1);
  await assert.rejects(as(A, () => db.query(`update notifications set title = 'changed' where id = $1`, [id])), /permission denied/);
  await assert.rejects(as(A, () => db.query(`update notifications set farmer_id = $2 where id = $1`, [id, B])), /permission denied/);
  await assert.rejects(
    as(A, () => db.query(`insert into notifications (farmer_id, type, title, body, dedupe_key) values ($1, 'system', 'x', 'y', 'fake')`, [A])),
    /permission denied/,
  );
  await assert.rejects(as(A, () => db.query(`delete from notifications where id = $1`, [id])), /permission denied/);
});

test("links can only point inside the app", async () => {
  await assert.rejects(
    db.query(`insert into notifications (farmer_id, type, title, body, link, dedupe_key) values ($1, 'system', 't', 'b', 'https://evil.example', 'l1')`, [A]),
    /check/,
  );
  await assert.rejects(
    db.query(`insert into notifications (farmer_id, type, title, body, link, dedupe_key) values ($1, 'system', 't', 'b', '//evil.example', 'l2')`, [A]),
    /check/,
  );
});

test("reading the alert marks its notification read, and the other way round", async () => {
  await db.exec(`update alerts set viewed_flag = true`);
  const n = await db.query<{ read_at: unknown }>(`select read_at from notifications where type = 'alert'`);
  assert.notEqual(n.rows[0].read_at, null);

  await db.exec(`update alerts set viewed_flag = false; update notifications set read_at = null where type = 'alert'`);
  await as(A, () => db.query(`update notifications set read_at = now() where type = 'alert'`));
  const al = await db.query<{ viewed_flag: boolean }>(`select viewed_flag from alerts`);
  assert.equal(al.rows[0].viewed_flag, true);
});

test("mark all as read only touches the farmer's own", async () => {
  await notify(A, "unread-a");
  await notify(B, "unread-b");
  const n = await as(A, () => db.query<{ n: number }>(`select public.mark_all_notifications_read() n`));
  assert.ok(n.rows[0].n >= 1);
  const b = await db.query<{ read_at: unknown }>(`select read_at from notifications where farmer_id = $1 and dedupe_key = 'unread-b'`, [B]);
  assert.equal(b.rows[0].read_at, null);
});

test("deliveries and preferences are private too", async () => {
  const id = (await notify(B, "deliv-b")).rows[0].id;
  await db.query(`insert into notification_deliveries (notification_id, farmer_id, channel, status) values ($1, $2, 'push', 'sent')`, [id, B]);
  await db.query(`insert into notification_preferences (farmer_id) values ($1) on conflict do nothing`, [B]);
  const d = await as(A, () => db.query(`select * from notification_deliveries`));
  assert.equal(d.rows.length, 0);
  const p = await as(A, () => db.query(`update notification_preferences set quiet_start = '20:00' where farmer_id = $1`, [B]));
  assert.equal(p.affectedRows, 0);
  await assert.rejects(as(A, () => db.query(`insert into notification_preferences (farmer_id) values ($1)`, [B])), /row-level security/);
});

test("a push opened from the notification bar counts as clicked", async () => {
  const id = (await notify(A, "push-1")).rows[0].id;
  await db.query(`insert into notification_deliveries (notification_id, farmer_id, channel, status) values ($1, $2, 'push', 'sent')`, [id, A]);
  await as(A, () => db.query(`select public.notification_opened($1)`, [id]));
  const d = await db.query<{ status: string }>(`select status from notification_deliveries where notification_id = $1`, [id]);
  assert.equal(d.rows[0].status, "clicked");
});

test("notifications older than 90 days are archived by the cleanup", async () => {
  const id = (await notify(A, "old-1")).rows[0].id;
  await db.query(`update notifications set created_at = now() - interval '91 days' where id = $1`, [id]);
  await db.query(`select public.archive_old_notifications()`);
  const r = await db.query<{ archived_at: unknown }>(`select archived_at from notifications where id = $1`, [id]);
  assert.notEqual(r.rows[0].archived_at, null);
});
