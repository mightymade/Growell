import { supabase } from "../supabase";
import { normaliseQuery } from "../../../supabase/functions/_shared/placeSearch";

export type PlaceResult = { display_name: string; lat: string; lon: string };

// Searches already made on this device, so going back and forth is free.
const memo = new Map<string, PlaceResult[]>();
let lastDirect = 0;

/**
 * Towns, villages and places in Uganda matching the text, best first (up to 5).
 *
 * Goes through the place-search function, which shares one cache and keeps
 * the whole app within OpenStreetMap's limit of one search per second.
 * Before that function is deployed, it asks Nominatim directly, at most once
 * a second from this device.
 */
export async function searchPlaces(text: string): Promise<PlaceResult[]> {
  const q = normaliseQuery(text);
  if (!q) return [];
  const seen = memo.get(q);
  if (seen) return seen;

  const { data, error } = await supabase.functions.invoke("place-search", { body: { q } });
  let results: PlaceResult[] | null = Array.isArray(data?.results) ? data.results : null;
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    // Deployed and answering: show its message (busy, not signed in, and so on).
    if (status && status !== 404) {
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
      throw new Error(body?.error ?? "Search failed. Please try again.");
    }
  }
  if (!results) results = await searchDirect(q);
  memo.set(q, results);
  return results;
}

async function searchDirect(q: string): Promise<PlaceResult[]> {
  const wait = lastDirect + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastDirect = Date.now();
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ug&q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error("Search isn't working right now. Please try again later.");
  const raw = (await res.json()) as PlaceResult[];
  return raw.map(({ display_name, lat, lon }) => ({ display_name, lat, lon }));
}
