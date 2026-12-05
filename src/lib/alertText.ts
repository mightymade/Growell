/** Shared words and styles for alerts, so every screen describes them the same way. */

export const CAUSE_LABEL: Record<string, string> = {
  drought: "Drought",
  excess_rainfall: "Too much water",
  pest_disease: "Pest or disease",
  natural_senescence: "Natural ripening",
};

export function causeText(cause: string | null, confidence: number | null): string | null {
  if (!cause) return null;
  const label = CAUSE_LABEL[cause] ?? cause.split("_").join(" ");
  return confidence == null ? `Likely cause: ${label}` : `Likely cause: ${label}, ${Math.round(confidence)}% sure`;
}

export const SEVERITY_LABEL: Record<string, string> = { low: "Low", moderate: "Moderate", high: "High" };

/** Severity chip colours. Light tints become a soft wash in dark mode (index.css). */
export const SEVERITY_STYLE: Record<string, string> = {
  low: "bg-sky-100 text-sky-700",
  moderate: "bg-laterite-100 text-laterite-700",
  high: "bg-laterite-700 text-white",
};

/** A small round marker in the severity colour, for compact lists. */
export const SEVERITY_DOT: Record<string, string> = {
  low: "bg-sky-600",
  moderate: "bg-laterite-600",
  high: "bg-laterite-700",
};

/** Shown wherever a date is missing or cannot be read, instead of "Invalid Date". */
export const UNKNOWN_DATE = "Date unknown";

export function formatAlertDate(iso: string | null | undefined) {
  if (!iso) return UNKNOWN_DATE;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return UNKNOWN_DATE;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then a date. */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return UNKNOWN_DATE;
  const diff = Math.max(0, now - t);
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** One fixed colour per likely cause, used on every screen (chips, donut,
 *  history). Always shown with the cause's name, never colour alone. */
export const CAUSE_COLOR: Record<string, string> = {
  drought: "#D99A2B",
  excess_rainfall: "#3C6E8F",
  pest_disease: "#C1592D",
  natural_senescence: "#7A887F",
};
/** Soft tile behind a cause, with readable text on it. */
export const CAUSE_TINT: Record<string, string> = {
  drought: "bg-tint-sand text-[#7A5A00] dark:text-[#E8C766]",
  excess_rainfall: "bg-tint-sky text-sky-700",
  pest_disease: "bg-tint-peach text-laterite-700",
  natural_senescence: "bg-parchment-dark text-ink/75 dark:bg-white/10 dark:text-parchment/75",
};
export const causeLabel = (cause: string | null) => (cause ? CAUSE_LABEL[cause] ?? cause.split("_").join(" ") : null);
