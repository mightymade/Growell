# Part D report: crops that look green because of weeds

## What it does

Growell now looks for fields whose greenness does not fit the crop, and asks the farmer to check for weeds. It never says a field has weeds: at 10 m per pixel the satellite cannot see a weed. Full details, limits and the reasoning are in `docs/weeds.md`.

- **Five signs**, each a small tested function:
  1. Too green too early.
  2. Green when the field should be bare.
  3. Looks fine but the red edge is low.
  4. Got patchier while the greenness stayed flat.
  5. Farmers nearby found weeds.
- **One weed score.** The signs are combined so that two weak signs add up but the score never passes 1. Nearby reports alone never count.
- **When there is a drop:** the weed score feeds the "Weeds competing" cause from Part C, with its reasons.
- **When there is no drop:** a strong enough score becomes a calm **advisory**, at most once per field every 21 days:
  - shown under "Worth a look" on the Alerts page, after the drop alerts, in a sky-blue style with no severity and no red;
  - "How sure" is Low or Medium, never High, with a line saying the satellite cannot see weeds;
  - "Why we think this" lists each sign in plain words;
  - the farmer answers "Yes, weeds", "No weeds" or "Not sure", with an optional note, and can change the answer later;
  - new advisories count in the red badge on the Alerts tab and sidebar;
  - one push notification, using the alerts setting, at normal urgency.

## Decision I made

The prompt allowed either a `kind` column on `alerts` or a separate type. I used a **separate table**, `weed_advisories`, because every alert row must belong to a drop (`anomalies`), and the admin accuracy figures count drops. Putting advisories in `alerts` would have meant fake drops and wrong admin numbers. Part E can show both in the new notification history.

## Files

New:
- `supabase/functions/_shared/weeds.ts`: the five signs, the score, the advisory wording.
- `supabase/patch_015_weed_check.sql`, with:
  - `weed_checks` and `weed_advisories` (row level security on both);
  - `create_weed_advisory()`, with the 21-day limit;
  - `answer_weed_advisory()` and `mark_weed_advisories_seen()`;
  - `nearby_weed_reports()`, which returns a count only and runs for the daily job only.
- `src/lib/api/weeds.ts`, `src/hooks/useWeedAdvisories.ts`, `src/components/WeedAdvisoryCard.tsx`.
- `tests/weeds.test.ts` (11 tests).
- `docs/weeds.md`, `docs/part-d/`.

Changed:
- `supabase/functions/daily-pipeline/index.ts`: runs the weed check on every new clear image of a field with a crop. On a drop it feeds the causes; with no drop it may create an advisory. The run summary now counts `weed_advisories_created`.
- `supabase/functions/_shared/causes.ts`: `ruleWeeds` uses the weed score.
- `supabase/functions/_shared/notify.ts`: a new `advisory` kind, which follows the alerts setting at normal urgency.
- `src/pages/AlertsPage.tsx`: the "Worth a look" section; answered advisories go under "Answered". The field filter and the header count include them.
- `src/components/AppLayout.tsx`: unread advisories count in the badge.
- `docs/cause-rules.md`, `tools/screens/mock-data.mjs`, `tools/screens/shoot.mjs` (two new screens: `alerts-weeds-why` and `alerts-weeds-note`).

## Checks

- `npx tsc -b` passes. `npm run build` passes.
- `npm test`: 27 of 27 pass (11 new).
- Deno type check of `daily-pipeline`: no new errors (17 before, 17 after, all older ones in other files).
- `patch_015` tested on a stand-in Postgres (PGlite):
  - runs twice without errors;
  - the same image twice gives "duplicate"; a second advisory within 21 days gives "too soon"; after 21 days a new one is created;
  - a bad answer is refused, and another farmer cannot answer someone else's advisory;
  - the nearby count includes a neighbour's "yes" 2.5 km away, but not one 55 km away, a different crop, or the farmer's own answers.
- Screen harness with axe accessibility checks: Alerts, "Why we think this" open, and the note box open, at 360, 390, 430, 768, 1280 and 1536 px in light and dark. 36 shots, 0 problems.
- Fixed during checks:
  - the drop alerts now come before the weed note;
  - a duplicate "Worth a look" label is gone;
  - "Yes, weeds" no longer wraps on phones;
  - the note placeholder was invisible in dark mode.

## What you need to do

1. Run `supabase/patch_015_weed_check.sql` in the SQL Editor (after patch_014).
2. Redeploy `daily-pipeline` from the project root (the `growell` folder, not `supabase`):
   `supabase functions deploy daily-pipeline --no-verify-jwt --project-ref exoufxrprdsdgurwjqfa`
   `notify.ts` changed too. It is shared code, so only functions that use it need redeploying: `daily-pipeline` (above), and `notify` if you want it current.

Until patch_015 is run, the app shows no advisories and nothing breaks. The daily job logs that the weed check could not be saved and carries on.

## What I could not do

- **Not tested on real satellite images.** No Sentinel Hub keys are available here. The thresholds are estimates, listed in `docs/weeds.md`. Your farmers' answers are what will show whether they are right.
- **Cost:** the check adds one Statistical API request per field per new clear image. On the free Sentinel Hub tier that should be fine for a pilot, but watch the usage page after a week.
- The notification bell still lists only drop alerts. Part E replaces it with a real notification list that will include advisories.
