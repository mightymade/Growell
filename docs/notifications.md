# How Growell notifications work

Every message Growell sends is saved, can be seen again in the app, and reaches the farmer the way they chose.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| `notifications` table | `patch_016` | One row per message. Written **before** anything is sent, so the history exists even when sending fails. |
| `notification_deliveries` | `patch_016` | One row per channel attempt: push to each device, in the app, SMS. Status `queued`, `sent`, `failed`, `clicked` or `skipped`, with the error, the number of tries and the times. |
| `notification_preferences` | `patch_016` | Per type, which channels are on. Quiet hours. Language. |
| `notifyRules.ts` | `_shared` | The rules: defaults, quiet hours, which channels now or later, retry or give up. Pure code with tests. |
| `createNotification()` | `_shared/notify.ts` | The one way to send. Every sender uses it. |
| `dispatchDue()` | `_shared/notify.ts` | Sends what waited for quiet hours, and retries. Run every 15 minutes. |
| `sms.ts` | `_shared` | SMS behind a provider interface (Africa's Talking). **Off.** |
| `reminders.ts` | `_shared` | When to send harvest and planting reminders. |

## Types

| Type | Sent by | When | Priority | Push by default |
|---|---|---|---|---|
| `alert` | daily-pipeline | Crop health dropped | High for a big drop; low for ripening or a likely bad image (app only) | Yes |
| `advisory` | daily-pipeline | Possible weeds (Part D) | Normal | Yes |
| `weekly_report` | notify (weekly) | Monday morning | Normal | Yes |
| `new_image` | daily-pipeline | A new clear satellite image of a field | Normal | **No** (there are many) |
| `harvest_reminder` | daily-pipeline | 10 to 17 days before the crop's usual harvest | Normal | Yes |
| `planting_reminder` | daily-pipeline | 7 to 14 days before planting usually starts in the field's area | Normal | Yes |
| `account` | (ready for later) | Account changes | Normal | Yes |
| `system` | notify (test) | "Send me a test notification" | Normal | Yes |

Planting reminders use the field's location. Most of Uganda has two rainy seasons: planting around 1 March and 1 September. The north, from about 3 degrees north, has one long season: planting around 11 April. The dates come from the same calendar the app shows on Home (`_shared/seasons.ts`).

## The rules

- **In the app: always.** Every message goes into the history, whatever the settings.
- **Low priority stays in the app.** No push and no SMS.
- **Channels the farmer turned off are skipped.** The delivery row says so, which answers "why didn't I get it?".
- **Quiet hours.** The default is 21:00 to 07:00 Uganda time. Quiet hours can run past midnight, and the farmer can choose other hours or none.
  - During quiet hours, a push is queued until quiet hours end.
  - A high-priority alert still comes through if the farmer allows it (on by default).
  - The test message ignores quiet hours, because the farmer just asked for it.
- **Dedupe.** Each message has a `dedupe_key` that is unique per farmer, such as `alert:<drop id>`, `weekly:2026-12-07` or `harvest:<field>:<planting date>`. The database refuses a second row with the same key, so the same message is never saved or sent twice, even if the daily job runs twice.
- **Retry.** A push that fails with a network error, 429 or 5xx is retried after 5, 30 and then 120 minutes, so 4 tries in all. After that it is marked failed. A 404 or 410 means the device has unsubscribed: it is not retried, and the subscription is deleted. Other 4xx errors are not retried.
- **Cleanup.** The daily job archives notifications older than 90 days, and marks deliveries still queued after 7 days as failed.

## Who can see and change what

- A farmer can **read** only their own notifications, deliveries and preferences (row level security).
- A farmer can **change** only `read_at` and `archived_at` on their own notifications. Column-level grants enforce this. They cannot insert, delete, or change the title, body, link or owner.
- Links must start with `/` and not `//`, so a message can only ever open a page inside Growell.
- Reading an alert on the Alerts page marks its notification read, and the other way round (database triggers). The same happens for weed notes.

These are tested on a real Postgres engine (PGlite) in `tests/notifications.sql.test.ts`.

## In the app

- **Bell:**
  - The badge counts unread notifications of every type.
  - The panel shows the newest 10 with type icons, unread dots and how long ago.
  - It has "Mark all as read" and "See all".
- **Notification history** (`/notifications`):
  - Grouped into Today, Yesterday, This week and Earlier.
  - Filter chips: All, Alerts, Reports, Field updates, Account.
  - Each item has a menu to mark it read or unread, or archive it. On phones, swiping left also archives. "Undo" puts it back.
  - More items load as you scroll.
  - Archived items are one tap away.
  - On phones, open it from the bell, or from Settings, Notifications, then "See notification history". There is no fifth tab. On computers it is also in the sidebar.
- **Live updates:** Supabase Realtime on `notifications`.
  - New items appear without a refresh and raise the toast.
  - They are read out by a polite live region.
  - Several at once (the daily check) become one toast.
- **Push click:** the notification opens its page with `?n=<id>`. The app marks it read and records the delivery as `clicked`, even if Growell was closed.
- **Settings, Notifications:**
  - A grid of message types against channels: Push, In app (always on), Text (SMS) and Email. SMS and email show as "not available yet".
  - Quiet hours and the urgent-alert switch.
  - Language: English, with Luganda listed for later.
  - This device's push state, with help for each browser.
  - "Send me a test notification".

## Before patch_016 is run

Nothing breaks. The server sends pushes the old way, without history. The bell and the history page show the drop alerts instead, and Settings shows the two old switches.

## Email and SMS: not on

- **Email** needs a decision: Supabase's own email has strict limits, and a provider such as Resend or Brevo needs an account. The `email` channel exists in the database and the grid, but nothing sends it.
- **SMS** is built but off. To turn it on, after deciding to pay:

```
supabase secrets set SMS_ENABLED=true AT_USERNAME=your_username AT_API_KEY=your_key --project-ref exoufxrprdsdgurwjqfa
```

  - Use `AT_USERNAME=sandbox` first to test without paying.
  - Numbers are taken from the farmer's profile and turned into the `+256` form. Numbers that are not Ugandan are skipped.
  - Each SMS is cut to 160 characters, so one message is one charge.
  - Farmers choose texts per message type in Settings, Notifications. The switches show only when the app is built with `VITE_SMS_ENABLED=true` (Vercel, Settings, Environment Variables, then redeploy). Set it **after** the secrets above, or farmers can turn on texts that never arrive.
  - A farmer needs a Ugandan number in their profile. Without one the switches are greyed out, with a link to add it.

### Answering alerts by text (two-way SMS)

Farmers on basic phones can answer an alert without the app: **1** = right, **2** = wrong, **STOP** = no more texts (Luganda *yee* and *nedda* work too).

1. Run `supabase/patch_019_sms_replies.sql` in the SQL Editor.
2. Deploy the function and pick a long random key:
```
supabase functions deploy sms-reply --no-verify-jwt --project-ref exoufxrprdsdgurwjqfa
supabase secrets set SMS_REPLY_KEY=<a long random value> --project-ref exoufxrprdsdgurwjqfa
```
3. In Africa's Talking: get a shortcode or a two-way number (a shortcode costs a monthly fee; ask them for Uganda prices), then set its callback URL to
   `https://exoufxrprdsdgurwjqfa.supabase.co/functions/v1/sms-reply?key=<the same value>`.

What happens:
- Once `SMS_REPLY_KEY` is set, every alert text ends with "Reply 1 if right, 2 if wrong."
- A reply answers that farmer's newest unanswered alert from the last 14 days, exactly like answering in the app. "Wrong" does not say what really happened, so it is never used to train the cause model.
- A number shared by two accounts, or not in Growell at all, is never guessed: nothing is saved and nothing is sent back.
- A repeat of the same message (the provider retrying) is saved once.
- Every reply is logged in `sms_inbound` (SQL Editor only).
- The farmer gets a one-line thank-you, which is one more paid text.
- Replying costs the farmer a normal text unless the shortcode is set up as toll-free (a reverse-billed shortcode, more expensive for you).
