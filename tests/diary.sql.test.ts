// patch_020 on a small in-process Postgres: each farmer reads and writes
// only their own fields' diary, and the checks keep the data sensible.
// Run with: npm test
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
let db: PGlite;
let fieldA = "";
let fieldB = "";
let gone = "";

async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
const add = (uid: string, field: string, kind: string, extra = "") =>
  as(uid, () => db.query(`insert into field_diary (field_id, kind${extra ? ", " + extra.split("=")[0] : ""}) values ($1, $2${extra ? ", " + extra.split("=")[1] : ""})`, [field, kind]));

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table farmers (id uuid primary key);
    create table fields (id uuid primary key default gen_random_uuid(), farmer_id uuid references farmers(id), deleted_at timestamptz);
    grant select on fields to authenticated;
  `);
  await db.query(`insert into farmers values ($1), ($2)`, [A, B]);
  fieldA = (await db.query<{ id: string }>(`insert into fields (farmer_id) values ($1) returning id`, [A])).rows[0].id;
  fieldB = (await db.query<{ id: string }>(`insert into fields (farmer_id) values ($1) returning id`, [B])).rows[0].id;
  gone = (await db.query<{ id: string }>(`insert into fields (farmer_id, deleted_at) values ($1, now()) returning id`, [A])).rows[0].id;
  const patch = readFileSync(new URL("../supabase/patch_020_farm_diary.sql", import.meta.url), "utf8");
  await db.exec(patch);
  await db.exec(patch); // safe to run twice
});

test("a farmer adds to their own field's diary", async () => {
  await add(A, fieldA, "weeded");
  await add(A, fieldA, "harvested", "quantity, unit=12, 'bags'");
  const rows = await as(A, () => db.query<{ farmer_id: string }>(`select farmer_id from field_diary`));
  assert.equal(rows.rows.length, 2);
  assert.ok(rows.rows.every((r) => r.farmer_id === A));
});

test("not on someone else's field, nor a deleted one", async () => {
  await assert.rejects(add(A, fieldB, "weeded"), /row-level security/);
  await assert.rejects(add(A, gone, "weeded"), /row-level security/);
});

test("nobody reads, changes or deletes another farmer's entries", async () => {
  await add(B, fieldB, "planted");
  const seen = await as(A, () => db.query(`select * from field_diary where field_id = $1`, [fieldB]));
  assert.equal(seen.rows.length, 0);
  const upd = await as(A, () => db.query(`update field_diary set note = 'x' where field_id = $1`, [fieldB]));
  assert.equal(upd.affectedRows, 0);
  const del = await as(A, () => db.query(`delete from field_diary where field_id = $1`, [fieldB]));
  assert.equal(del.affectedRows, 0);
  await assert.rejects(as(A, () => db.query(`update field_diary set field_id = $1 where field_id = $2`, [fieldB, fieldA])), /row-level security/);
});

test("amounts only on harvests, with a unit; no future dates; known kinds", async () => {
  await assert.rejects(add(A, fieldA, "weeded", "quantity, unit=3, 'kg'"), /field_diary_amount/);
  await assert.rejects(add(A, fieldA, "harvested", "quantity=3"), /field_diary_amount/);
  await assert.rejects(add(A, fieldA, "harvested", "quantity, unit=3, 'sacks'"), /check/);
  await assert.rejects(add(A, fieldA, "weeded", "entry_date=current_date + 5"), /field_diary_date/);
  await assert.rejects(add(A, fieldA, "danced"), /check/);
});

test("deleting a field deletes its diary", async () => {
  await db.query(`delete from fields where id = $1`, [fieldA]);
  const left = await db.query(`select * from field_diary where field_id = $1`, [fieldA]);
  assert.equal(left.rows.length, 0);
});

test("visitors who are not signed in see nothing", async () => {
  await db.exec(`set role anon`);
  try {
    await assert.rejects(db.query(`select * from field_diary`), /permission denied/);
  } finally {
    await db.exec(`reset role`);
  }
});
