// Makes the phone picture on the welcome page (public/phone.png) from the
// real app, so it always matches what farmers see:
//   node tools/screens/devices.mjs
//
// 1. Opens Home on a 390 px wide phone, against the fake Supabase (the same
//    sample farm as the screenshots), with the tutorial already seen.
// 2. Puts that screenshot in a drawn phone: a status bar with the time, the
//    camera island, the app, then a strip at the bottom for the home bar, so
//    the floating tab bar sits clear of the rounded corners as on a real phone.
// 3. Saves a 1000 x 2000 PNG with a see-through background.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { makeHandler, SESSION, MOCK_HOST } from "./mock-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const OUT = path.join(ROOT, "public/phone.png");

// The app area inside the phone, in phone pixels: everything under the
// status bar, down to the bottom edge, as on a real phone. The home bar is
// drawn over it, and the app is told the phone keeps 24 px at the bottom
// for it (--safe-bottom), so the tab bar floats above it.
const STATUS = 44;
const APP = { width: 390, height: Math.round(958 * (390 / 458)) - STATUS };
const SAFE_BOTTOM = 24;

async function startServer() {
  const vite = path.join(ROOT, "node_modules/vite/bin/vite.js");
  const child = spawn(process.execPath, [vite, "--port", "5176", "--strictPort"], {
    cwd: ROOT,
    env: { ...process.env, VITE_SUPABASE_URL: `https://${MOCK_HOST}`, VITE_SUPABASE_ANON_KEY: "mockkey" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The dev server did not start in 60 seconds.")), 60000);
    child.stdout.on("data", (d) => {
      if (String(d).includes("5176")) {
        clearTimeout(t);
        resolve();
      }
    });
    child.on("exit", (c) => reject(new Error(`The dev server stopped (code ${c}).`)));
  });
  return child;
}

async function appShot(browser) {
  const ctx = await browser.newContext({
    viewport: APP,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    colorScheme: "light",
    reducedMotion: "reduce",
    locale: "en-UG",
    timezoneId: "Africa/Kampala",
  });
  await ctx.route("**/*", makeHandler({}));
  await ctx.addInitScript(({ session, tourKey }) => {
    localStorage.setItem("growell_theme", "light");
    localStorage.setItem(tourKey, JSON.stringify(["tour:home", "tour:field", "tour:notifications"]));
    localStorage.setItem("growell_push_prompt_dismissed", "1");
    sessionStorage.setItem("sb-mock-auth-token", JSON.stringify(session));
  }, { session: SESSION, tourKey: `growell:tips:${SESSION.user.id}` });
  const pg = await ctx.newPage();
  await pg.goto("http://localhost:5176/home", { waitUntil: "networkidle" });
  await pg.addStyleTag({ content: `:root{--safe-bottom:${SAFE_BOTTOM}px !important}` });
  await pg.waitForTimeout(2500);
  const png = await pg.screenshot({ type: "png" });
  await ctx.close();
  return png.toString("base64");
}

function frameHtml(shot) {
  const time = "9:41";
  return `<!doctype html><html><head><style>
  html,body{margin:0;background:transparent}
  .stage{width:500px;height:1000px;position:relative}
  .phone{position:absolute;left:10px;top:10px;width:480px;height:980px;border-radius:72px;background:#101814;
    box-shadow:inset 0 0 0 2px #2a332e}
  .btn{position:absolute;background:#101814;border-radius:3px}
  .screen{position:absolute;left:11px;top:11px;width:458px;height:958px;border-radius:61px;overflow:hidden;background:#F3F3EF;
    display:flex;flex-direction:column}
  .status{height:${STATUS * (458 / APP.width)}px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 38px 0 46px;
    font:600 19px/1 -apple-system,"Inter",system-ui,sans-serif;color:#111;position:relative}
  .island{position:absolute;left:50%;top:13px;transform:translateX(-50%);width:120px;height:34px;border-radius:17px;background:#000}
  .bars{display:flex;align-items:flex-end;gap:3px;height:14px}
  .bars i{display:block;width:4px;background:#111;border-radius:1px}
  .batt{width:28px;height:13px;border:2px solid #111;border-radius:4px;position:relative;margin-left:8px}
  .batt:after{content:"";position:absolute;inset:2px;right:5px;background:#111;border-radius:1px}
  .app{flex:1;width:458px;background:url(data:image/png;base64,${shot}) top left/100% 100% no-repeat}
  .home{position:absolute;left:0;right:0;bottom:9px;display:flex;justify-content:center}
  .home i{display:block;width:150px;height:6px;border-radius:3px;background:#111}
  </style></head><body><div class="stage">
  <div class="btn" style="left:5px;top:190px;width:7px;height:44px"></div>
  <div class="btn" style="left:5px;top:265px;width:7px;height:80px"></div>
  <div class="btn" style="left:5px;top:360px;width:7px;height:80px"></div>
  <div class="btn" style="right:5px;top:300px;width:7px;height:120px"></div>
  <div class="phone"><div class="screen">
    <div class="status"><span>${time}</span><span class="island"></span>
      <span style="display:flex;align-items:center"><span class="bars"><i style="height:5px"></i><i style="height:8px"></i><i style="height:11px"></i><i style="height:14px"></i></span><span class="batt"></span></span></div>
    <div class="app"></div>
    <div class="home"><i></i></div>
  </div></div>
  </div></body></html>`;
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    { const p = await browser.newPage(); await p.goto("http://localhost:5176", { waitUntil: "networkidle" }).catch(() => {}); await p.close(); }
    const shot = await appShot(browser);
    const pg = await browser.newPage({ viewport: { width: 500, height: 1000 }, deviceScaleFactor: 2 });
    await pg.setContent(frameHtml(shot), { waitUntil: "load" });
    await pg.screenshot({ path: OUT, omitBackground: true, clip: { x: 0, y: 0, width: 500, height: 1000 } });
    console.log(`saved ${path.relative(ROOT, OUT)} (1000 x 2000)`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
