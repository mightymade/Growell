# Running Growell in production: errors, satellite budget, place search

Three small safeguards. All are built; two need a step from you.

## 1. Error reports (Sentry). Off until you turn it on.

When something crashes on a farmer's phone, you currently only find out if they tell you. Sentry collects those crashes.

1. Make a free account at sentry.io and create a **React** project.
2. Copy its **DSN** (Settings, Projects, your project, Client Keys).
3. In Vercel: Settings, Environment Variables, add `VITE_SENTRY_DSN` with that value, and redeploy.

What is sent: the error, the screen it happened on (without anything after `?` in the address), the browser and phone model. What is **not** sent: names, emails, phone numbers, ids (blanked out, see `src/lib/scrub.ts`), IP addresses, cookies or anything typed into forms.

While `VITE_SENTRY_DSN` is not set, no Sentry code is even downloaded.

**Before turning it on**, add Sentry to the list of services in the Privacy Policy ("Who we share it with"): it stores error reports outside Uganda.

## 2. Monthly satellite budget (Copernicus)

Every request to Copernicus (crop health readings, the extra evidence for drops, the field picture) is counted per month. Run `supabase/patch_021_production_basics.sql` to start counting.

- See this month's use: `select * from sentinel_usage order by month desc;`
- Set a limit once you know your normal use and your free quota: `update sentinel_budget set monthly_requests = 20000;`
- When the limit is reached, checks stop until the 1st of next month, and the daily check says why. Remove the limit with `... = null`.

Without the patch, nothing is counted and nothing is blocked.

## 3. Place search (Add field)

OpenStreetMap's free place search allows **one search per second for the whole app**, and asks apps to cache results. Calling it from each farmer's phone can't keep to that once there are many farmers.

Searches now go through the `place-search` function: one shared cache (30 days), one search a second for everyone, and only places in Uganda (more accurate too).

```
supabase functions deploy place-search --project-ref exoufxrprdsdgurwjqfa
```

It needs patch_021. Until it is deployed, the app searches OpenStreetMap directly, at most once a second per phone, and remembers searches until the page is closed.
