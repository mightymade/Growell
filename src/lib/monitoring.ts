/**
 * Error reports (Sentry). OFF until VITE_SENTRY_DSN is set in Vercel.
 *
 * - Nothing is downloaded or sent while it is off: the Sentry code is a
 *   separate file that only loads when a DSN is set.
 * - No personal data: no IP address, no cookies, no form contents, and
 *   emails, phone numbers and long ids are blanked out of messages.
 * - Only errors, no tracking of pages or clicks.
 *
 * Setup: docs/monitoring.md.
 */

import { scrub } from "./scrub";

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
type SentryLike = { captureException: (e: unknown) => unknown };
let sentry: SentryLike | null = null;
const waiting: unknown[] = [];

export function initMonitoring() {
  if (!DSN) return;
  import("@sentry/react")
    .then((S) => {
      S.init({
        dsn: DSN,
        environment: import.meta.env.MODE,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        // Old-version chunk errors reload the app on their own (ErrorBoundary); not worth a report.
        ignoreErrors: [/Failed to fetch dynamically imported module/, /Importing a module script failed/, /ChunkLoadError/],
        beforeSend(event) {
          delete event.user;
          if (event.request) {
            delete event.request.cookies;
            delete event.request.headers;
            if (event.request.url) event.request.url = event.request.url.split("?")[0];
          }
          if (event.message) event.message = scrub(event.message);
          for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrub(ex.value);
          event.breadcrumbs = (event.breadcrumbs ?? [])
            .filter((b) => b.category !== "ui.input")
            .map((b) => ({ ...b, message: b.message ? scrub(b.message) : b.message, data: undefined }));
          return event;
        },
      });
      sentry = S;
      waiting.splice(0).forEach((e) => S.captureException(e));
    })
    .catch(() => undefined);
}

/** Report an error that was caught (for example by the error screen). No-op when off. */
export function reportError(error: unknown) {
  if (!DSN) return;
  if (sentry) sentry.captureException(error);
  else if (waiting.length < 10) waiting.push(error);
}
