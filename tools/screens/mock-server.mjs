// Fake Supabase, weather and map tiles for the screen harness. Shared by
// shoot.mjs (screenshots and checks) and lighthouse.mjs (speed scores).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildData, ADMIN, TODAY, UID, EMAIL } from "./mock-data.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MOCK_HOST = "mock.supabase.co";

// ---- Fake session --------------------------------------------------------
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const EXP = Math.floor(Date.UTC(2030, 0, 1) / 1000);
const JWT = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: UID, email: EMAIL, exp: EXP, role: "authenticated", aud: "authenticated" })}.sig`;
const USER = { id: UID, aud: "authenticated", role: "authenticated", email: EMAIL, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-08-07T00:00:00Z" };
export const SESSION = { access_token: JWT, refresh_token: "r", expires_in: 3600, expires_at: EXP, token_type: "bearer", user: USER };

const TILE = fs.readFileSync(path.join(HERE, "assets/tile.png"));
const FRAME = "data:image/png;base64," + fs.readFileSync(path.join(HERE, "assets/frame.png")).toString("base64");

// ---- Fake network --------------------------------------------------------
function applyFilters(rows, qs) {
  for (const [k, v] of qs.entries()) {
    if (["select", "order", "limit", "offset"].includes(k)) continue;
    if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    else if (v.startsWith("neq.")) rows = rows.filter((r) => String(r[k]) !== v.slice(4));
    else if (v.startsWith("in.")) { const ids = v.slice(4, -1).split(","); rows = rows.filter((r) => ids.includes(String(r[k]))); }
    else if (v.startsWith("gte.")) rows = rows.filter((r) => String(r[k]) >= v.slice(4));
    else if (v.startsWith("lte.")) rows = rows.filter((r) => String(r[k]) <= v.slice(4));
    else if (v.startsWith("lt.")) rows = rows.filter((r) => String(r[k]) < v.slice(3));
    else if (v === "is.null") rows = rows.filter((r) => r[k] == null);
    else if (v === "not.is.null") rows = rows.filter((r) => r[k] != null);
  }
  const order = qs.get("order");
  if (order) {
    const [col, ...rest] = order.split(",")[0].split(".");
    const desc = rest.includes("desc");
    rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (desc ? -1 : 1));
  }
  const lim = qs.get("limit");
  if (lim) rows = rows.slice(0, Number(lim));
  return rows;
}

export function makeHandler(screen) {
  const scenario = screen.scenario ?? "normal";
  const data = buildData(scenario === "fresh" ? "normal" : scenario);
  if (scenario === "fresh") {
    // A field added yesterday: no readings yet.
    data.satellite_images = data.satellite_images.filter((r) => r.field_id !== "f2");
  }
  return async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body, status = 200, headers = {}) =>
      route.fulfill({ status, body: JSON.stringify(body), headers: { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", ...headers } });
    if (req.method() === "OPTIONS")
      return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (/arcgisonline|openstreetmap|unpkg\.com/.test(u.host)) return route.fulfill({ status: 200, body: TILE, headers: { "content-type": "image/png" } });
    if (u.host.includes("open-meteo")) {
      const time = Array.from({ length: 5 }, (_, i) => new Date(TODAY.getTime() + i * 86400000).toISOString().slice(0, 10));
      return json({ daily: { time, precipitation_sum: [0, 2.4, 7.1, 1.0, 4.6], temperature_2m_max: [28, 27, 25, 26, 27], temperature_2m_min: [18, 18, 17, 18, 19] } });
    }
    if (u.host.includes("nominatim")) return json([]);
    if (u.host !== MOCK_HOST) return route.continue();

    // Auth answers always work, so the app can start in every scenario.
    if (u.pathname.startsWith("/auth/v1/user")) return json(USER);
    if (u.pathname.startsWith("/auth/v1/token")) return json(SESSION);
    if (u.pathname.startsWith("/auth/v1/logout")) return route.fulfill({ status: 204 });
    if (u.pathname.startsWith("/auth/v1/")) return json({});

    if (scenario === "slow") await new Promise((r) => setTimeout(r, 20000));
    if (scenario === "errors") return json({ message: "Service unavailable", code: "503" }, 503);

    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      if (fn === "is_admin") return json(Boolean(screen.admin));
      if (fn in ADMIN) return json(ADMIN[fn]);
      return json(null);
    }
    if (u.pathname.startsWith("/functions/v1/field-frame")) {
      const ring = data.fields[0]?.boundary_coords.coordinates[0] ?? [[32.75, 0.35]];
      const lats = ring.map((p) => p[1]); const lons = ring.map((p) => p[0]);
      return json({ image: FRAME, bounds: [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]] });
    }
    if (u.pathname.startsWith("/functions/v1/")) return json({});
    if (u.pathname.startsWith("/rest/v1/")) {
      const name = u.pathname.split("/")[3];
      const accept = req.headers()["accept"] ?? "";
      if (["PATCH", "POST", "DELETE"].includes(req.method())) return json(accept.includes("object") ? {} : []);
      const rows = applyFilters(data[name] ?? [], u.searchParams);
      if (accept.includes("vnd.pgrst.object")) return json(rows[0] ?? null);
      return json(rows, 200, { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
    }
    if (u.pathname.startsWith("/storage/v1/")) return route.fulfill({ status: 404, body: "" });
    return json({});
  };
}

