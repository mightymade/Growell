// Place search text, shared by the app and the place-search function.

/** Lower case, single spaces, at most 120 characters. Empty means nothing to search. */
export function normaliseQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 120);
}
