# Part B report: colours for each crop, and health judged per crop

## What changed

### B1. A colour for each kind of crop

- **New file `src/lib/cropColor.ts`.** It has six colours, one per family of crops, plus a grey for "other" (see `docs/design-system.md`). Each colour has its own light-mode and dark-mode version.
- **Where the colour appears:**
  - a dot beside the crop name on field cards
  - the crop filter chips
  - the phone field switcher
  - the desktop sidebar
  - the field outline on the map, with a thin white halo so it shows on any satellite photo
- **The colour is never shown alone:** the crop name is always next to it.
- **Validation:** I checked the palette with the dataviz validator, comparing every pair, in light and dark mode.
  - With normal colour vision, every pair is far enough apart (15 or more).
  - With red-green colour blindness, the closest pairs are 6.9 (light) and 6.0 (dark). That level is allowed only because the name is always printed beside the colour.
  - No crop colour matches an alert cause colour or a health status colour.

**Why six colours and not one per crop.** With 70 crops, or even 9 groups, no set of colours stays distinguishable for colour-blind farmers. Earthy browns and golds were also too close to each other and to the drought amber. So some suggestions from the prompt changed:
- Coffee is blue (cash crops), not brown.
- Bananas share pink with fruit, because green is the "healthy" colour.
- Maize is a mustard yellow, kept clearly apart from the drought amber.

**Not built:** "each field's line when several fields are compared on one chart". There is no chart that compares fields yet. When one is added, it should use `cropColor()`.

### B2. Health judged per crop

- **New shared file `supabase/functions/_shared/cropHealth.ts`.** It has no imports, so it works the same in the app (Vite) and on the server (Deno). It gives the usual range for each crop group at each point in its season, and turns any reading into a 0 to 100 score and a word.
- **Sources and confidence** are in `docs/crop-ndvi-ranges.md`. The main anchor is field-level data from Kamuli district, Eastern Uganda, where crops peaked at about 0.44 to 0.55. Everything not directly sourced is marked "estimate, needs field checking".
- **App changes.** The score now drives:
  - the health word and bar on field cards (`FieldListRow`)
  - the crop health tile (`HealthNowCard`)
  - the desktop field list (`FieldsOverview`)
  - the "healthy" count on Home and the "Healthy" filter
  - which field Home picks as the healthiest
- **Health chart (`NdviChart`).** It now shades "Usual for healthy maize at each stage" behind the line. The plain Poor to Very good labels on its side are dropped in that case, because what counts as good changes as the crop grows. The tooltip gives the word judged for that date.
- **Map (`FieldHealthMap`).**
  - It opens on "Compared to crop", and a "Show raw" button switches to the plain reading.
  - The legend now shows all four words.
  - The overall field colour uses the same score.
- **Server, `field-frame`:** it takes `view: "crop" | "raw"` and colours each pixel with the same scoring as the app, then puts it on the same colour ramp. A test confirms the map script and the app agree to within half a score point.
- **Server, `notify`:** the weekly report's words are judged per crop too.
- **No planting date:**
  - A seasonal crop falls back to the plain scale, and the tile says "Add a planting date for a fairer reading".
  - Coffee, bananas and other long-lived crops are still judged, as an established garden, because old gardens often have no planting date and stay green all year.
- **Unchanged:**
  - **The plain scale.** On the plain scale, scores give exactly the same words as before (cut at 0.2, 0.4 and 0.6).
  - **Alerts.** They still compare each field with its own recent readings, so this part does not change when alerts are raised.

## Files

New:
- `supabase/functions/_shared/cropHealth.ts`
- `src/lib/cropHealth.ts`
- `src/lib/cropColor.ts`
- `tests/cropHealth.test.ts`
- `docs/crop-ndvi-ranges.md`
- `docs/part-b/`

Changed:
- `FieldListRow.tsx`, `HealthNowCard.tsx`, `NdviChart.tsx`, `FieldHealthMap.tsx`, `FieldsOverview.tsx`
- `PhoneHome.tsx`, `FieldsList.tsx`, `FieldDetail.tsx`, `MobileTopBar.tsx`, `Sidebar.tsx`
- `src/lib/api/frames.ts`, `src/lib/ndviColor.ts` (comment only), `src/index.css`
- `supabase/functions/field-frame/index.ts`, `supabase/functions/notify/index.ts`
- `docs/design-system.md`
- `package.json` (new `npm test` script)

No database changes.

## Checked

- `npx tsc -b` and `npm run build` pass.
- `npm test`: 8 tests pass. They cover:
  - the plain scale keeps the old words
  - young maize is not called poor
  - a low reading at peak season is flagged
  - the bottom of normal is "Good"
  - scores only rise with the reading and stay between 0 and 100
  - crops that cannot be judged fall back to the plain scale
  - undated coffee is still judged
- Screen harness, with automatic checks, on the changed screens at every width in both themes: 90 screenshots, 0 accessibility issues, 0 small tap targets, no sideways scrolling.
- Pictures: `docs/part-b/field-phone.jpg`, `fields-list-dark.jpg`, `field-desktop-dark.jpg`.

## Not done, and what you need to do

1. **Redeploy two edge functions.** They now use the shared crop health file:
   ```
   supabase functions deploy field-frame --no-verify-jwt --use-api
   supabase functions deploy notify --use-api
   ```
   Until then, the map's "Compared to crop" view gets the old raw picture from the server, while the words and the field colour are already judged per crop.
2. **The numbers are estimates.** They are anchored on one Ugandan study and general ranges. Part F is where they get checked against real Ugandan fields. Some stage values are guesses, and `docs/crop-ndvi-ranges.md` marks which.
3. **The admin pages still use the plain scale.** They are a technical view of every user's fields, so I left them as raw readings.
4. **Desktop sidebar:** adding the crop dot means long field names are cut a little sooner. Hovering shows the full name.
