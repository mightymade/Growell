# Growell design system (mobile redesign, December 2026)

This is the short reference for the phone redesign. The phone layout applies below 768px. Desktop keeps its own layout but uses the same colours, fonts and radii. Screenshots of every phone screen in light and dark mode are in `docs/mobile-screens/`.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `parchment` | #F3F4EF | (text) #EBEDE6 | Page background in light mode, main text in dark mode |
| `night-950` | | #0B120D | Page background in dark mode |
| `night-900` / `night-800` | | #151E18 / #1E2922 | Cards and raised surfaces in dark mode |
| `ink` | #111A14 | | Main text, the tab bar, filled chips |
| `line` | #E1E4DC | white at 10% | Hairline borders on cards |
| `growth-600` / `growth-500` | #15884A | #22A159 (growth-500) | Brand green: main buttons, health bars, links |
| `lime` | #C6F24E | #C6F24E | Accent. Used sparingly, see the rule below |
| `laterite-700` | #9C4622 | | Alerts, danger buttons, "needs attention" |

Pastel tiles (bento tiles, icon bubbles): `tint-mint` #DDF3E4, `tint-sky` #DCEAF7, `tint-sand` #F5E8C7, `tint-lilac` #E5E0FA, `tint-peach` #FBE2D5. In dark mode `index.css` turns each into a wash of the same hue at about 14 to 16% opacity, so no tile glows.

**Lime rule.** Lime is the one loud colour. In light mode it marks the Home hero tile and the primary button in the new-alert toast. In dark mode it appears only on the active tab circle and the Home hero. Everything else that would be lime in dark mode uses `growth-500` with dark text, or `parchment` for "today" and "this month" chips.

**Alert causes** keep one colour each everywhere (cards, donut, dots), set in `src/lib/alertText.ts`: drought #D99A2B, too much rain #3C6E8F, pest or disease #C1592D, natural ageing #7A887F.

**Crop health map colours** were not changed. The NDVI colour ramp in the app has to match the one the server uses to draw the field image (`field-frame` function), so changing one without the other would make the legend wrong.

## Type

- Body: Inter 400 to 700. Headings and big numbers: Plus Jakarta Sans 700 and 800.
- Both fonts are self-hosted through `@fontsource`, so nothing loads from Google.
- Scale: 12, 14, 16 (body), 20, 24, 32, 40, 48px. Nothing below 12px.
- Page titles on phones are 24px and shrink to 20px when you scroll. The Home greeting and big tile numbers use 28 to 32px Jakarta ExtraBold.

## Shape and depth

- Radii: cards 24px (`rounded-card`), hero tiles, sheets and the map 28px (`rounded-hero`), crop photos 18px (`rounded-thumb`). Buttons, chips, search and pills on phones are fully round. Inputs are 16px.
- Desktop keeps its 12px card radius (`md:rounded-xl`).
- Depth: in light mode, phone cards use a hairline border, not a shadow. Only floating things (tab bar, add button, toast) use `shadow-float`. In dark mode, depth comes from lighter surfaces (`night-900`, `night-800`), not shadows.

## Spacing and touch

- 8px grid, 4px half steps inside small parts. Page side padding on phones is 20px; gaps between cards are 12px; gaps between sections are 24 to 28px.
- Every tap target is at least 44px. Main buttons and inputs are 52px tall on phones.
- Safe areas are respected at the top and bottom (`--safe-bottom`, `--mtop: 64px`, `--mtab: 76px`).

## Phone shell

- **Top bar** (`MobileTopBar`): clear background that turns into a frosted bar with a hairline once you scroll. Home shows the avatar, greeting and bell. Inner pages show a round back button and the title.
- **Tab bar** (`BottomTabBar`): a floating dark pill with four icon tabs (Home, Fields, Alerts, Settings). The active tab sits in a round highlight that slides between tabs. Each tab has an accessible name. The bar slides away while the keyboard is open.
- **Add button** (`AddFieldFab`): 56px round green button above the tab bar on Home and Fields.
- **Sheets** (`Modal`): open from the bottom on phones with 28px top corners and full-width round buttons. Danger actions use `laterite-700`.

## Reusable parts

- `lib/uiClasses.ts` `roundButton`: the 44px round white button used for back, more and the bell.
- `FieldListRow`: field card with crop photo, name, status pill, stage pill, health bar and chevron.
- `StatusPill`: health word or "Needs attention" with a dot.
- `HealthNowCard`, `GrowthStageCard`: the two half-width tiles at the top of a field page.
- `YearAtAGlance`: month chips with a dot for the kind of month; the current month is filled.
- `EmptyFields`: crop collage, one line of help and one button.

## Motion and access

- Short, soft motion: 150 to 300ms, ease-out on enter, faster on exit. Tab highlight slides; numbers count up; skeletons shimmer.
- `prefers-reduced-motion` turns off the slide, the count-up, the shimmer and the landing page animations.
- Text meets WCAG AA in both themes. Colour is never the only signal: statuses have words, causes have names, and the alert badge has a count.
- Focus rings are visible on every control.

## Writing

Plain English, short sentences, no emojis and no em dashes. Say what the farmer can do ("Tap to check", "Add your first field").
