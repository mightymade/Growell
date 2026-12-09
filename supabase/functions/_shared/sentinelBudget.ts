// A monthly budget for Copernicus (Sentinel Hub) requests, so a busy month
// can't use up the free quota without anyone noticing.
//
// Every request to sh.dataspace.copernicus.eu goes through sentinelFetch().
// It counts the request in sentinel_usage (patch_021) and, if a monthly
// limit is set there, refuses once the month's count reaches it. Without
// patch_021 (or outside Supabase, as in tests) it simply fetches.
//
// See the month's use:   select * from sentinel_usage order by month desc;
// Set a limit:           update sentinel_budget set monthly_requests = 20000;
// Remove the limit:      update sentinel_budget set monthly_requests = null;

export class SentinelBudgetReached extends Error {
  constructor() {
    super("This month's limit of satellite requests is reached. Checks resume next month, or raise the limit in sentinel_budget.");
  }
}

/** Counts the request and says whether it may go ahead. Fails open: a counting problem never blocks a check. */
export async function takeSentinelRequest(kind: "statistics" | "process"): Promise<boolean> {
  if (typeof Deno === "undefined") return true;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return true;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/use_sentinel_request`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_kind: kind }),
    });
    if (!res.ok) return true; // patch_021 not run yet, or a hiccup
    return (await res.json()) !== false;
  } catch {
    return true;
  }
}

/** fetch() for Copernicus, inside the monthly budget. Throws SentinelBudgetReached when it is used up. */
export async function sentinelFetch(input: string, init: RequestInit): Promise<Response> {
  const kind = input.includes("/process") ? "process" : "statistics";
  if (!(await takeSentinelRequest(kind))) throw new SentinelBudgetReached();
  return fetch(input, init);
}
