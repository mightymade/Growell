# Growell UI/UX audit (Part A)

Date: 5 December 2026. Scope: every screen in the farmer app, plus the admin overview, users and health pages, on phone, tablet and desktop, in light and dark mode.

## How it was checked

- **Screen harness** (`tools/screens/`, see its README): renders every screen with made-up data, no Supabase account needed.
  - 44 screens and states, at 360, 390, 430, 768, 1280 and 1536 px wide, in light and dark mode: about 450 screenshots per run.
  - Scenarios: normal data, no fields, all clear, many fields with long names, slow server, every request failing, and offline.
- **Automatic checks on every screenshot:**
  - axe accessibility rules (WCAG 2.1 A and AA, plus best practice)
  - sideways scrolling
  - tap targets under 44 px on phone widths
  - text under 12 px
- **Lighthouse** (phone profile, middle of 3 runs) on Landing, Home and a field page, using a production build.
- **By eye:** I reviewed the screenshots side by side, and went through the main flows: sign up, add a field, open and answer an alert, change theme, delete a field.

The full screenshot sets are about 90 MB each, so they are not kept in the repo. Run `npm run screens` to rebuild them. The raw results are in `before/results.json`, `after/results.json` and the two `lighthouse.json` files. Side-by-side pictures of each fix are in `pairs/`.

One note on the "before" set: a few small edits went in while it was running, so a handful of before pictures already include them. These are some accessible names, and the "Reading 0.62" wording on the crop health tile. None of them change the layout. The automated numbers below compare the two full runs.

## Results

| Check | Before | After |
|---|---|---|
| Screenshots taken | 438 | 450 |
| axe issues, serious | 78 | **0** |
| axe issues, moderate | 188 | **0** |
| Screens with tap targets under 44 px (phone) | 54 | **0** |
| Screens that scroll sideways | 2 | **0** |
| Text under 12 px | 0 | 0 |
| Page crashes | 0 | 0 |

axe counts are screenshots with that issue, summed across rules:

| axe rule | Before | After |
|---|---|---|
| region (content outside a landmark) | 102 | 0 |
| landmark-one-main | 67 | 0 |
| svg-img-alt (chart parts without text) | 36 | 0 |
| color-contrast | 26 | 0 |
| page-has-heading-one | 19 | 0 |
| label-content-name-mismatch | 10 | 0 |
| link-name (map buttons with no name) | 6 | 0 |

Lighthouse, phone profile:

| Page | Performance | Accessibility | Best practices | Largest paint | Blocking time |
|---|---|---|---|---|---|
| Landing | 100 → 100 | 96 → 96 | 100 → 100 | 0.9 s → 0.9 s | 20 → 30 ms |
| Home | 79 → **85** | 100 → 100 | 96 → 96 | 3.9 s → 3.9 s | 390 → 200 ms |
| Field page | 61 → **72** | 100 → 100 | 88 → 88 | 6.6 s → 5.6 s | 640 → 340 ms |

Targets were Performance 85, Accessibility 95, Best practices 95. Home and Landing meet them. The field page does not yet; see "Not fixed" below.

## What was fixed

### Bugs that could mislead a farmer

1. **A failed load looked like "No fields yet".** When the server could not be reached, Home said "No fields yet. Add your first field", which could make a farmer think their fields were deleted. The Alerts page would have said there were no alerts.
   - New `LoadError` card: "Couldn't load your fields. Your data is safe." with a Try again button. It is used on Home, the Fields list, the field page and Alerts.
   - If only the alerts fail, Home shows a one-line notice instead of "All clear".
   - Files: `LoadError.tsx`, `useFields.ts`, `useAllFieldAlerts.ts`, `AppLayout.tsx`, `Home.tsx`, `FieldsList.tsx`, `FieldDetail.tsx`, `AlertsPage.tsx`. See pair 01.
2. **Loading with no word of explanation.** On a weak connection the app keeps retrying for up to about 40 seconds. After 8 seconds the skeleton now says "This is taking longer than usual. The connection may be slow. Growell will keep trying." (`Skeleton.tsx`)
3. **Sign-up step 1 did not check the email.** You could go on to step 2 with no email, or a broken one, and only fail at the end. The error message also said the password rules were "below" when they are above. (`Signup.tsx`, pair 03)

### Phone layout and wording

4. **Fields needing attention:** the Home tile listed every field name. With many fields that made a wall of text. It now says "North plot and 4 more". Tapping it opens the field when there is one, or the list when there are several. (`PhoneHome.tsx`, pair 02)
5. **Fields that need attention now come first,** on Home and in the Fields list. The rest keep their usual order. (pair 05)
6. **Crop and size no longer cut off:** "Sweet potatoes, 0.08 ..." now wraps to show the size. Settings row notes wrap too. (`FieldListRow.tsx`, `Account.tsx`)
7. **Planting date form:** the date box was squeezed to show only "mm". On phones it is now full width, with Save and Cancel under it. (`GrowthStageCard.tsx`, pair 06)
8. **Alerts filter chips:** the first chip sat flush against the screen edge. They now line up with the page. (`AlertsPage.tsx`, pair 04)
9. **Plain words:**
   - The crop health tile said "NDVI 0.62". It now says "Reading 0.62 on 5 Dec".
   - The small-field note on Add field mentioned "Sentinel-2 pixels" and "NDVI readings". It now says "The satellite sees the land in 10 m squares".
   - The "no image yet" message said "Last check, 22:15: No satellite passes found for this field, 0 days of weather". It now says "Checked at 22:15. The satellite has not passed over your field yet."
   - Technical error details go to the browser console instead of the screen.
   - Files: `HealthNowCard.tsx`, `AddField.tsx`, `backfill.ts`, `NdviChart.tsx`. See pair 10.
10. **"Said wrong" badge** renamed "Not this cause". (`AlertCard.tsx`, `RecentAlertsCard.tsx`)

### Tablets (768 px)

11. The desktop layout was squeezed beside a full sidebar at 768 px. Names were cut to "Cof...", the month chips overlapped, and profile fields showed only "Sarah" and "0776". (pairs 07, 08)
    - The sidebar now starts narrow below 1024 px, unless the farmer chose otherwise. Only a real click is saved. (`Sidebar.tsx`)
    - The Home number tiles use 2 columns until 1024 px, and the month strip scrolls until 1024 px. (`Home.tsx`, `YearAtAGlance.tsx`)
    - The profile form uses one column until 1024 px. (`Account.tsx`)
12. **Add field** scrolled sideways at 768 px because the map column would not shrink. Fixed, and "My location" is now an icon below 1024 px. (`AddField.tsx`, `FieldBoundaryMap.tsx`, pair 09)

### Accessibility

13. **Headings:**
    - Home's title, the "Welcome" title on an empty Home and the settings section titles are now real page headings.
    - The field page has a hidden heading with the field's name.
    - The Home loading and error screens also have one.
    - Files: `PhoneHome.tsx`, `Home.tsx`, `MobileTopBar.tsx`, `Skeleton.tsx`.
14. **Landmarks:**
    - Login, sign-up and "account deleted" are now inside a main region, and so is Add field.
    - The thin top loading bar is now decorative.
    - Files: `AuthLayout.tsx`, `AddField.tsx`, `ShellStatus.tsx`.
15. **What screen readers say now matches what is on screen:**
    - the Alerts tab ("Alerts, 1 to answer")
    - the profile button
    - the field switcher
    - the growth stage Edit button
    - the date picker
    - the admin sort menu
    - Files: `BottomTabBar.tsx`, `MobileTopBar.tsx`, `GrowthStageCard.tsx`, `DatePicker.tsx`, `Select.tsx`.
16. **Map tools:**
    - The drawing buttons had no names. They are now "Draw boundary", "Move boundary points" and "Delete boundary".
    - The place search box and the location button are labelled.
    - File: `FieldBoundaryMap.tsx`.
17. **Alerts chart:** the slices are hidden from screen readers and from keyboard focus. The chart's label and legend already give the numbers. (`AlertBreakdownDonut.tsx`)
18. **Month strip:** it scrolls sideways, so it can now be reached and scrolled with the keyboard. (`YearAtAGlance.tsx`)
19. **Contrast:**
    - the "Likely cause" label on alert cards
    - all text on "account deleted" in dark mode (it was almost black on black; pair 12)
    - on desktop in dark mode: the "Review" link (pair 13), the "Yes, that's what happened" button (pair 14) and the push prompt icon
    - Files: `AlertCard.tsx`, `AccountDeleted.tsx`, `FieldDetail.tsx`, `PushPrompt.tsx`.
20. **Tap targets of 44 px or more:**
    - filter chips
    - field names on alert cards
    - "Mark all as read", "View all alerts" and "Edit profile"
    - the links in the legal page header and footer, and the contents list (pair 11)
    - Files: `FieldsList.tsx`, `AlertsPage.tsx`, `AlertCard.tsx`, `NotificationBell.tsx`, `Account.tsx`, `LegalPage.tsx`.

### Speed

21. **Home:**
    - The latest readings now load at the same time as the field list, not after it. This is safe because the database only returns the farmer's own fields. (`useFieldSnapshots.ts`, `AppLayout.tsx`)
    - The other tabs' code now downloads 4 seconds after load instead of straight away, so it does not compete with Home.
    - It is skipped when the phone asks to save data or is on 2G, which matters for farmers on data bundles. (`AppLayout.tsx`)
22. **Field page:**
    - The map drawing tools now download only on Add field. The field page's map code went from 119 KB to 43 KB (compressed). (`vite.config.ts`)
    - The chart library loads, and each chart is drawn, only when it is close to the screen. (`FieldDetail.tsx`, `WhenVisible.tsx`)
    - The satellite picture is requested as soon as its date is known, while the map code is still downloading. (`FieldDetail.tsx`)

### App install (PWA)

23. The app's background and theme colours in `manifest.webmanifest` were from the old design. They now match the new one (#F3F4EF). Icons were checked and are fine.

## Not fixed, and why

- **Field page speed is 72, not 85.**
  - What slows it on a slow phone: the main content is a live map with a satellite picture over it, the picture needs a server call, and the page then draws three charts.
  - Next steps that would help most:
    - Show a plain picture of the field first and load the live map after it.
    - Or replace Recharts with a smaller chart library.
  - Both are bigger changes than an audit should make, so they are left for you to decide.
- **Field page Best practices is 88.** The three failing items mostly come from the test setup, not the app:
  - The fake server cannot answer live updates, so the browser logs a failed connection.
  - The fake satellite picture is square, while real ones match the field's shape.
  - Run Lighthouse against the live site to confirm.
- **Landing accessibility is 96.** Lighthouse catches two cards halfway through their fade-in animation. Once the fade ends they pass, and axe (run with reduced motion) finds no contrast issues.
- **"Very good" health while an alert says health dropped 18%.** This happens because health is judged on one scale for every crop. It is not a layout problem. It is what Part B2 (health judged per crop) fixes.
- **The app does not open offline.** The service worker only handles notifications and does not cache pages. That was a deliberate choice, so a phone can never be stuck on an old version. The in-app offline banner and saved data work once the app is open. Caching the app shell safely needs versioning, so it is left for a later decision.
- **The Alerts page "Something else" answer** is still free text. Part C replaces it with a list of causes.
- **Tablet users delete a field from the sidebar,** which starts narrow below 1024 px, so they have to open it first. A "more" menu like the phone one would be friendlier. It is a small follow-up if you want it.

## Flows checked

These were checked screen by screen in the harness, with the fake server. Steps that need the real server (sending the email, deleting data) were not run.

| Flow | Result |
|---|---|
| Sign up, add first field, see first reading | Screens are correct. Step 1 now checks the email. The "no image yet" text is now plain. |
| Get an alert, open it, answer it | Cards, the answer buttons and the "Something else" sheet are correct on phone and desktop. Names and tap areas fixed. |
| Change theme | The Appearance screen shows all three options correctly in both themes. |
| Turn notifications on | The "off" state shows a clear Turn on button and help. The "blocked" and "not supported" states were not captured, because the test browser does not produce them. Check them on a real phone. |
| Delete a field | The confirm dialog opens from the phone "more" menu and the desktop sidebar. On tablets the sidebar has to be opened first (see above). |
| Delete account | The Account page and the "account deleted" confirmation page are correct in both themes. The delete itself was not run. |
