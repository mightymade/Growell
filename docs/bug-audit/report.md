# Bug audit, 8 December 2026

Started from one report: on phones, "Delete field" showed the confirm box, which closed straight away and deleted nothing. Then the whole app was audited in rounds until a full round found nothing new.

## Bugs found and fixed

| # | Bug | Cause | Fix |
|---|---|---|---|
| 1 | **Phones: the delete confirm box closed by itself.** The reported bug | A closing bottom sheet removes its back-button history entry with `history.back()`, which lands a moment later. The delete box opened in the same tap and took that "back" as the farmer pressing back | `Modal.tsx`: `afterSheetClosed` waits until the closing sheet has started tidying up, and sheets ignore a "back" that belongs to another sheet |
| 2 | **After deleting, phones sometimes landed on a random field** instead of the field list | React Router renders navigation as a low-priority update, so the old field page saw its field vanish first and jumped to another field | `FieldDetail.tsx`: the "field missing" fallback does nothing while a navigation is under way. `DeleteFieldDialog.tsx` leaves the page before updating the list |
| 3 | **Phones: signing out showed a blank page** | Same family as 1: the sign-out sheet's delayed `history.back()` undid the redirect to the log-in page | `Modal.tsx`: a closing sheet only steps back if its own history entry is still current |
| 4 | **Settings, Notifications: the push switches did not respond to taps** (from Part E) | The visible knob sat on top of the real checkbox | The knob ignores the pointer, so taps reach the checkbox |
| 5 | **Crop health chart: duplicate items warning** (from Part B) | The usual-range band and a reading could share a date | Skip band points on reading days |
| 6 | **Field page: "Try again" missing** when part of the page failed to load | `refetch` was never wired up | Added a Try again button |
| 7 | **Uganda dates a day early between midnight and 3am** (planted date picker, crop age, snapshots, chart band) | `toISOString()` gives the UTC date | New `localISO()` helper, used in all four places |
| 8 | **Phones could stay signed in for hours** past the 20-minute idle limit | Phones freeze timers while locked or in the background | Also checks the real clock when the app comes back to the screen; sign-out happens only once (it used to log two logouts) |
| 9 | **"Checking notifications…" could hang for ever** | No handling when the service worker can't start (private browsing) | `pushState()` reports "unsupported" instead |
| 10 | **The automatic image check could stick on "Checking…"** | A thrown error skipped the reset | Errors count as a failed check |
| 11 | **Back buttons could leave Growell** (Add field and Notifications on phones, when opened directly) | `navigate(-1)` and `history.length` count other sites | Go Home when the page was the first one opened |
| 12 | **Sign-up said "couldn't create your account" when the account WAS created** (if the profile save after it failed) | The profile save was treated as part of sign-up | That save is best-effort; the details also travel with the account |
| 13 | React Hooks rule broken in Settings (`useParams` inside a callback) | | Called once at the top |

## How it was checked

- **Lint (new):** `npm run lint`. ESLint with the React Hooks rules: 0 problems.
- **Types:** `npx tsc -b`. **Build:** `npm run build`. **Tests:** `npm test`, 52 of 52.
- **Journeys (new):** `npm run flows` (`tools/screens/flows.mjs`). 35 real tasks are clicked through in a browser at phone and computer sizes, with animations on and results checked. They cover:
  - deleting, keeping and failing to delete a field;
  - switching fields and the back button;
  - answering alerts and weed notes;
  - the bell, mark all read, archive and undo;
  - push settings and quiet hours;
  - saving the profile and signing out;
  - log-in, a wrong password and sign-up checks;
  - deleting an account, including a wrong password;
  - the admin menu, idle sign-out (including a locked phone) and being offline.

  Every journey also fails on any JavaScript or console error. All 35 pass, twice in a row.
- **Screens:** every screen at phone and computer width, light and dark, with axe accessibility checks: 188 shots in round 2 and 154 in round 3, no problems.
- **The fake Supabase** (`tools/screens/mock-server.mjs`) now remembers writes and hides deleted fields like the real row level security, so journeys can check that actions really happened.

## Not covered

No test can prove there are no bugs left. These were not exercised here:
- the real Supabase project (database triggers and edge functions run only in tests and type checks);
- real push notifications on a phone;
- drawing a boundary on the map with a finger;
- iPhone Safari specifically (the tests use Chromium).

A quick manual check of those on a real phone after deploying is worthwhile.
