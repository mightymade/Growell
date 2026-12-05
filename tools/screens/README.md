# Screen harness

Renders every Growell screen with made-up data, so you can see and check the whole app without a Supabase account, without signing in, and without touching real data. It needs Node and npm only, so it works on a PC without admin rights.

## First time

```
npm install
npx playwright install chromium
```

The second command downloads a browser for the harness (about 150 MB) into your user folder. It does not need admin rights.

## Screenshots

```
npm run screens
```

This starts its own copy of the app on port 5174, pointed at a fake Supabase address, then saves a picture of every screen at 360, 390, 430, 768, 1280 and 1536 pixels wide, in light and dark mode, to `docs/audit/before/`. A full run makes about 440 pictures and takes 30 to 40 minutes.

Useful options (put them after `--`):

```
npm run screens -- --only home,field --widths 390 --themes dark
npm run screens -- --out docs/audit/after
```

Screen names are listed at the top of `shoot.mjs` (`SCREENS`). Each screen can use a different scenario:

| Scenario | What it shows |
|---|---|
| normal | 4 fields (maize, beans, cassava, coffee), readings, weather, alerts in every state |
| empty | a new account with no fields |
| allclear | no alerts waiting for an answer |
| many | 12 fields with long names and 30 alerts |
| slow | the server takes 20 seconds, so loading states show |
| errors | every request fails, so error states show |
| offline | the connection drops after the page loads |

## Automatic checks

```
npm run screens:check
```

Same as above, and on every screen it also:

- runs the axe accessibility rules (WCAG 2.1 A and AA, plus best practice),
- checks for sideways scrolling,
- lists tap targets smaller than 44 by 44 pixels on phone widths,
- lists text smaller than 12 pixels.

Results go to `results.json` in the output folder.

## Speed scores (Lighthouse)

```
npm i -D lighthouse
npm run build:mock
npm run lighthouse
```

This scores Landing, Home and a field page on a phone profile, three runs each, and keeps the middle score. Results go to `docs/audit/before/lighthouse.json` (use `-- --out docs/audit/after` to change it).

## Things to know

- Full-page screenshots show the tab bar part way down the page. That is how a full-page capture draws fixed bars. It is not a bug in the app.
- The fake server does not answer live updates (Supabase Realtime), so the browser logs a failed connection. Lighthouse counts that as a console error. Your real app does not have it.
- `.env.mock` points the mock build at `mock.supabase.co`. It holds no secrets.
