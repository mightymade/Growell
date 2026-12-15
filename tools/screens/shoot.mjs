// Screen harness for Growell.
//
// Renders every screen with fake data (no real Supabase account needed),
// at phone, tablet and desktop widths, in light and dark mode, and saves a
// screenshot of each. It can also run automatic checks on every screen:
// axe accessibility rules, sideways scrolling, small tap targets and tiny
// text.
//
// Needs Node and npm only (no admin rights):
//   npm install
//   npx playwright install chromium        (once, downloads a browser)
//   node tools/screens/shoot.mjs           (all screens, all widths)
//
// Options:
//   --out docs/audit/after     where to save (default docs/audit/before)
//   --only home,field          only these screens (names are listed below)
//   --widths 390,1280          only these widths
//   --themes dark              only this theme
//   --checks                   also run axe and the layout checks
//   --url http://localhost:5174  use a dev server you started yourself
//
// When --url is not given, the script starts its own dev server on port
// 5174, pointed at a fake Supabase address, so your real .env.local is
// never used and nothing real is touched.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { makeHandler, SESSION, MOCK_HOST } from "./mock-server.mjs";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

// ---- Options -------------------------------------------------------------
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? dflt : args[i + 1];
};
const OUT = path.resolve(ROOT, opt("out", "docs/audit/before"));
const ONLY = opt("only", "") ? opt("only").split(",") : null;
const WIDTHS = (opt("widths", "360,390,430,768,1280,1536")).split(",").map(Number);
const THEMES = opt("themes", "light,dark").split(",");
const CHECKS = args.includes("--checks");
let BASE = opt("url", "");

// ---- Screens -------------------------------------------------------------
// Each screen: path, and optional scenario, signed (default true), admin,
// wait (ms), actions (run after load), phoneOnly / desktopOnly, full page.
const click = (selector) => async (pg) => { await pg.locator(selector).first().click(); };
const clickText = (text) => async (pg) => { await pg.getByText(text, { exact: false }).first().click(); };
const clickRole = (role, name) => async (pg) => { await pg.getByRole(role, { name }).first().click(); };

const SCREENS = {
  landing: { path: "/", signed: false, full: true },
  login: { path: "/login", signed: false },
  "login-forgot": { path: "/login", signed: false, actions: [clickRole("button", /forgot/i)] },
  signup: { path: "/signup", signed: false },
  // Luganda (draft): the first screens a farmer sees.
  "landing-lg": { path: "/", signed: false, lang: "lg" },
  "login-lg": { path: "/login", signed: false, lang: "lg" },
  "signup-lg": { path: "/signup", signed: false, lang: "lg" },
  "home-lg": { path: "/home", lang: "lg" },
  "fields-lg": { path: "/fields", lang: "lg" },
  "field-lg": { path: "/fields/f1", lang: "lg", wait: 2500 },
  "add-field-lg": { path: "/fields/new", lang: "lg", wait: 2000 },
  "alerts-lg": { path: "/notifications?show=alerts", lang: "lg", actions: [async (pg) => { await pg.getByRole("button", { name: /Ky'okola kati/ }).first().click(); }] },
  "notifications-lg": { path: "/notifications", lang: "lg" },
  "signup-errors": { path: "/signup", signed: false, actions: [clickRole("button", /continue|next|create/i)] },
  privacy: { path: "/privacy", signed: false },
  "account-deleted": { path: "/account-deleted", signed: false },
  home: { path: "/home", full: true },
  "home-clear": { path: "/home", scenario: "allclear" },
  "home-empty": { path: "/home", scenario: "empty" },
  "home-many": { path: "/home", scenario: "many", full: true },
  "home-push": { path: "/home", pushPrompt: true, grantPush: true },
  "home-loading": { path: "/home", scenario: "slow", wait: 700 },
  "home-error": { path: "/home", scenario: "errors", wait: 40000 },
  "home-offline": { path: "/home", scenario: "offline" },
  bell: { path: "/home", actions: [clickRole("button", /notification|alerts? to/i)] },
  fields: { path: "/fields", full: true },
  "fields-many": { path: "/fields", scenario: "many", full: true },
  "fields-search-none": { path: "/fields", scenario: "many", phoneOnly: true, actions: [async (pg) => { await pg.getByRole("button", { name: "Search your fields" }).click(); await pg.getByRole("searchbox").first().fill("zzz"); }] },
  "fields-filter-open": { path: "/fields", scenario: "many", phoneOnly: true, actions: [async (pg) => { await pg.getByRole("button", { name: /^Filter fields/ }).click(); }] },
  "fields-filtered": { path: "/fields", scenario: "many", phoneOnly: true, actions: [async (pg) => { await pg.getByRole("button", { name: /^Filter fields/ }).click(); await pg.getByRole("menuitemradio", { name: "Needs attention" }).click(); }] },
  field: { path: "/fields/f1", full: true, wait: 2500 },
  "diary-add": { path: "/fields/f1", wait: 2500, actions: [async (pg) => {
    await pg.getByRole("region", { name: "Field diary" }).getByRole("button", { name: /^Add/ }).click();
    await pg.getByRole("dialog", { name: "Add to the diary" }).getByRole("radio", { name: "Harvested" }).click();
  }] },
  "field-more": { path: "/fields/f1", phoneOnly: true, wait: 2000, actions: [clickRole("button", /more/i)] },
  "field-delete": { path: "/fields/f1", wait: 2000, actions: [async (pg) => {
    // Phones: the "more" sheet, then Delete field. Computers: the bin icon in the sidebar.
    const more = pg.getByRole("button", { name: /more actions/i });
    if (await more.isVisible().catch(() => false)) {
      await more.click();
      await pg.waitForTimeout(700);
      await pg.getByRole("dialog").getByRole("button", { name: /delete field/i }).click();
    } else {
      // Tablets start with the sidebar narrow; open it to reach the field list.
      const expand = pg.getByRole("button", { name: /expand sidebar/i });
      if (await expand.isVisible().catch(() => false)) { await expand.click(); await pg.waitForTimeout(500); }
      await pg.getByRole("button", { name: /delete north plot/i }).first().click();
    }
  }] },
  "field-switcher": { path: "/fields/f1", phoneOnly: true, wait: 2000, actions: [clickRole("button", /switch|choose field|north plot/i)] },
  "field-stage-edit": { path: "/fields/f1", wait: 2000, actions: [clickRole("button", /^edit/i)] },
  "field-loading": { path: "/fields/f1", scenario: "slow", wait: 700 },
  "field-new": { path: "/fields/f2", scenario: "fresh", wait: 2000, full: true },
  addfield: { path: "/fields/new", wait: 2000 },
  "tour-home": { path: "/home", tour: true, wait: 3500 },
  "tour-home-step3": { path: "/home", tour: true, wait: 3000, actions: [async (pg) => { for (let i = 0; i < 2; i++) { await pg.getByRole("button", { name: "Next" }).click(); await pg.waitForTimeout(700); } }] },
  "tour-field": { path: "/fields/f1", tour: true, wait: 3500 },
  "tour-field-map": { path: "/fields/f1", tour: true, wait: 3000, actions: [async (pg) => { await pg.getByRole("button", { name: "Next" }).click(); await pg.waitForTimeout(900); }] },
  "tour-notifications": { path: "/notifications", tour: true, wait: 3500 },
  "consent-update": { path: "/home", termsVersion: "2026-11-01", wait: 2500 },
  "addfield-drawn": { path: "/fields/new", wait: 1500, actions: [async (pg) => {
    // Zoom in like a farmer would, so the field has a realistic size.
    const b = await pg.locator(".leaflet-container").first().boundingBox();
    await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    for (let i = 0; i < 12; i++) { await pg.mouse.wheel(0, -400); await pg.waitForTimeout(180); }
    await pg.waitForTimeout(600);
    await pg.getByRole("button", { name: "Draw boundary" }).click();
    for (const [dx, dy] of [[-70, -50], [80, -70], [70, 60], [-60, 50]]) { await pg.mouse.click(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy); await pg.waitForTimeout(120); }
    await pg.getByRole("button", { name: "Finish" }).click();
    await pg.waitForTimeout(600);
  }] },
  alerts: { path: "/alerts", full: true },
  "alerts-many": { path: "/alerts", scenario: "many", full: true },
  "alerts-empty": { path: "/alerts", scenario: "empty" },
  "alerts-something-else": { path: "/alerts", actions: [clickRole("button", /something else/i)] },
  "alerts-weeds-why": { path: "/alerts", actions: [async (pg) => { await pg.getByRole("article", { name: /possible weeds/i }).first().getByRole("button", { name: /why we think this/i }).click(); }] },
  "alerts-todo": { path: "/alerts", actions: [async (pg) => { await pg.getByRole("button", { name: /what to do now/i }).first().click(); }] },
  "alerts-luganda": { path: "/alerts", actions: [async (pg) => { await pg.evaluate(() => localStorage.setItem("growell:lang", "lg")); await pg.reload({ waitUntil: "networkidle" }); await pg.waitForTimeout(1500); }] },
  "alerts-weeds-note": { path: "/alerts", actions: [clickRole("button", /add a note/i)] },
  "alerts-why": { path: "/alerts", wait: 1500, actions: [clickRole("button", /why we think this/i)] },
  "alerts-answer-picked": { path: "/alerts", actions: [clickRole("button", /something else/i), async (pg) => { await pg.getByRole("radio", { name: /pests or disease/i }).first().check(); }] },
  "notif-history": { path: "/notifications", full: true },
  "notif-history-menu": { path: "/notifications", actions: [clickRole("button", /^more for/i)] },
  "notif-history-alerts": { path: "/notifications?show=alerts" },
  "notif-history-empty": { path: "/notifications", scenario: "empty" },
  "notif-archived": { path: "/notifications?archived=1" },
  "notif-search": { path: "/notifications", actions: [async (pg) => { await pg.getByRole("button", { name: "Search notifications" }).click(); await pg.getByRole("searchbox").fill("weekly"); await pg.waitForTimeout(800); }] },
  "notif-filter-open": { path: "/notifications", actions: [async (pg) => { await pg.getByRole("button", { name: /^Filter notifications/ }).click(); }] },
  "bell-many": { path: "/home", scenario: "notifmany", actions: [clickRole("button", /^notifications/i)] },
  settings: { path: "/settings", full: true },
  profile: { path: "/settings/profile" },
  password: { path: "/settings/password" },
  notifications: { path: "/settings/notifications", full: true },
  "notifications-off": { path: "/settings/notifications", grantPush: true },
  appearance: { path: "/settings/appearance" },
  account: { path: "/settings/account", full: true },
  admin: { path: "/admin", admin: true, wait: 2000 },
  "admin-users": { path: "/admin/users", admin: true, wait: 2000 },
  "admin-user": { path: "/admin/users", admin: true, wait: 2000, actions: [async (pg) => { await pg.getByText("Sarah Namukasa").first().click(); await pg.waitForTimeout(1500); }] },
  "admin-fields": { path: "/admin/fields", admin: true, wait: 2000 },
  "admin-field": { path: "/admin/fields/f1", admin: true, wait: 2500 },
  "admin-activity": { path: "/admin/activity", admin: true, wait: 2000 },
  "admin-health": { path: "/admin/health", admin: true, wait: 2000 },
  "admin-users-search": { path: "/admin/users", admin: true, wait: 1500, actions: [async (pg) => { await pg.getByRole("button", { name: "Search by name or email" }).click(); await pg.getByRole("searchbox").fill("zzz"); await pg.waitForTimeout(1200); }] },
  "admin-activity-filter": { path: "/admin/activity", admin: true, wait: 1500, actions: [async (pg) => { await pg.getByRole("button", { name: /^Filter activity/ }).click(); }] },
  "admin-offline": { path: "/admin", admin: true, scenario: "offline", wait: 1500 },
  "fields-empty-search": { path: "/fields", phoneOnly: true, actions: [async (pg) => { await pg.getByRole("button", { name: "Search your fields" }).click(); await pg.getByRole("searchbox").fill("zzz"); }] },
};

// ---- Automatic checks ----------------------------------------------------
async function layoutChecks(pg, phone) {
  return pg.evaluate((phone) => {
    const out = { sidewaysScroll: false, smallTargets: [], tinyText: [] };
    out.sidewaysScroll = document.documentElement.scrollWidth > window.innerWidth + 1;
    const label = (el) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 50);
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0"; };
    if (phone) {
      for (const el of document.querySelectorAll("a[href], button, [role=button], input:not([type=hidden]), select, textarea, [role=tab], [role=switch], [role=checkbox]")) {
        if (!visible(el) || el.closest(".leaflet-control-attribution") || el.closest("[aria-hidden=true]") || el.classList.contains("sr-only")) continue;
        const r = el.getBoundingClientRect();
        // Inline text links inside a sentence are allowed to be smaller.
        const inline = el.tagName === "A" && getComputedStyle(el).display === "inline";
        if (!inline && (r.width < 43.5 || r.height < 43.5)) {
          // A bigger tappable parent (whole card, label) counts as the target.
          const p = el.parentElement?.closest("a[href], button, label, [role=button]");
          const pr = p?.getBoundingClientRect();
          if (pr && pr.width >= 44 && pr.height >= 44) continue;
          out.smallTargets.push(`${label(el)} (${Math.round(r.width)}x${Math.round(r.height)})`);
        }
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const t = walker.currentNode;
      const el = t.parentElement;
      if (!el || seen.has(el) || !t.textContent.trim() || !visible(el)) continue;
      seen.add(el);
      if (el.closest(".leaflet-control-attribution, svg, .recharts-wrapper, .sr-only")) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12) out.tinyText.push(`"${t.textContent.trim().slice(0, 30)}" ${size}px`);
    }
    out.smallTargets = [...new Set(out.smallTargets)];
    out.tinyText = [...new Set(out.tinyText)];
    return out;
  }, phone);
}

const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
async function axeCheck(pg) {
  await pg.addScriptTag({ content: AXE });
  return pg.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }, resultTypes: ["violations"] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target.join(" "), summary: n.failureSummary?.split("\n").slice(0, 3).join(" ") })), count: v.nodes.length }));
  });
}

// ---- Dev server ----------------------------------------------------------
async function startServer() {
  const vite = path.join(ROOT, "node_modules/vite/bin/vite.js");
  const child = spawn(process.execPath, [vite, "--port", "5174", "--strictPort"], {
    cwd: ROOT,
    env: { ...process.env, VITE_SUPABASE_URL: `https://${MOCK_HOST}`, VITE_SUPABASE_ANON_KEY: "mockkey" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The dev server did not start in 60 seconds.")), 60000);
    child.stdout.on("data", (d) => { if (String(d).includes("5174")) { clearTimeout(t); resolve(); } });
    child.on("exit", (c) => reject(new Error(`The dev server stopped (code ${c}).`)));
  });
  return child;
}

// ---- Run -----------------------------------------------------------------
async function main() {
  let server = null;
  if (!BASE) { server = await startServer(); BASE = "http://localhost:5174"; }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const report = [];
  const names = Object.keys(SCREENS).filter((n) => !ONLY || ONLY.includes(n));
  try {
    // Warm up the dev server so the first screenshot is not a blank page.
    { const p = await browser.newPage(); await p.goto(BASE, { waitUntil: "networkidle" }).catch(() => {}); await p.close(); }
    for (const name of names) {
      const s = SCREENS[name];
      for (const width of WIDTHS) {
        const phone = width < 768;
        if ((s.phoneOnly && !phone) || (s.desktopOnly && width < 1024)) continue;
        for (const theme of THEMES) {
          const ctx = await browser.newContext({
            viewport: { width, height: phone ? 844 : width >= 1280 ? 860 : 1024 },
            deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone,
            colorScheme: theme, reducedMotion: "reduce", permissions: s.grantPush ? ["notifications"] : [], locale: "en-UG", timezoneId: "Africa/Kampala",
          });
          await ctx.route("**/*", makeHandler(s));
          const signed = s.signed ?? true;
          await ctx.addInitScript(({ theme, signed, session, push, tourKey, tour, lang }) => {
            try {
              localStorage.setItem("growell_theme", theme);
              // Screens show the page itself; the tutorial has screens of its own.
              if (!tour) localStorage.setItem(tourKey, JSON.stringify(["tour:home", "tour:field", "tour:notifications"]));
              if (push) localStorage.removeItem("growell_push_prompt_dismissed");
              else localStorage.setItem("growell_push_prompt_dismissed", "1");
              if (signed) sessionStorage.setItem("sb-mock-auth-token", JSON.stringify(session));
              if (lang) localStorage.setItem("growell:lang", lang);
            } catch (e) {}
          }, { theme, signed, session: SESSION, push: Boolean(s.pushPrompt), tourKey: `growell:tips:${SESSION.user.id}`, tour: Boolean(s.tour), lang: s.lang });
          const pg = await ctx.newPage();
          const errors = [];
          pg.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
          // Console errors too (React warnings, failed requests), but not the
          // ones a scenario causes on purpose or the fake host's live updates.
          const consoleErrors = [];
          pg.on("console", (m) => {
            if (m.type() !== "error") return;
            const t = m.text();
            if (/websocket|realtime|ERR_|Failed to load resource|net::/i.test(t)) return;
            consoleErrors.push(t.slice(0, 200));
          });
          const file = `${name}-${width}-${theme}.png`;
          const entry = { screen: name, width, theme, file, errors, consoleErrors };
          try {
            await pg.goto(BASE + s.path, { waitUntil: s.scenario === "slow" ? "domcontentloaded" : "networkidle", timeout: 30000 });
            await pg.waitForTimeout(s.wait ?? 1200);
            if (s.scenario === "offline") { await ctx.setOffline(true); await pg.waitForTimeout(800); }
            for (const act of s.actions ?? []) { await act(pg); await pg.waitForTimeout(700); }
            await pg.screenshot({ path: path.join(OUT, file), fullPage: Boolean(s.full) });
            if (CHECKS) {
              entry.layout = await layoutChecks(pg, phone);
              entry.axe = await axeCheck(pg);
            }
          } catch (e) {
            entry.failed = String(e).split("\n")[0].slice(0, 200);
          }
          report.push(entry);
          const flags = [entry.failed && "FAILED", errors.length && "page errors", entry.layout?.sidewaysScroll && "sideways scroll",
            entry.axe?.length && `${entry.axe.length} axe`].filter(Boolean).join(", ");
          console.log(`${file}${flags ? "  " + flags : ""}`);
          await ctx.close();
        }
      }
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(report, null, 2));
    if (server) server.kill();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
