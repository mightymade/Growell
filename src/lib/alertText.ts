/** Shared words and styles for alerts, so every screen describes them the same way. */

import { CAUSE_KEYS, CAUSE_NAME, type CauseKey } from "../../supabase/functions/_shared/causes";
import { causePhrase, formatDate, getLang, t, tw, type Key } from "../i18n";

export { CAUSE_KEYS, type CauseKey };

/** Farmer-facing name of each cause. The same list the daily job scores. */
export const CAUSE_LABEL: Record<string, string> = { ...CAUSE_NAME, unknown: "Not sure yet" };

export function causeText(cause: string | null, confidence: number | null): string | null {
  if (!cause) return null;
  const label = causeLabel(cause) ?? cause;
  return confidence == null ? t("alert.likelyCauseLine", { cause: label }) : t("alert.likelyCauseLineSure", { cause: label, pct: Math.round(confidence) });
}

export const SEVERITY_LABEL: Record<string, string> = { low: tw("Low"), moderate: tw("Moderate"), high: tw("High") };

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
  return formatDate(d, { day: "numeric", month: "short", year: "numeric" });
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then a date. */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  const ts = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(ts)) return UNKNOWN_DATE;
  const diff = Math.max(0, now - ts);
  const min = Math.round(diff / 60_000);
  if (min < 1) return t("ago.now");
  if (min < 60) return t("ago.min", { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t("ago.h", { n: h });
  const d = Math.round(h / 24);
  if (d === 1) return t("ago.yesterday");
  if (d < 7) return t("ago.days", { n: d });
  return formatDate(new Date(ts), { day: "numeric", month: "short" });
}

/** One fixed colour per likely cause, used on every screen (chips, donut,
 *  history). Always shown with the cause's name, never colour alone.
 *  The first four are unchanged. The five added in Part C sit 7.5 to 10
 *  apart (OKLab x100) from the nearest crop, status or other cause colour:
 *  with nine causes, six crop families and the status colours, no set of
 *  earthy colours stays 15 apart, so the name is always printed beside it. */
export const CAUSE_COLOR: Record<string, string> = {
  drought: "#D99A2B",
  excess_rainfall: "#3C6E8F",
  pest_disease: "#C1592D",
  natural_senescence: "#7A887F",
  nutrient: "#7E7A2C",
  weeds: "#3F6B3F",
  harvest_or_clearing: "#9E7552",
  data_problem: "#7A6F9A",
  boundary: "#A0527A",
  unknown: "#8A918B",
};
/** Soft tile behind a cause, with readable text on it. */
export const CAUSE_TINT: Record<string, string> = {
  drought: "bg-tint-sand text-[#7A5A00] dark:text-[#E8C766]",
  excess_rainfall: "bg-tint-sky text-sky-700",
  pest_disease: "bg-tint-peach text-laterite-700",
  natural_senescence: "bg-parchment-dark text-ink/75 dark:bg-white/10 dark:text-parchment/75",
  nutrient: "bg-tint-sand text-[#5A560F] dark:text-[#DCD67E]",
  weeds: "bg-tint-mint text-[#2F5A2F] dark:text-[#9FD49F]",
  harvest_or_clearing: "bg-tint-peach text-[#6B4A2E] dark:text-[#E2B98F]",
  data_problem: "bg-tint-lilac text-[#4B3BA8] dark:text-[#C9BEFF]",
  boundary: "bg-tint-lilac text-[#7A2E57] dark:text-[#F0A8CC]",
  unknown: "bg-parchment-dark text-ink/75 dark:bg-white/10 dark:text-parchment/75",
};
/** The cause's name in the app's language (English when no translation). */
export const causeLabel = (cause: string | null) =>
  cause ? (cause in CAUSE_LABEL ? t(`cause.${cause}` as Key) : cause.split("_").join(" ")) : null;

/** The order causes are offered in when a farmer says what really happened. */
export const ANSWER_OPTIONS: CauseKey[] = [
  "drought",
  "excess_rainfall",
  "pest_disease",
  "nutrient",
  "weeds",
  "natural_senescence",
  "harvest_or_clearing",
  "boundary",
  "data_problem",
];

/**
 * The alert's message in the app's language. The server writes it in
 * English; in Luganda it is rebuilt here from the drop and the likely cause
 * (the practical steps are under "What to do now").
 */
export function alertMessage(a: { message_text: string; cause_type: string | null }): string {
  if (getLang() === "en") return a.message_text;
  const drop = a.message_text.match(/(\d+)%/)?.[1];
  if (!drop) return a.message_text;
  if (/normal close to harvest/.test(a.message_text)) return t("msg.ripening", { drop });
  if (a.cause_type === "data_problem") return t("msg.badImage", { drop });
  return t("msg.drop", { drop, what: causePhrase(a.cause_type) });
}
