# Part E report: notification system and history

## What changed

Every message is now saved first and then sent the way the farmer chose. Each attempt is logged. Full details are in `docs/notifications.md`.

- **Database (`patch_016`):**
  - `notifications`: one row per message, with a dedupe key unique per farmer.
  - `notification_deliveries`: one row per channel attempt.
  - `notification_preferences`: per type, per channel, plus quiet hours (21:00 to 07:00 Uganda time by default) and language.
  - Row level security on all three. Farmers can change only `read_at` and `archived_at`, enforced by column grants.
  - Realtime on `notifications`.
  - Old alerts and weed notes are copied into the history. The old on/off settings are carried over.
  - Reading an alert marks its notification read, and the other way round.
  - Cleanup after 90 days.
- **Sending:**
  - One function, `createNotification()`, used by:
    - the daily job: drop alerts, weed notes, new images, harvest and planting reminders;
    - the weekly report, which now reaches every farmer with fields, in the history, not only those with push on;
    - the test button.
  - Quiet hours queue pushes until morning. High-priority alerts can come through if the farmer allows it.
  - Failed pushes are retried after 5, 30 and 120 minutes. Devices that return 404 or 410 are deleted.
  - A new `dispatch` mode in the `notify` function sends what is due, every 15 minutes.
- **New types:** "New satellite image for North plot" (in the app only unless turned on), "Harvest is about 2 weeks away", and "Your next planting season starts soon". The planting reminder is based on the field's location: two seasons in most of Uganda, one in the north.
- **SMS:** built behind a provider interface (Africa's Talking), **off** until you add a key. **Email:** not built, see the question below.
- **In the app:**
  - The bell counts every type and lists the newest 10.
  - A new `/notifications` page:
    - grouped by day, with filter chips;
    - unread dots, and a menu to mark read or unread, or archive (with Undo);
    - swipe left to archive on phones;
    - more load as you scroll; an archived view; empty states.
  - Realtime updates drive the toast, with a polite screen reader announcement.
  - Push taps mark the notification read and count the click.
  - Settings, Notifications has the type-by-channel grid, quiet hours, language, browser-specific help when notifications are blocked, and "Send me a test notification".
  - The desktop sidebar has a Notifications item. Phones reach it from the bell (Home and Alerts) and from Settings. There is no fifth tab.

## Changes to existing behaviour (worth knowing)

- **Moderate drop alerts now wait for quiet hours.** The daily check runs at 06:00 Uganda time, so their push arrives at 07:00. High-severity drops still arrive at once. This follows the plan's quiet hours rule.
- **Ripening and "likely a bad image" alerts** were never pushed. They are still not pushed, but they now appear in the history.
- **The season calendar moved** to `supabase/functions/_shared/seasons.ts`, so the reminders and the app share it. `src/lib/seasons.ts` re-exports it, so nothing else changed.
- **Fixed during checks:**
  - a heading-order problem in Settings on phones (the section title is now kept for screen readers);
  - a 40px tap target on the Part D weed card, now 48px.

## Files

New:
- `supabase/patch_016_notifications.sql`
- `supabase/functions/_shared/notifyRules.ts`, `reminders.ts`, `sms.ts`, `seasons.ts` (moved)
- `src/lib/api/notifications.ts`, `src/lib/notificationText.ts`, `src/hooks/useNotifications.ts`, `src/pages/NotificationsPage.tsx`
- `tests/notifyRules.test.ts` (13 tests), `tests/notifications.sql.test.ts` (12 tests on real Postgres)
- `docs/notifications.md`, `docs/part-e/`

Changed:
- Server: `_shared/notify.ts` (rewritten), `notify/index.ts`, `daily-pipeline/index.ts`.
- App: `NotificationBell.tsx`, `NotificationSettings.tsx`, `NewAlertToast.tsx`, `AppLayout.tsx`, `Sidebar.tsx`, `MobileTopBar.tsx`, `App.tsx`, `Account.tsx`, `useLiveAlerts.ts`, `icons.tsx` (InboxIcon), `WeedAdvisoryCard.tsx`, `public/sw.js`.
- Tooling:
  - `package.json`: PGlite as a dev dependency. It installs with npm only, no admin rights needed.
  - The screen harness has mock notifications and 5 new screens.
  - It now exposes the count header like real Supabase does. Before this, every count in the mock showed 0.

## Checks

- `npx tsc -b` and `npm run build` pass.
- `npm test`: **52 of 52 pass**. The plan's required tests:
  - **dedupe:** the same key is never saved twice for a farmer; another farmer can use it;
  - **quiet hours:** across midnight in Kampala time, inside one day, none, and when they end;
  - **preferences that block a channel:** push off for one type is skipped and still saved in the app; other types are not affected;
  - **failed push, retry, removal:** growing waits, then given up after 4 tries; 404 and 410 delete the device;
  - **read and archive permissions:** a farmer cannot read, mark or archive another farmer's notifications, cannot change anything but `read_at` and `archived_at`, and cannot insert or delete. Deliveries and preferences are private too.
- Deno type check: no new errors. The ones left are the older ones in `sentinel.ts`, `webpush.ts` and `evidence.ts`.
- Screen checks (axe, tap sizes, sideways scroll):
  - Notification history, the history menu, the empty history, the bell, Settings, Notifications, Home, Alerts, Settings and archived: 0 problems;
  - each at 360, 390, 430, 768, 1280 and 1536 px, light and dark.

## What you need to do

1. Run `supabase/patch_016_notifications.sql` in the SQL Editor.
2. From the `growell` folder, redeploy:
   - `supabase functions deploy daily-pipeline --no-verify-jwt --project-ref exoufxrprdsdgurwjqfa`
   - `supabase functions deploy notify --no-verify-jwt --project-ref exoufxrprdsdgurwjqfa`
3. Add the 15-minute dispatcher schedule. The SQL is at the bottom of `patch_016`. Without it, pushes held for quiet hours and retries are never sent; everything else still works.

## Questions for you

- **Email:** do you want it, and through what?
  - Supabase's own email is only meant for sign-in emails and is limited to a few per hour.
  - Resend or Brevo have free tiers, but need an account and a sending domain.
- **SMS:** it is ready but off. Do you want to try Africa's Talking (sandbox first, free), or leave it off for the project demo?

## What I could not do

- Real pushes, Realtime and the cron schedule could not be run here (no live Supabase project). The rules are covered by tests and the database parts by PGlite. The live pieces need checking on your project after deploying.
