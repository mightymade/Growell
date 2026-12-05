# Part C report: several possible causes for every drop

## What changed

### C1. More evidence for each drop

New file: `supabase/functions/_shared/evidence.ts`. When the daily job finds a drop, it now collects:

- **From Sentinel-2,** on the same date with the same cloud mask:
  - NDMI (leaf moisture)
  - NDRE (red edge)
  - how uneven the field is
  - the share of the field more than 20% below its usual level

  This is one extra Statistical API request per drop, not per field per day.
- **From the field's saved weather:** rain over 7, 14 and 30 days, days since a good rain, and the last 30 days of rain for the chart.
- **From Open-Meteo:** usual rain for the same 14 and 30 days over the last 10 years, and the hottest day of the last week.
- **Cloud share, clear pixels, the "approximate" flag and growth stage,** from data the job already has.

Every part is best effort. If one fails, it is left empty and the alert still goes out. Everything is saved in a new table, `drop_evidence`, one row per drop.

### C2. Nine causes, scored and ranked

- **Scoring** is in the new file `supabase/functions/_shared/causes.ts`.
  - It has one small named rule per cause: not enough water, too much water, pests or disease, lacks nutrients, weeds, normal ripening, harvested or cleared, cloud or a bad reading, and boundary includes other land.
  - Each rule returns a score and the plain-English reasons behind it. For example: "Only 3 mm of rain in 14 days. Usual here is about 41 mm."
  - It has no imports, so the job, the tests and the app share it.
- **Saving.** The scores become percentages that add up to 100. The top three, plus any other cause above 10%, are saved as separate `inferred_causes` rows with `rank`, `evidence` and `source = 'rules'`.
- **Advice.** Each cause gets its own advice row in `recommendations`. The alert message and severity come from the top cause.
- **No alarm for a likely bad image.** When "Cloud, haze or a bad reading" is the top cause, the alert is low severity and no phone notification is sent. Normal ripening was already treated this way.
- **The rules and every threshold** are documented in `docs/cause-rules.md`.
- **Old database still works.** If `patch_014` has not been run yet, the job falls back to the old single-cause save, so nothing breaks in between.

### C3. In the app

- **Alert card:**
  - The top cause stays big, with its confidence bar.
  - Under it, "Other possible causes" shows the next two, each with its percentage and main reason. On answered alerts this is hidden, to keep them short, and comes back when you change your answer.
- **"Why we think this"** opens to show the reasons for the top cause. It also shows a small chart of rain in each of the last four weeks against a usual week here at this time of year, plus a reminder to check in the field before acting. The chart has a text alternative for screen readers.
- **The "Something else" answer is now a list:** all nine causes plus "Not sure", with Growell's guess marked, and an optional note. If the farmer picks Growell's guess, it counts as "Yes".
  - The choice is saved in `farmer_feedback.actual_cause_key`. That is the labelled data Parts F and G need.
  - Old free-text answers are kept and still readable. Old "Yes" answers have their key filled in by the patch.
- **Field page:** the alert history now shows the likely cause on each entry, and its dot is in the cause's colour.
- **Alerts chart and colours:** the alerts chart groups the new causes. Each new cause has a colour and a tile style.
- **Data download:** it now includes the evidence and the cause answers. You have a duty to hand over everything you hold about a farmer.

### Database: `supabase/patch_014_ranked_causes.sql`

- New `drop_evidence` table. A farmer can only read evidence for their own fields.
- `inferred_causes`: new columns `rank`, `evidence`, `source` and `model_version`. A check makes sure only known causes are saved, and one cause per rank per drop.
- `farmer_feedback`: new columns `actual_cause_key` (one of the causes, or "not_sure") and `note`.
- `create_alert_v2()` saves the drop, the ranked causes with their advice, the evidence and the alert together, with the same repeat rules as before.
- `submit_alert_feedback()` now takes the picked cause. The old 3-input version is removed so the two cannot be confused. The app still works against a database without this patch.
- The admin accuracy page, the admin field page and the audit trail now read only the top cause, so a drop with three causes is not counted three times.

## Checked

- `npx tsc -b` and `npm run build` pass. `npm test` passes all 16 tests, 8 of them new for the causes:
  - a dry spell
  - a flood
  - a patchy drop
  - a cloudy image
  - ripening at day 110 of 120
  - coffee never called ripening
  - the list is ranked
  - missing evidence does not crash
- **The patch was run twice** on a test Postgres database (PGlite), which proves it is safe to run more than once. These were then tested on it:
  - saving a ranked alert, and a repeat on the same day being refused
  - an unknown cause being refused
  - answers with a cause, with Growell's guess and with "Yes"
  - a bad cause key and an empty answer being refused
  - the admin accuracy count
  - the audit trail
  - an old "Yes" answer getting its key filled in
- **The server code** was type-checked with Deno. There are no errors in the new code; the errors left are older ones in other files.
- **Screen checks:** 96 screenshots of the alert screens, the field page and Home at every width in both themes. They found 0 accessibility issues, 0 small tap targets and no sideways scrolling.
- **Pictures:** `docs/part-c/alert-card.jpg`, `answer-sheet.jpg` and `alerts-desktop.jpg`.

## What you need to do

1. Run `supabase/patch_014_ranked_causes.sql` in the Supabase SQL Editor for project `exoufxrprdsdgurwjqfa`.
2. Deploy the daily job:
   ```
   supabase functions deploy daily-pipeline --no-verify-jwt --project-ref exoufxrprdsdgurwjqfa
   ```
   The upload list should include `_shared/causes.ts` and `_shared/evidence.ts`.
3. If you have not yet deployed `field-frame` and `notify` from Part B, deploy them too.

## Limits to be honest about

- **The thresholds are estimates.** They are not learned. The percentages are shares of the rule scores, not calibrated chances. "62% sure" means "clearly the strongest of the nine", not "right 62 times in 100". Parts F and G fix this.
- **Pests and disease are partly guessed by elimination**, because the satellite cannot see insects.
- **Weeds** only has a placeholder rule here. Part D adds the real weed checks.
- **New cause colours:** the five new cause colours are 7.5 to 10 apart from the nearest crop, status or other cause colour, below the 15 the palette check prefers. Nine causes, six crop families and the status colours do not all fit far apart in earthy colours. The cause name is always printed beside the colour.
- **Old alerts made before this patch** have one cause and no reasons, so they show no "Other possible causes" and no "Why we think this".
