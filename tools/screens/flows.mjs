// User journeys for Growell, run in a real browser against the fake
// Supabase (mock-server.mjs, which remembers writes). Each flow clicks
// through something a farmer does and checks the result, at phone and
// computer sizes. Any JavaScript error on the page fails the flow too.
//
//   node tools/screens/flows.mjs              all flows
//   node tools/screens/flows.mjs --only delete   flows whose name contains "delete"
//
// Animations are left ON (unlike the screenshots), because some bugs only
// show with real timing.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { makeHandler, SESSION, MOCK_HOST } from "./mock-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const args = process.argv.slice(2);
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
let BASE = args.includes("--url") ? args[args.indexOf("--url") + 1] : "";

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { width: 1280, height: 860, isMobile: false, hasTouch: false, deviceScaleFactor: 1 };

class Fail extends Error {}
const expect = (ok, msg) => { if (!ok) throw new Fail(msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits up to `ms` for fn() to be true. */
async function eventually(fn, msg, ms = 4000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch (e) { last = e; }
    await sleep(100);
  }
  throw new Fail(msg + (last ? ` (${String(last).split("\n")[0]})` : ""));
}

/** How many VISIBLE elements show exactly this text. */
const visibleText = (pg, text) => pg.evaluate((t) => [...document.querySelectorAll("body *")].filter((el) =>
  [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === t) && el.checkVisibility?.()).length, text);
/** Where a text appears (for failure messages). */
const whereText = (pg, text) => pg.evaluate((t) => [...document.querySelectorAll("body *")].filter((el) =>
  [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes(t))).slice(0, 4).map((el) =>
  `${el.tagName.toLowerCase()}${el.checkVisibility?.() ? "" : " (hidden)"} in ${el.closest("[role=dialog],nav,aside,main,header")?.tagName.toLowerCase() ?? "?"}`), text);
const dialog = (pg, name) => pg.getByRole("alertdialog", { name }).or(pg.getByRole("dialog", { name }));

// ---- Flows ------------------------------------------------------------------
export const FLOWS = [];
const flow = (name, device, start, run, opts = {}) => FLOWS.push({ name, device, start, run, ...opts });

// Fields list (phone): the search icon grows into a box, the filter icon opens a menu.
flow("fields search and filter menu (phone)", "phone", "/fields", async (pg) => {
  await pg.getByRole("button", { name: "Search your fields" }).click();
  const box = pg.getByRole("searchbox");
  await eventually(async () => await box.evaluate((el) => el === document.activeElement), "search box did not get focus");
  await box.fill("zzz");
  await eventually(async () => (await visibleText(pg, "No fields match")) > 0, "no empty state for a search with no match");
  await pg.keyboard.press("Escape");
  await eventually(async () => (await box.count()) === 0, "Escape did not close the search");
  await eventually(async () => (await visibleText(pg, "No fields match")) === 0, "closing the search did not clear it");
  const searchBtn = pg.getByRole("button", { name: "Search your fields" });
  await eventually(async () => await searchBtn.evaluate((el) => el === document.activeElement), "focus did not return to the search icon");

  const filterBtn = pg.getByRole("button", { name: /^Filter fields/ });
  await filterBtn.click();
  const menu = pg.getByRole("menu", { name: "Filter fields" });
  await eventually(async () => await menu.isVisible(), "filter menu did not open");
  await pg.keyboard.press("Escape");
  await eventually(async () => (await menu.count()) === 0, "Escape did not close the filter menu");
  await eventually(async () => await filterBtn.evaluate((el) => el === document.activeElement), "focus did not return to the filter icon");

  await filterBtn.click();
  await pg.mouse.click(20, 600);
  await eventually(async () => (await menu.count()) === 0, "tapping outside did not close the filter menu");
  expect(new URL(pg.url()).pathname === "/fields", "tapping outside the menu also opened a field");

  await filterBtn.click();
  await pg.getByRole("menuitemradio", { name: "Healthy" }).click();
  await eventually(async () => (await menu.count()) === 0, "picking a filter did not close the menu");
  expect((await filterBtn.getAttribute("aria-label")) === "Filter fields, showing Healthy", "filter icon does not say which filter is on");
});

// Delete a field
for (const [device, open] of [
  ["phone", async (pg) => {
    await pg.getByRole("button", { name: "More actions" }).click();
    await dialog(pg, "North plot").getByRole("button", { name: "Delete field" }).click();
  }],
  ["desktop", async (pg) => {
    await pg.getByRole("button", { name: "Delete North plot" }).click();
  }],
]) {
  flow(`delete field (${device})`, device, "/fields/f1", async (pg, data) => {
    await open(pg);
    const d = dialog(pg, "Delete North plot?");
    await eventually(() => d.isVisible(), "the confirm dialog did not open");
    await sleep(1500);
    expect(await d.isVisible(), "the confirm dialog closed by itself before anything was pressed");
    await d.getByRole("button", { name: "Delete field" }).click();
    await eventually(() => data.fields.find((f) => f.id === "f1")?.deleted_at, "the field was not deleted (delete_field was never called)");
    await eventually(async () => !(await d.isVisible()), "the dialog stayed open after deleting");
    // Phones go back to the field list; computers open another field (by design).
    if (device === "phone") {
      await eventually(() => new URL(pg.url()).pathname === "/fields", `did not go back to the field list (at ${pg.url()})`);
      await sleep(1200);
      expect(new URL(pg.url()).pathname === "/fields", `jumped away from the field list afterwards (to ${pg.url()})`);
    } else {
      await eventually(() => /^\/fields\/f[234]$/.test(new URL(pg.url()).pathname), `did not open another field (at ${pg.url()})`);
    }
    await eventually(async () => (await visibleText(pg, "North plot")) === 0,
      `North plot still shows after deleting: ${JSON.stringify(await whereText(pg, "North plot"))}`);
  });

  flow(`keep field (${device})`, device, "/fields/f1", async (pg, data) => {
    await open(pg);
    const d = dialog(pg, "Delete North plot?");
    await eventually(() => d.isVisible(), "the confirm dialog did not open");
    await d.getByRole("button", { name: "Keep field" }).click();
    await eventually(async () => !(await d.isVisible()), "the dialog did not close on Keep field");
    await sleep(800);
    expect(!data.fields.find((f) => f.id === "f1")?.deleted_at, "the field was deleted after pressing Keep field");
    expect(new URL(pg.url()).pathname === "/fields/f1", `left the field page (at ${pg.url()})`);
  });

  flow(`delete field fails (${device})`, device, "/fields/f1", async (pg) => {
    await open(pg);
    const d = dialog(pg, "Delete North plot?");
    await eventually(() => d.isVisible(), "the confirm dialog did not open");
    await d.getByRole("button", { name: "Delete field" }).click();
    await eventually(() => d.getByRole("alert").isVisible(), "no error message when deleting failed");
    expect(await d.isVisible(), "the dialog closed although deleting failed");
  }, { failRpc: ["delete_field"], expectErrors: /P0001|Something went wrong/ });
}

// Switch field from the phone's field sheet
flow("switch field (phone)", "phone", "/fields/f1", async (pg) => {
  await pg.getByRole("button", { name: /North plot/ }).first().click();
  const d = dialog(pg, "Your fields");
  await eventually(() => d.isVisible(), "the field list sheet did not open");
  await d.getByRole("button", { name: /River field/ }).click();
  await eventually(() => new URL(pg.url()).pathname === "/fields/f2", `did not open River field (at ${pg.url()})`);
  await sleep(1200);
  expect(new URL(pg.url()).pathname === "/fields/f2", `jumped away from River field afterwards (at ${pg.url()})`);
  expect(!(await d.isVisible()), "the sheet stayed open");
});

// The phone's back button closes a sheet and stays on the page
flow("back button closes sheet (phone)", "phone", "/fields/f1", async (pg) => {
  await pg.getByRole("button", { name: "More actions" }).click();
  const d = dialog(pg, "North plot");
  await eventually(() => d.isVisible(), "the sheet did not open");
  await sleep(400);
  await pg.goBack();
  await eventually(async () => !(await d.isVisible()), "back did not close the sheet");
  await sleep(600);
  expect(new URL(pg.url()).pathname === "/fields/f1", `back left the page (at ${pg.url()})`);
});

const calls = (data, name) => (data.__calls ?? []).filter((c) => c.rpc === name || c.table === name);

// Answer an alert
flow("answer alert: right (desktop)", "desktop", "/alerts", async (pg, data) => {
  await pg.getByRole("button", { name: "Yes, that's what happened" }).first().click();
  await eventually(() => calls(data, "submit_alert_feedback").length === 1, "the answer was not sent");
  expect(calls(data, "submit_alert_feedback")[0].body.p_accurate === true, "sent as 'not right'");
  await eventually(() => pg.getByText(/Answer saved/).first().isVisible(), "no 'Answer saved' message");
});

flow("answer alert: something else (phone)", "phone", "/alerts", async (pg, data) => {
  await pg.getByRole("button", { name: "Something else" }).first().click();
  const d = dialog(pg, "What actually happened?");
  await eventually(() => d.isVisible(), "the answer sheet did not open");
  await sleep(500);
  expect(await d.isVisible(), "the answer sheet closed by itself");
  const radios = d.getByRole("radio");
  await radios.nth(2).check();
  await d.getByRole("button", { name: "Send answer" }).click();
  await eventually(() => calls(data, "submit_alert_feedback").length === 1, "the answer was not sent");
  const sent = calls(data, "submit_alert_feedback")[0].body;
  expect(sent.p_accurate === true || sent.p_cause_key, `no cause sent: ${JSON.stringify(sent)}`);
  await eventually(async () => !(await d.isVisible()), "the sheet stayed open after sending");
  await sleep(800);
  expect(new URL(pg.url()).pathname === "/notifications", `left the Notifications page (at ${pg.url()})`);
});

// Weed note
flow("answer weed note (phone)", "phone", "/alerts", async (pg, data) => {
  const card = pg.getByRole("article", { name: /possible weeds/i }).first();
  await card.scrollIntoViewIfNeeded();
  await card.getByRole("button", { name: "Yes, weeds" }).click();
  await eventually(() => calls(data, "answer_weed_advisory").length === 1, "the weed answer was not sent");
  expect(calls(data, "answer_weed_advisory")[0].body.p_answer === "yes", "wrong answer sent");
  await eventually(() => pg.getByText("You found weeds").first().isVisible(), "the card does not show the answer");
});

// Notifications
flow("mark all notifications read (desktop)", "desktop", "/notifications", async (pg, data) => {
  await pg.getByRole("button", { name: "Mark all as read" }).click();
  await eventually(() => calls(data, "mark_all_notifications_read").length === 1, "mark all was not sent");
  await eventually(async () => (await pg.getByText(/unread/).count()) === 0, "still shows unread notifications");
});

flow("archive and undo a notification (desktop)", "desktop", "/notifications", async (pg, data) => {
  const first = data.notifications[0];
  await pg.getByRole("button", { name: `More for ${first.title}` }).click();
  await pg.getByRole("menuitem", { name: "Archive" }).click();
  await eventually(async () => (await pg.getByRole("button", { name: `More for ${first.title}` }).count()) === 0, "the notification is still in the list");
  await eventually(() => first.archived_at, "archive was not saved");
  await pg.getByRole("button", { name: "Undo" }).click();
  await eventually(() => !first.archived_at, "undo was not saved");
  await eventually(async () => (await pg.getByRole("button", { name: `More for ${first.title}` }).count()) === 1, "the notification did not come back");
});

// Alerts and notifications are one page: alerts to answer sit on top, old /alerts links land here.
flow("alerts and notifications are one page (phone)", "phone", "/notifications", async (pg, data) => {
  const open = data.anomalies.filter((a) => a.status === "open");
  await eventually(() => pg.getByRole("heading", { name: new RegExp(`^To answer \\(${open.length}\\)`) }).isVisible(), "no To answer section on Notifications");
  await eventually(async () => (await pg.getByRole("button", { name: /^More for / }).count()) > 0, "the notification list is missing under the alerts");
  expect((await pg.getByRole("link", { name: /^Alerts/ }).count()) === 0, "there is still a separate Alerts tab");
  await pg.goto(new URL("/alerts?field=f1", pg.url()).toString());
  await eventually(() => new URL(pg.url()).pathname === "/notifications" && new URL(pg.url()).searchParams.get("show") === "alerts", `/alerts did not land on Notifications (at ${pg.url()})`);
  await eventually(() => pg.getByRole("button", { name: /^Filter notifications, showing Alerts/ }).isVisible(), "the filter does not say Alerts");
});

// The bell shows only today's notifications, with a badge of how many.
flow("bell shows today only (phone)", "phone", "/home", async (pg, data) => {
  const today = await pg.evaluate((rows) => {
    const d = new Date();
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return rows.filter((r) => new Date(r.created_at).getTime() >= midnight).map((r) => r.title);
  }, data.notifications);
  const bell = pg.getByRole("button", { name: /^Notifications/ }).first();
  const label = await bell.getAttribute("aria-label");
  expect(today.length === 0 ? label === "Notifications" : label.startsWith(`Notifications, ${today.length} today`), `bell says "${label}", expected ${today.length} today`);
  await bell.click();
  const panel = pg.getByRole("dialog", { name: "Today" });
  await eventually(() => panel.isVisible(), "the bell panel did not open");
  const shown = await panel.locator("li").count();
  expect(shown === today.length, `the panel lists ${shown}, expected ${today.length} from today`);
  const older = data.notifications.find((r) => !today.includes(r.title));
  expect((await panel.getByText(older.title, { exact: true }).count()) === 0, "an older notification is in today's panel");
});

flow("bell badge caps at 9+ (phone)", "phone", "/home", async (pg) => {
  const bell = pg.getByRole("button", { name: /^Notifications/ }).first();
  await eventually(async () => (await bell.innerText()).includes("9+"), "the badge does not say 9+");
}, { scenario: "notifmany" });

flow("search and filter notifications (phone)", "phone", "/notifications", async (pg, data) => {
  await pg.getByRole("button", { name: "Search notifications" }).click();
  await pg.getByRole("searchbox").fill("weekly");
  const weekly = data.notifications.filter((n) => /weekly/i.test(n.title + n.body));
  await eventually(async () => (await pg.getByRole("button", { name: /^More for / }).count()) === weekly.length, `search did not narrow to the ${weekly.length} weekly ones`);
  await pg.keyboard.press("Escape");
  await eventually(async () => (await pg.getByRole("button", { name: /^More for / }).count()) > weekly.length, "closing the search did not bring everything back");

  await pg.getByRole("button", { name: /^Filter notifications/ }).click();
  await pg.getByRole("menuitemradio", { name: "Alerts" }).click();
  await eventually(() => new URL(pg.url()).searchParams.get("show") === "alerts", "the filter is not in the address");
  // Alerts shows the alert cards themselves (open and answered), not the notification list.
  await eventually(() => pg.getByRole("heading", { name: /^Waiting for your answer/ }).isVisible(), "the Alerts filter did not show the alerts");
  expect((await pg.getByRole("button", { name: /^More for / }).count()) === 0, "the notification list is still showing under Alerts");
  expect((await pg.getByRole("button", { name: "Filter notifications, showing Alerts" }).count()) === 1, "the filter icon does not say what is on");
});

flow("open a notification from the bell (desktop)", "desktop", "/home", async (pg, data) => {
  await pg.getByRole("button", { name: /^Notifications/ }).first().click();
  const first = data.notifications[0];
  await pg.getByRole("button", { name: new RegExp(first.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click();
  // Alert links land on the Notifications page showing that alert.
  const want = new URL(first.link, pg.url()).searchParams.get("alert");
  await eventually(() => new URL(pg.url()).pathname === "/notifications" && new URL(pg.url()).searchParams.get("alert") === want, `did not open ${first.link} (at ${pg.url()})`);
  await eventually(() => first.read_at, "the notification was not marked read");
});

// Settings
flow("turn off weekly report push (desktop)", "desktop", "/settings?section=notifications", async (pg, data) => {
  const sw = pg.getByRole("switch", { name: "Weekly field report: push notifications" });
  await eventually(() => sw.isVisible(), "the settings grid did not show");
  expect(await sw.isChecked(), "weekly push should start on");
  await sw.click();
  await eventually(() => data.notification_preferences?.[0]?.channels?.weekly_report?.push === false, "the setting was not saved");
  await pg.reload({ waitUntil: "networkidle" });
  await eventually(async () => !(await pg.getByRole("switch", { name: "Weekly field report: push notifications" }).isChecked()), "the setting did not stay off after reloading");
});

flow("change quiet hours (desktop)", "desktop", "/settings?section=notifications", async (pg, data) => {
  await pg.getByLabel("From").selectOption("22:00");
  await eventually(() => String(data.notification_preferences?.[0]?.quiet_start).startsWith("22:00"), "quiet hours were not saved");
});

flow("save profile name (desktop)", "desktop", "/settings", async (pg, data) => {
  const name = pg.getByRole("textbox").first();
  await name.fill("Josh Made");
  await pg.getByRole("button", { name: "Save changes" }).first().click();
  await eventually(() => pg.getByRole("status").filter({ hasText: "Saved" }).first().isVisible(), "no 'Saved' message");
});

flow("sign out (phone)", "phone", "/settings/account", async (pg) => {
  await pg.getByRole("button", { name: "Sign out" }).first().click();
  const d = dialog(pg, "Sign out of Growell?");
  await eventually(() => d.isVisible(), "the sign out dialog did not open");
  await d.getByRole("button", { name: "Sign out" }).click();
  await eventually(() => !/\/settings/.test(new URL(pg.url()).pathname), `still in settings after signing out (at ${pg.url()})`);
});

// Moving around
flow("open a field from home (phone)", "phone", "/home", async (pg) => {
  // The field card itself (alerts on Home also mention North plot).
  await pg.getByText("Maize, 0.42 ha").first().click();
  await eventually(() => new URL(pg.url()).pathname === "/fields/f1", `did not open North plot (at ${pg.url()})`);
});

flow("switch field from the sidebar (desktop)", "desktop", "/fields/f1", async (pg) => {
  await pg.getByRole("navigation").getByRole("button", { name: /River field/ }).or(pg.getByRole("navigation").getByRole("link", { name: /River field/ })).first().click();
  await eventually(() => new URL(pg.url()).pathname === "/fields/f2", `did not open River field (at ${pg.url()})`);
});

flow("log in (desktop)", "desktop", "/login", async (pg) => {
  await pg.getByLabel("Email").fill("sarah@example.com");
  await pg.getByLabel("Password", { exact: true }).fill("a-good-password");
  await pg.getByRole("button", { name: "Log in" }).click();
  await eventually(() => !/\/login/.test(new URL(pg.url()).pathname), `still on the login page (at ${pg.url()})`, 8000);
}, { signedOut: true });

flow("add field page opens and refuses an empty field (desktop)", "desktop", "/fields/new", async (pg) => {
  await eventually(() => pg.getByRole("heading").first().isVisible(), "the add field page did not show");
  const save = pg.getByRole("button", { name: /Save field|Add field|Save/ }).last();
  if (await save.isEnabled()) {
    await save.click();
    await sleep(600);
    expect(new URL(pg.url()).pathname === "/fields/new", "an empty field was saved");
  }
});

for (const device of ["desktop", "phone"]) {
  flow(`draw a field and save it (${device})`, device, "/fields/new", async (pg) => {
    const box = await pg.locator(".leaflet-container").first().boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    // Zoom in on the field first, as a farmer would.
    await pg.mouse.move(cx, cy);
    for (let i = 0; i < 12; i++) { await pg.mouse.wheel(0, -400); await sleep(180); }
    await sleep(600);
    await pg.getByRole("button", { name: "Draw boundary" }).click();
    for (const [dx, dy] of [[-60, -60], [60, -60], [60, 60], [-60, 60]]) {
      await pg.mouse.click(cx + dx, cy + dy);
      await sleep(150);
    }
    await pg.getByRole("button", { name: "Finish" }).click();
    await eventually(async () => (await pg.getByText(/ha drawn| ha$/).count()) > 0 || (await pg.getByText(/^\d+(\.\d+)? ha$/).count()) > 0, "the drawn area did not show");
    await pg.getByLabel("Field name").fill("Test plot");
    const crop = pg.getByRole("combobox").first();
    await crop.fill("Maize");
    await pg.getByRole("option", { name: /^Maize/ }).first().click();
    await pg.getByRole("button", { name: "Save field" }).click();
    await eventually(() => { const p = new URL(pg.url()).pathname; return p.startsWith("/fields/") && p !== "/fields/new"; }, `did not open the new field (at ${pg.url()})`, 8000);
  });
}

flow("a huge shape is refused (desktop)", "desktop", "/fields/new", async (pg) => {
  // Drawn while zoomed out to the whole country: far too big to be a field.
  await pg.getByRole("button", { name: "Draw boundary" }).click();
  const box = await pg.locator(".leaflet-container").first().boundingBox();
  for (const [dx, dy] of [[-80, -80], [80, -80], [80, 80], [-80, 80]]) { await pg.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy); await sleep(150); }
  await pg.getByRole("button", { name: "Finish" }).click();
  await pg.getByLabel("Field name").fill("Too big");
  const crop = pg.getByRole("combobox").first();
  await crop.fill("Maize");
  await pg.getByRole("option", { name: /^Maize/ }).first().click();
  await pg.getByRole("button", { name: "Save field" }).click();
  await eventually(async () => /Zoom in on your field/.test(await pg.getByRole("alert").first().innerText()), "no message about the shape being too big");
  expect(new URL(pg.url()).pathname === "/fields/new", "a huge shape was saved");
});

for (const device of ["phone", "desktop"]) {
  flow(`tutorial runs once and can be replayed (${device})`, device, "/home", async (pg) => {
    const tour = pg.getByRole("dialog", { name: "How your fields are" }).or(pg.getByRole("dialog", { name: "Your numbers" }));
    await eventually(() => tour.first().isVisible(), "the tutorial did not start on Home");
    const bubble = pg.locator("[role=dialog][aria-modal=true]").last();
    const total = Number((await bubble.innerText()).match(/1 of (\d+)/i)?.[1] ?? 0);
    expect(total >= 3, `the Home tour has only ${total} steps`);
    await pg.keyboard.press("Enter"); // Next has focus
    await eventually(async () => (await bubble.innerText()).toLowerCase().includes(`2 of ${total}`), "Next did not move on");
    await bubble.getByRole("button", { name: "Back" }).click();
    await eventually(async () => (await bubble.innerText()).toLowerCase().includes(`1 of ${total}`), "Back did not go back");
    for (let n = 1; n < total; n++) await bubble.getByRole("button", { name: "Next" }).click();
    await bubble.getByRole("button", { name: "Done" }).click();
    await eventually(async () => (await pg.locator("[role=dialog][aria-modal=true]").count()) === 0, "Done did not close the tutorial");
    await pg.reload();
    await sleep(2500);
    expect((await pg.locator("[role=dialog][aria-modal=true]").count()) === 0, "the tutorial ran again after a reload");
    await pg.goto(new URL("/settings/appearance", pg.url()).toString());
    await pg.getByRole("button", { name: "Replay the tutorial" }).click();
    await eventually(() => pg.getByText("The tour will start again").isVisible(), "no confirmation in Settings");
    await pg.goto(new URL("/home", pg.url()).toString());
    await eventually(() => pg.locator("[role=dialog][aria-modal=true]").first().isVisible(), "the tutorial did not come back");
    await pg.keyboard.press("Escape");
    await eventually(async () => (await pg.locator("[role=dialog][aria-modal=true]").count()) === 0, "Escape did not skip the tutorial");
  });
}

flow("wrong password shows an error (phone)", "phone", "/login", async (pg) => {
  await pg.getByLabel("Email").fill("sarah@example.com");
  await pg.getByLabel("Password", { exact: true }).fill("wrong-password");
  await pg.getByRole("button", { name: "Log in" }).click();
  await eventually(() => pg.getByRole("alert").first().isVisible(), "no error message for a wrong password");
  const text = await pg.getByRole("alert").first().innerText();
  expect(/password|email|wrong|match|incorrect/i.test(text), `the error does not explain the problem: "${text}"`);
  expect(/\/login/.test(new URL(pg.url()).pathname), "left the login page with a wrong password");
}, { signedOut: true, expectErrors: /Invalid login|400/ });

flow("sign up refuses mismatched passwords (phone)", "phone", "/signup", async (pg) => {
  await pg.getByLabel("Email").fill("new@example.com");
  const pw = pg.locator('input[type="password"]');
  await pw.nth(0).fill("Str0ng-password!");
  await pw.nth(1).fill("Different-pass1!");
  await pg.getByRole("button", { name: /continue|next|create|sign up/i }).first().click();
  await eventually(() => pg.getByText(/don't match/i).first().isVisible(), "no message for passwords that don't match");
}, { signedOut: true });

flow("add field back button stays in the app (phone)", "phone", "/fields/new", async (pg) => {
  await pg.getByRole("button", { name: "Back" }).first().click();
  await eventually(() => new URL(pg.url()).pathname === "/home", `went to ${pg.url()} instead of Home`);
});

for (const device of ["phone", "desktop"]) {
  const start = device === "phone" ? "/settings/account" : "/settings?section=account";
  flow(`delete account: wrong password (${device})`, device, start, async (pg, data) => {
    await pg.getByRole("button", { name: "Delete my account" }).first().click();
    const d = dialog(pg, "Delete your account?");
    await eventually(() => d.isVisible(), "the delete account dialog did not open");
    await sleep(600);
    expect(await d.isVisible(), "the delete account dialog closed by itself");
    await d.getByLabel("Enter your password to confirm").fill("wrong-password");
    await d.getByRole("button", { name: "Delete my account" }).click();
    await eventually(() => d.getByText("That password isn't right").isVisible(), "the wrong password message did not show");
    expect(!data.__accountDeleted, "the account was deleted with a wrong password");
    expect(await d.isVisible(), "the dialog closed after a wrong password");
  }, { expectErrors: /401|delete-account/ });

  flow(`delete account (${device})`, device, start, async (pg, data) => {
    await pg.getByRole("button", { name: "Delete my account" }).first().click();
    const d = dialog(pg, "Delete your account?");
    await eventually(() => d.isVisible(), "the delete account dialog did not open");
    await d.getByLabel("Enter your password to confirm").fill("my-real-password");
    await d.getByRole("button", { name: "Delete my account" }).click();
    await eventually(() => data.__accountDeleted, "the account was not deleted");
    await eventually(() => new URL(pg.url()).pathname === "/account-deleted", `did not show the account deleted page (at ${pg.url()})`);
    await sleep(1200);
    expect(new URL(pg.url()).pathname === "/account-deleted", `jumped away from the account deleted page (to ${pg.url()})`);
  });
}

flow("admin lists: search icon, filter menu and view icon (phone)", "phone", "/admin/users", async (pg) => {
  await pg.getByRole("button", { name: "Search by name or email" }).click();
  await pg.getByRole("searchbox").fill("okello");
  await eventually(() => new URL(pg.url()).searchParams.get("q") === "okello", "the user search did not reach the address");
  await pg.getByRole("button", { name: /^Sort users/ }).click();
  await pg.getByRole("menuitemradio", { name: "Most fields" }).click();
  await eventually(() => new URL(pg.url()).searchParams.get("sort") === "fields", "sorting did not apply");

  await pg.goto(new URL("/admin/fields", pg.url()).toString());
  await pg.getByRole("button", { name: /^Filter fields/ }).click();
  await pg.getByRole("menuitemradio", { name: "With open alerts" }).click();
  await eventually(() => new URL(pg.url()).searchParams.get("status") === "alerts", "the status filter did not apply");
  await pg.getByRole("button", { name: "Show on a map" }).click();
  await eventually(() => new URL(pg.url()).searchParams.get("view") === "map", "the map view did not open");

  await pg.goto(new URL("/admin/activity", pg.url()).toString());
  await pg.getByRole("button", { name: /^Filter activity/ }).click();
  await pg.getByRole("menuitemradio", { name: "Last 7 days" }).click();
  await eventually(() => new URL(pg.url()).searchParams.get("range") === "7d", "the time filter did not apply");
  expect((await pg.getByRole("button", { name: "Previous" }).count()) === 0, "the old Previous button is still there");
}, { admin: true });

flow("admin tab bar moves between sections (phone)", "phone", "/admin", async (pg) => {
  const tabs = pg.getByRole("navigation", { name: "Admin" }).last();
  for (const [label, path] of [["Users", "/admin/users"], ["Fields", "/admin/fields"], ["Activity", "/admin/activity"], ["System health", "/admin/health"], ["Overview", "/admin"]]) {
    await tabs.getByRole("link", { name: label, exact: true }).click();
    await eventually(() => new URL(pg.url()).pathname === path, `did not open ${label} (at ${pg.url()})`);
    await eventually(async () => (await tabs.getByRole("link", { name: label, exact: true }).getAttribute("aria-current")) === "page", `${label} is not marked as the current tab`);
  }
  await pg.getByRole("link", { name: "Back to app" }).click();
  await eventually(() => new URL(pg.url()).pathname === "/home", `Back to app went to ${pg.url()}`);
}, { admin: true });

flow("signs out after 20 idle minutes (desktop)", "desktop", "/home", async (pg) => {
  await pg.clock.fastForward("19:30");
  await eventually(() => pg.getByText(/signed out|sign you out|Stay signed in/i).first().isVisible(), "no warning before signing out");
  await pg.clock.fastForward("01:00");
  await eventually(() => /\/login/.test(new URL(pg.url()).pathname), `still signed in after 20 minutes (at ${pg.url()})`);
}, { clock: true });

flow("signs out when coming back after the phone was locked (phone)", "phone", "/home", async (pg) => {
  // Timers do not run while a phone is locked: jump the clock without them.
  await pg.clock.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
  await pg.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
  await eventually(() => /\/login/.test(new URL(pg.url()).pathname), `still signed in after 3 hours away (at ${pg.url()})`);
}, { clock: true });

flow("stays signed in while in use (desktop)", "desktop", "/home", async (pg) => {
  for (let i = 0; i < 3; i++) {
    await pg.clock.fastForward("10:00");
    await pg.mouse.move(200 + i * 10, 300);
    await sleep(300);
  }
  expect(!/\/login/.test(new URL(pg.url()).pathname), "signed out although the farmer was active");
}, { clock: true });

flow("offline: says so, and an answer that can't save is not lost silently (desktop)", "desktop", "/alerts", async (pg, data, ctx) => {
  await ctx.setOffline(true);
  await pg.evaluate(() => window.dispatchEvent(new Event("offline")));
  await eventually(() => pg.getByText(/offline|no connection|no internet/i).first().isVisible(), "nothing tells the farmer they are offline");
  await pg.getByRole("button", { name: "Yes, that's what happened" }).first().click();
  await sleep(2500);
  const saved = (data.__calls ?? []).some((c) => c.rpc === "submit_alert_feedback");
  expect(!saved, "the fake server got the answer while offline (test problem)");
  const told = await pg.getByRole("alert").filter({ hasText: /connection|offline|internet|try again|couldn't/i }).count()
    + await pg.getByText(/connection|offline|internet|try again|couldn't save/i).count();
  expect(told > 0, "the answer failed while offline but nothing said so");
}, { expectErrors: /Failed to fetch|network|offline|ERR_INTERNET/i });

// A farmer who accepted the older policy is asked once about the change
// (Part G: answers help train the cause model), and can carry on after agreeing.
flow("policy update: asked once, says what changed, then gone (phone)", "phone", "/home", async (pg, data) => {
  const gate = pg.getByRole("alertdialog", { name: /updated our privacy policy/i });
  // The box waits for the session and the saved version: allow for a slow machine.
  await eventually(() => gate.isVisible(), "a farmer on the old policy was not asked to agree to the new one", 10000);
  expect(/train/i.test(await gate.innerText()), "the update does not say answers now help train the model");
  const agree = gate.getByRole("button", { name: "Agree and continue" });
  expect(await agree.isDisabled(), "could agree without ticking the box");
  await gate.getByRole("checkbox").check();
  await agree.click();
  await eventually(async () => !(await gate.isVisible()), "the policy box did not close after agreeing");
  const call = (data.__calls ?? []).find((c) => c.rpc === "accept_terms");
  expect(call && /^\d{4}-\d{2}-\d{2}$/.test(call.body.p_version), "agreeing did not record the policy version");
  await pg.reload({ waitUntil: "networkidle" });
  await sleep(800);
  expect(!(await gate.isVisible()), "asked again after agreeing");
}, { termsVersion: "2026-11-01" });
// "What to do now" opens practical steps with sources; only one panel is open at a time.
flow("alert: what to do now, then why (phone)", "phone", "/alerts", async (pg) => {
  const card = pg.getByRole("article").first();
  const todo = card.getByRole("button", { name: "What to do now" });
  await todo.click();
  await eventually(async () => (await card.locator("ol li").count()) >= 2, "no steps showed");
  expect(await todo.getAttribute("aria-expanded") === "true", "the button does not say it is open");
  expect((await card.getByText("Where this advice comes from").count()) > 0 || (await card.locator("ol li").count()) > 0, "no steps");
  const why = card.getByRole("button", { name: "Why we think this" });
  if (await why.count()) {
    await why.click();
    await eventually(async () => (await card.locator("ol li").count()) === 0, "the steps stayed open when the reasons opened");
    expect(await todo.getAttribute("aria-expanded") === "false", "both panels say they are open");
  }
  await (await why.count() ? why : todo).click();
  await eventually(async () => (await card.locator("ol li").count()) === 0 && (await card.getByText("These are estimates").count()) === 0, "the panel did not close");
});

// With SMS on (flows build with VITE_SMS_ENABLED=true): a farmer with a
// Ugandan number can turn on texts for alerts, and is told how to reply.
flow("text messages: turn on for alerts, see how to reply (phone)", "phone", "/settings/notifications", async (pg, data) => {
  const sw = pg.getByRole("switch", { name: "Drops in crop health: text messages", exact: true });
  await eventually(async () => (await sw.count()) > 0, "no text message switch for alerts");
  await sw.first().scrollIntoViewIfNeeded();
  expect(await sw.first().isEnabled(), "the text switch is off limits even with a phone number");
  await sw.first().click();
  await eventually(() => (data.__calls ?? []).some((c) => c.table === "notification_preferences" && JSON.stringify(c.body).includes('"sms":true')), "turning texts on was not saved");
  const note = await pg.getByTestId("sms-note").innerText();
  expect(/\+256776268808/.test(note) && /reply 1/i.test(note) && /STOP/.test(note), `the note does not say where texts go or how to reply: ${note}`);
});

// Field diary: add a harvest (the amount is required), see it and the
// year's total, then delete it.
flow("field diary: add a harvest, see the total, delete it (phone)", "phone", "/fields/f1", async (pg, data) => {
  const diary = pg.getByRole("region", { name: "Field diary" });
  await diary.scrollIntoViewIfNeeded();
  await eventually(async () => (await diary.getByText("Second weeding, between the rows.").count()) > 0, "the saved diary entries did not show");
  await diary.getByRole("button", { name: /^Add/ }).click();
  const dlg = pg.getByRole("dialog", { name: "Add to the diary" });
  await eventually(() => dlg.isVisible(), "the add form did not open");
  await dlg.getByRole("radio", { name: "Harvested" }).click();
  await dlg.getByRole("button", { name: "Save" }).click();
  await eventually(async () => (await dlg.getByRole("alert").innerText().catch(() => "")).includes("how much"), "a harvest with no amount was not stopped");
  await dlg.getByLabel("How much").fill("12");
  await dlg.getByRole("combobox", { name: "Unit" }).selectOption("bags");
  await dlg.getByRole("button", { name: "Save" }).click();
  await eventually(async () => !(await dlg.isVisible()), "the form did not close after saving");
  const saved = (data.field_diary ?? []).find((r) => r.kind === "harvested" && r.field_id === "f1");
  expect(saved && Number(saved.quantity) === 12 && saved.unit === "bags", "the harvest was not saved with its amount");
  await eventually(async () => (await diary.getByText(/Harvested in \d{4}:/).count()) > 0 && /12 bags/.test(await diary.innerText()), "no harvest total for the year");
  await diary.getByRole("button", { name: /^Delete harvested/ }).click();
  const confirm = pg.getByRole("alertdialog", { name: "Delete this entry?" });
  await confirm.getByRole("button", { name: "Delete" }).click();
  await eventually(async () => !(await confirm.isVisible()) && !/12 bags/.test(await diary.innerText()), "the entry was not deleted");
});

// Language: Luganda (draft) changes the navigation and the alert card, stays
// after a reload, and English comes back.
flow("language: switch to Luganda and back (phone)", "phone", "/settings/appearance", async (pg) => {
  await pg.getByRole("radio", { name: "Luganda" }).click();
  const nav = pg.getByRole("navigation", { name: "Primary" });
  await eventually(async () => (await nav.getByRole("link", { name: /Ennimiro/ }).count()) > 0, "the tab bar did not change to Luganda");
  expect((await pg.locator("html").getAttribute("lang")) === "lg", "the page language was not set for screen readers");
  await pg.goto(pg.url().replace(/\/settings.*/, "/notifications?show=alerts"), { waitUntil: "networkidle" });
  await eventually(async () => (await pg.getByText("Kiyinza okuba").count()) > 0, "the alert card stayed in English after a reload");
  await pg.goto(pg.url().replace(/\/notifications.*/, "/settings/appearance"), { waitUntil: "networkidle" });
  await pg.getByRole("radio", { name: "English" }).click();
  await eventually(async () => (await nav.getByRole("link", { name: /^Fields/ }).count()) > 0, "English did not come back");
});

// Add field: place search goes through Growell's place-search function
// (shared cache, Uganda only), shows choices, and a repeat costs nothing.
flow("add field: search for a place (desktop)", "desktop", "/fields/new", async (pg, data) => {
  const box = pg.getByLabel("Search for a town, district or place");
  await box.fill("Mukono");
  await box.press("Enter");
  await eventually(async () => (await pg.getByText("Mukono Town Council, Mukono, Uganda").count()) > 0, "no choices after searching");
  await pg.getByText("Mukono, Central Region, Uganda").click();
  await eventually(async () => (await pg.getByText("Mukono Town Council, Mukono, Uganda").count()) === 0, "the choices stayed open after picking one");
  await box.fill("  MUKONO ");
  await box.press("Enter");
  await eventually(async () => (await pg.getByText("Mukono Town Council, Mukono, Uganda").count()) > 0, "no choices the second time");
  const calls = (data.__calls ?? []).filter((c) => c.fn === "place-search");
  expect(calls.length === 1, `the same search went to the server ${calls.length} times`);
  await box.fill("Atlantis");
  await box.press("Enter");
  await eventually(async () => (await pg.getByText(/No place in Uganda found/).count()) > 0, "no message when nothing is found");
});

// A farmer who doesn't read English can pick Luganda on the very first
// screen, before logging in, and it stays for log in and sign up.
flow("language: pick Luganda on the welcome page, before logging in (phone)", "phone", "/", async (pg) => {
  await pg.getByRole("button", { name: /^Luganda/ }).first().click();
  await eventually(async () => (await pg.getByRole("link", { name: "Yingira" }).count()) > 0, "the welcome page did not switch to Luganda");
  await pg.getByRole("link", { name: "Yingira" }).first().click();
  await eventually(async () => (await pg.getByRole("heading", { name: "Tukusanyukidde nate" }).count()) > 0, "log in is not in Luganda");
  expect((await pg.getByRole("radio", { name: "Luganda" }).getAttribute("aria-checked")) === "true", "the log in page does not show Luganda as chosen");
  await pg.getByRole("radio", { name: "English" }).click();
  await eventually(async () => (await pg.getByRole("heading", { name: "Welcome back" }).count()) > 0, "could not switch back to English on the log in page");
}, { signedOut: true });

// ---- Runner -----------------------------------------------------------------
async function startServer() {
  const vite = path.join(ROOT, "node_modules/vite/bin/vite.js");
  const child = spawn(process.execPath, [vite, "--port", "5175", "--strictPort"], {
    cwd: ROOT,
    env: { ...process.env, VITE_SUPABASE_URL: `https://${MOCK_HOST}`, VITE_SUPABASE_ANON_KEY: "mockkey", VITE_SMS_ENABLED: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The dev server did not start in 60 seconds.")), 60000);
    child.stdout.on("data", (d) => { if (String(d).includes("5175")) { clearTimeout(t); resolve(); } });
    child.on("exit", (c) => reject(new Error(`The dev server stopped (code ${c}).`)));
  });
  return child;
}

async function main() {
  let server = null;
  if (!BASE) { server = await startServer(); BASE = "http://localhost:5175"; }
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const list = FLOWS.filter((f) => !ONLY || f.name.includes(ONLY));
  let failed = 0;
  try {
    { const p = await browser.newPage(); await p.goto(BASE, { waitUntil: "networkidle" }).catch(() => {}); await p.close(); }
    for (const f of list) {
      const screen = { scenario: f.scenario, failRpc: f.failRpc, admin: f.admin, signedOut: f.signedOut };
      if ("termsVersion" in f) screen.termsVersion = f.termsVersion;
      // A fake clock pauses the page's own timers, so waits use real time only.
      const ctx = await browser.newContext({ viewport: { width: (f.device === "phone" ? PHONE : DESKTOP).width, height: (f.device === "phone" ? PHONE : DESKTOP).height },
        ...(f.device === "phone" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: "en-UG", timezoneId: "Africa/Kampala" });
      await ctx.route("**/*", makeHandler(screen));
      await ctx.addInitScript(({ session, signedOut, tourKey, tour }) => {
        try {
          localStorage.setItem("growell_push_prompt_dismissed", "1");
          // The tutorial would cover the page in every journey; only the tutorial journeys see it.
          if (!tour && !sessionStorage.getItem("flows_started")) localStorage.setItem(tourKey, JSON.stringify(["tour:home", "tour:field", "tour:notifications"]));
          if (!signedOut && !sessionStorage.getItem("flows_started")) sessionStorage.setItem("sb-mock-auth-token", JSON.stringify(session));
          sessionStorage.setItem("flows_started", "1");
        } catch (e) {}
      }, { session: SESSION, signedOut: Boolean(f.signedOut), tourKey: `growell:tips:${SESSION.user.id}`, tour: /tutorial/.test(f.name) });
      if (process.env.TRACE_HISTORY) {
        await ctx.addInitScript(() => {
          for (const k of ["pushState", "replaceState", "back", "go"]) {
            const orig = history[k].bind(history);
            history[k] = (...a) => {
              const where = (new Error().stack || "").split("\n").slice(2, 6).map((l) => l.trim().replace(/https?:\/\/[^/]+\//, "").replace(/\?[^:]*/, "")).join(" < ");
              console.log(`[history] ${k} ${typeof a[2] === "string" ? a[2] : JSON.stringify(a[0] ?? "")} @ ${where}`);
              return orig(...a);
            };
          }
          addEventListener("popstate", () => console.log(`[history] popstate -> ${location.pathname}`));
        });
      }
      if (f.clock) await ctx.clock.install();
      const pg = await ctx.newPage();
      if (process.env.TRACE_HISTORY) pg.on("console", (m) => m.text().startsWith("[history]") && console.log("   ", m.text().slice(0, 260)));
      const errors = [];
      pg.on("pageerror", (e) => errors.push(String(e).split("\n")[0].slice(0, 200)));
      pg.on("console", (m) => { if (m.type() === "error" && !/websocket|realtime|Failed to load resource|net::|ERR_/i.test(m.text())) errors.push("console: " + m.text().slice(0, 300)); });
      let result = "ok";
      try {
        await pg.goto(BASE + f.start, { waitUntil: "networkidle", timeout: 30000 });
        await sleep(800);
        await f.run(pg, screen.__data, ctx);
        const real = errors.filter((e) => !(f.expectErrors && f.expectErrors.test(e)));
        if (real.length) throw new Fail(`page error: ${real[0]}`);
      } catch (e) {
        result = (e instanceof Fail ? e.message : `crashed: ${String(e).split("\n")[0].slice(0, 240)}`) + `\n      at ${pg.url()}`
          + (errors.length ? `\n      page errors: ${errors.slice(0, 3).join(" | ")}` : "");
        failed++;
        await pg.screenshot({ path: `/tmp/flow-fail-${f.name.replace(/\W+/g, "-")}.png` }).catch(() => {});
      }
      console.log(`${result === "ok" ? "PASS" : "FAIL"}  ${f.name}${result === "ok" ? "" : `\n      ${result}`}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  console.log(`\n${list.length - failed} of ${list.length} flows passed`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
