// Writes translations.csv (key, English, Luganda draft, blank columns for a
// reviewer) so a Luganda speaker can check every line in a spreadsheet.
//   npm run i18n:csv
import { writeFileSync } from "node:fs";
import { EN, LG } from "../src/i18nStrings.ts";

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
const rows = [["key", "English", "Luganda (draft)", "Correct? (yes/no)", "Better Luganda"].map(cell).join(",")];
for (const key of Object.keys(EN) as (keyof typeof EN)[]) {
  rows.push([key, EN[key], LG[key] ?? "", "", ""].map(cell).join(","));
}
writeFileSync("translations.csv", "﻿" + rows.join("\r\n") + "\r\n");
console.log(`wrote translations.csv (${rows.length - 1} texts, ${Object.keys(LG).length} with a Luganda draft)`);
