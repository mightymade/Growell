// Run with: npm test
// patch_017 and patch_018 on a small in-process Postgres: the export is
// anonymous, leaves out deleted fields and deactivated accounts, holds back
// answers from farmers who have not accepted the training policy, and app
// users cannot read it.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

let db: PGlite;
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const poly = (lon: number, lat: number) =>
  JSON.stringify({ type: "Polygon", coordinates: [[[lon, lat], [lon + 0.001, lat], [lon + 0.001, lat + 0.001], [lon, lat + 0.001], [lon, lat]]] });

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    create table farmers (id uuid primary key, name text, phone_number text, is_active boolean default true, terms_version text);
    create table fields (id uuid primary key default gen_random_uuid(), farmer_id uuid, field_name text, crop_type text,
      planted_date date, area_hectares numeric, boundary_coords jsonb, deleted_at timestamptz);
    create table anomalies (id uuid primary key default gen_random_uuid(), field_id uuid, date_detected date, status text default 'open');
    create table drop_evidence (anomaly_id uuid primary key, ndvi numeric, baseline_ndvi numeric, drop_pct numeric, cloud_pct numeric,
      clear_pixels int, is_approximate boolean default false, ndvi_sd numeric, share_below numeric, ndmi numeric, ndre numeric,
      rain_7d numeric, rain_14d numeric, rain_30d numeric, rain_14d_normal numeric, rain_30d_normal numeric, days_since_rain int,
      tmax_7d numeric, stage_fraction numeric, days_since_planting int, rain_daily jsonb default '[]');
    create table inferred_causes (anomaly_id uuid, cause_type text, confidence_pct numeric, rank int, source text);
    create table alerts (id uuid primary key default gen_random_uuid(), anomaly_id uuid);
    create table farmer_feedback (id uuid primary key default gen_random_uuid(), alert_id uuid, actual_cause text, actual_cause_key text,
      note text, date_submitted timestamptz default now());
    create table satellite_images (field_id uuid, capture_date date, ndvi_value numeric, cloud_cover_pct numeric, is_approximate boolean);
    create table weed_checks (field_id uuid, image_date date, crop_type text, days_since_planting int, ndvi numeric, ndre numeric,
      ndvi_sd numeric, cloud_pct numeric, score numeric, level text, signals jsonb default '[]', skipped text);
    create table weed_advisories (field_id uuid, image_date date, answer text);
  `);
  const patch015 = readFileSync(new URL("../supabase/patch_015_weed_check.sql", import.meta.url), "utf8");
  const centre = patch015.slice(patch015.indexOf("create or replace function public.field_centre"), patch015.indexOf("create or replace function public.nearby_weed_reports"));
  await db.exec(centre);
  await db.query(`insert into farmers values ($1, 'Sarah Namukasa', '0776 000000', true, '2026-12-09'), ($2, 'Gone', '0700', false, '2026-12-09')`, [A, B]);
  const mk = async (farmer: string, name: string, deleted = false) =>
    (await db.query<{ id: string }>(`insert into fields (farmer_id, field_name, crop_type, planted_date, area_hectares, boundary_coords, deleted_at)
      values ($1, $2, 'Maize', '2026-03-01', 0.437, $3, $4) returning id`, [farmer, name, poly(32.7553, 0.3533), deleted ? new Date().toISOString() : null])).rows[0].id;
  const live = await mk(A, "North plot");
  const deleted = await mk(A, "Old plot", true);
  const inactive = await mk(B, "Their plot");
  for (const f of [live, deleted, inactive]) {
    const an = (await db.query<{ id: string }>(`insert into anomalies (field_id, date_detected) values ($1, '2026-05-01') returning id`, [f])).rows[0].id;
    await db.query(`insert into drop_evidence (anomaly_id, ndvi, baseline_ndvi, drop_pct, rain_daily) values ($1, 0.4, 0.55, 27, '[{"date":"2026-05-01","mm":4.5}]')`, [an]);
    await db.query(`insert into inferred_causes values ($1, 'drought', 62, 1, 'rules'), ($1, 'pest_disease', 21, 2, 'rules')`, [an]);
    const al = (await db.query<{ id: string }>(`insert into alerts (anomaly_id) values ($1) returning id`, [an])).rows[0].id;
    await db.query(`insert into farmer_feedback (alert_id, actual_cause, actual_cause_key, note) values ($1, 'drought', 'drought', 'my neighbour John said')`, [al]);
    await db.query(`insert into satellite_images values ($1, '2026-04-01', 0.5, 3, false)`, [f]);
  }
  const patch = readFileSync(new URL("../supabase/patch_017_ml_export.sql", import.meta.url), "utf8");
  await db.exec(patch);
  await db.exec(patch); // safe to run twice
  const consent = readFileSync(new URL("../supabase/patch_018_training_consent.sql", import.meta.url), "utf8");
  await db.exec(consent);
  await db.exec(consent);
});

test("only live fields of active farmers are exported", async () => {
  const r = await db.query<{ n: number }>(`select count(*)::int n from ml.drop_events`);
  assert.equal(r.rows[0].n, 1);
  const s = await db.query<{ n: number }>(`select count(*)::int n from ml.ndvi_series`);
  assert.equal(s.rows[0].n, 1);
});

test("no names, phones, notes, field ids or exact places", async () => {
  const r = await db.query<Record<string, unknown>>(`select * from ml.drop_events`);
  const row = r.rows[0];
  const text = JSON.stringify(row);
  for (const bad of ["Sarah", "0776", "John", "North plot", "32.7553", "0.3533"]) assert.ok(!text.includes(bad), `leaked ${bad}`);
  const ids = (await db.query<{ id: string }>(`select id from fields`)).rows.map((x) => x.id);
  for (const id of ids) assert.ok(!text.includes(id), "leaked a field id");
  assert.equal(Number(row.lat_r), 0.35);
  assert.equal(Number(row.lon_r), 32.75);
  assert.equal(Number(row.area_ha), 0.4);
  assert.equal(String(row.field_hash).length, 16);
});

test("the export has the features, the rules' answer and the farmer's label", async () => {
  const row = (await db.query<Record<string, unknown>>(`select * from ml.drop_events`)).rows[0];
  assert.equal(row.rules_top_cause, "drought");
  assert.equal(row.actual_cause_key, "drought");
  assert.equal(Number(row.rain_1d), 4.5);
  assert.equal(Number(row.drop_pct), 27);
});

test("answers are held back until the farmer accepts the training policy", async () => {
  const one = async () => (await db.query<Record<string, unknown>>(`select actual_cause_key, answer_held_back from ml.drop_events`)).rows[0];
  assert.deepEqual(await one(), { actual_cause_key: "drought", answer_held_back: false });
  for (const old of ["2026-11-01", null]) {
    await db.query(`update farmers set terms_version = $1 where id = $2`, [old, A]);
    assert.deepEqual(await one(), { actual_cause_key: null, answer_held_back: true });
    const counts = (await db.query<{ label: string }>(`select label from ml.label_counts`)).rows.map((r) => r.label);
    assert.deepEqual(counts, ["(held back: policy not yet accepted)"]);
  }
  await db.query(`update farmers set terms_version = '2026-12-09' where id = $1`, [A]);
});

test("the same field always gets the same hash", async () => {
  const a = (await db.query<{ h: string }>(`select field_hash h from ml.drop_events`)).rows[0].h;
  const b = (await db.query<{ h: string }>(`select field_hash h from ml.ndvi_series`)).rows[0].h;
  assert.equal(a, b);
});

test("app users cannot read the export", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(db.query(`select * from ml.drop_events`), /permission denied/);
      await assert.rejects(db.query(`select salt from ml.config`), /permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  }
});
