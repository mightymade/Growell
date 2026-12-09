// patch_021 on a small in-process Postgres: the monthly satellite budget and
// the one-search-a-second queue. Run with: npm test
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

let db: PGlite;
const use = async (kind = "statistics") => (await db.query<{ ok: boolean }>(`select use_sentinel_request($1) ok`, [kind])).rows[0].ok;
const turn = async () => (await db.query<{ ms: number }>(`select take_place_search_turn() ms`)).rows[0].ms;

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;`);
  const patch = readFileSync(new URL("../supabase/patch_021_production_basics.sql", import.meta.url), "utf8");
  await db.exec(patch);
  await db.exec(patch); // safe to run twice
});

test("satellite requests are counted per month and kind, with no limit at first", async () => {
  for (let i = 0; i < 3; i++) assert.equal(await use(), true);
  assert.equal(await use("process"), true);
  const rows = (await db.query<{ kind: string; requests: number }>(`select kind, requests from sentinel_usage order by kind`)).rows;
  assert.deepEqual(rows, [{ kind: "process", requests: 1 }, { kind: "statistics", requests: 3 }]);
});

test("once the monthly limit is reached, requests are refused and not counted", async () => {
  await db.exec(`update sentinel_budget set monthly_requests = 5`);
  assert.equal(await use(), true); // 5th
  assert.equal(await use(), false);
  assert.equal(await use("process"), false);
  const n = (await db.query<{ n: number }>(`select sum(requests)::int n from sentinel_usage`)).rows[0].n;
  assert.equal(n, 5);
  await db.exec(`update sentinel_budget set monthly_requests = null`);
  assert.equal(await use(), true);
});

test("place searches queue one second apart, and a long queue is turned away", async () => {
  const waits = [await turn(), await turn(), await turn(), await turn(), await turn()];
  assert.equal(waits[0], 0);
  assert.ok(waits[1] > 800 && waits[1] <= 1000, `second wait ${waits[1]}`);
  assert.ok(waits[2] > 1800 && waits[2] <= 2000, `third wait ${waits[2]}`);
  assert.ok(waits[3] > 2800 && waits[3] <= 3000, `fourth wait ${waits[3]}`);
  assert.equal(waits[4], -1);
});

test("only the server can use them", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(db.query(`select use_sentinel_request('statistics')`), /permission denied/);
      await assert.rejects(db.query(`select take_place_search_turn()`), /permission denied/);
      await assert.rejects(db.query(`select * from place_search_cache`), /permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  }
});
