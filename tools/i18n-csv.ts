// Writes translations.csv so a Luganda speaker can check every line in a
// spreadsheet: the app's texts, the words worked out from data (health,
// stages, crops) and the "What to do now" steps. Columns: where it is used,
// key, English, Luganda draft, then two empty columns for the reviewer.
//   npm run i18n:csv
import { writeFileSync } from "node:fs";
import { EN, LG, LG_WORDS } from "../src/i18nStrings.ts";
import { LG_ADVICE } from "../src/adviceLg.ts";

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
const rows = [["section", "key", "English", "Luganda (draft)", "Correct? (yes/no)", "Better Luganda"].map(cell).join(",")];
const add = (section: string, key: string, en: string, lg: string) => rows.push([section, key, en, lg, "", ""].map(cell).join(","));

// Safety first: the advice steps tell farmers what to do and what not to do.
for (const [en, lg] of Object.entries(LG_ADVICE)) add("What to do now (check first)", "", en, lg);
for (const key of Object.keys(EN) as (keyof typeof EN)[]) add(key.split(".")[0], key, EN[key], LG[key] ?? "");
for (const [en, lg] of Object.entries(LG_WORDS)) add("words", "", en, lg);

writeFileSync("translations.csv", "﻿" + rows.join("\r\n") + "\r\n");
console.log(`wrote translations.csv (${rows.length - 1} lines to check)`);
