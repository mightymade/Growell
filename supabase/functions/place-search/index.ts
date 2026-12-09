// Place search for drawing a field (Add field), through one shared cache.
//
// OpenStreetMap's Nominatim allows at most one request per second for the
// WHOLE app, asks apps to identify themselves and to cache results
// (https://operations.osmfoundation.org/policies/nominatim/). Calling it
// from each farmer's browser can't keep to that, so the app asks here:
//   - repeats are answered from place_search_cache (30 days);
//   - new searches wait their turn (take_place_search_turn, patch_021);
//   - results are limited to Uganda, which also makes them more accurate.
//
// POST { q } (signed-in farmers only) -> { results: [{ display_name, lat, lon }], cached }
// Deploy: supabase functions deploy place-search

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normaliseQuery } from "../_shared/placeSearch.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CONTACT = Deno.env.get("CONTACT_EMAIL") ?? "humblehumphrey14@gmail.com";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Signed-in farmers only (the platform checks the token; this checks it is a real user).
  const auth = req.headers.get("Authorization") ?? "";
  const { data: user } = await db.auth.getUser(auth.replace(/^Bearer /, ""));
  if (!user?.user) return json({ error: "Please log in again." }, 401);

  const body = await req.json().catch(() => ({}));
  const q = normaliseQuery(body?.q);
  if (!q) return json({ error: "Type a place to search for." }, 400);

  const { data: hit } = await db.from("place_search_cache").select("results, fetched_at").eq("query", q).maybeSingle();
  if (hit && Date.now() - new Date(hit.fetched_at as string).getTime() < 30 * 86_400_000) {
    return json({ results: hit.results, cached: true });
  }

  const { data: wait, error: turnErr } = await db.rpc("take_place_search_turn");
  if (turnErr) {
    console.error(`take_place_search_turn: ${turnErr.message}`);
    return json({ error: "Search is busy. Please try again in a moment." }, 503);
  }
  if (wait === -1) return json({ error: "Search is busy. Please try again in a moment." }, 429);
  if (wait > 0) await sleep(wait);

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ug&q=${encodeURIComponent(q)}`;
  let results: { display_name: string; lat: string; lon: string }[];
  try {
    const res = await fetch(url, { headers: { "User-Agent": `Growell/1.0 (crop monitoring for farmers in Uganda; ${CONTACT})`, "Accept-Language": "en" } });
    if (!res.ok) {
      console.warn(`nominatim ${res.status}`);
      return json({ error: "Search isn't working right now. Please try again later." }, 502);
    }
    const raw = (await res.json()) as { display_name: string; lat: string; lon: string }[];
    results = raw.map(({ display_name, lat, lon }) => ({ display_name, lat, lon }));
  } catch (err) {
    console.warn(`nominatim failed: ${(err as Error).message}`);
    return json({ error: "Search isn't working right now. Please try again later." }, 502);
  }
  await db.from("place_search_cache").upsert({ query: q, results, fetched_at: new Date().toISOString() });
  return json({ results, cached: false });
});
