// Lighthouse speed and quality scores for Landing, Home and a field page,
// on a phone profile, using the production build and the same fake data as
// shoot.mjs. Signed-in pages work because the fake session and fake
// Supabase answers are added to the browser Lighthouse drives.
//
//   npm i -D lighthouse        (once; it is large, so it is not installed by default)
//   npm run build:mock         (builds into dist-mock with the fake Supabase address)
//   node tools/screens/lighthouse.mjs --out docs/audit/before
//
// Scores move a little between runs. Each page is run 3 times and the
// middle score is kept.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { makeHandler, SESSION } from "./mock-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const args = process.argv.slice(2);
const OUT = path.resolve(ROOT, args.includes("--out") ? args[args.indexOf("--out") + 1] : "docs/audit/before");
const PORT = 9333;
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const PAGES = [
  ["landing", "/", false],
  ["home", "/home", true],
  ["field", "/fields/f1", true],
];

async function loadLighthouse() {
  try {
    return (await import(process.env.LIGHTHOUSE_PATH ? pathToFileURL(process.env.LIGHTHOUSE_PATH).href : "lighthouse")).default;
  } catch {
    console.error("Lighthouse is not installed. Run: npm i -D lighthouse");
    process.exit(1);
  }
}

async function preview() {
  const vite = path.join(ROOT, "node_modules/vite/bin/vite.js");
  const child = spawn(process.execPath, [vite, "preview", "--outDir", "dist-mock", "--port", "4174", "--strictPort"], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("Preview server did not start.")), 30000);
    child.stdout.on("data", (d) => { if (String(d).includes("4174")) { clearTimeout(t); res(); } });
  });
  return child;
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, "dist-mock/index.html"))) {
    console.error("No dist-mock build found. Run: npm run build:mock");
    process.exit(1);
  }
  const lighthouse = await loadLighthouse();
  const server = await preview();
  const results = {};
  try {
    for (const [name, url, signed] of PAGES.filter(([n]) => !ONLY || ONLY.includes(n))) {
      const runs = [];
      for (let i = 0; i < 3; i++) {
        const dir = fs.mkdtempSync(path.join(ROOT, "node_modules/.lh-"));
        const ctx = await chromium.launchPersistentContext(dir, {
          executablePath: process.env.CHROME_PATH || undefined,
          args: [`--remote-debugging-port=${PORT}`],
        });
        await ctx.route("**/*", makeHandler({ admin: false }));
        await ctx.addInitScript(({ session, signed }) => {
          try {
            localStorage.setItem("growell_push_prompt_dismissed", "1");
            if (signed) sessionStorage.setItem("sb-mock-auth-token", JSON.stringify(session));
          } catch (e) {}
        }, { session: SESSION, signed });
        const r = await lighthouse(`http://localhost:4174${url}`, {
          port: PORT, output: "json", logLevel: "error",
          onlyCategories: ["performance", "accessibility", "best-practices"],
          // Keep the browser's storage, so the fake session survives.
          disableStorageReset: true,
        });
        const c = r.lhr.categories;
        if (process.env.LH_FULL) fs.writeFileSync(path.join(process.env.LH_FULL, `${name}-${i}.json`), JSON.stringify(r.lhr));
        runs.push({
          performance: Math.round(c.performance.score * 100),
          accessibility: Math.round(c.accessibility.score * 100),
          bestPractices: Math.round(c["best-practices"].score * 100),
          lcp: r.lhr.audits["largest-contentful-paint"].displayValue,
          cls: r.lhr.audits["cumulative-layout-shift"].displayValue,
          tbt: r.lhr.audits["total-blocking-time"].displayValue,
          failing: Object.values(r.lhr.audits)
            .filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== "informative" && a.scoreDisplayMode !== "manual" && a.scoreDisplayMode !== "notApplicable")
            .map((a) => a.id),
        });
        await ctx.close();
        fs.rmSync(dir, { recursive: true, force: true });
      }
      runs.sort((a, b) => a.performance - b.performance);
      results[name] = runs[1];
      console.log(name, JSON.stringify(runs[1]));
    }
  } finally {
    server.kill();
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "lighthouse.json"), JSON.stringify(results, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
