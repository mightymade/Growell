import { useSyncExternalStore } from "react";

/**
 * The app's language: English, or Luganda (a DRAFT, see docs/translations.md).
 *
 * - t("key") gives the text in the chosen language, or English when a
 *   Luganda text is missing, so nothing is ever blank.
 * - The choice is kept on this device. Changing it reloads the page, so
 *   plain t() calls are enough, even in lists made when a file loads.
 * - Only the most-used words are translated so far: navigation, greetings
 *   and the alert card. Everything else stays in English.
 *
 * To add a text: put it in EN, then (optionally) in LG. `npm run i18n:csv`
 * writes both into a sheet for a Luganda speaker to check.
 */

export { EN, LG, LANGS, type Key, type Lang } from "./i18nStrings";
import { EN, LG, LG_WORDS, type Key, type Lang } from "./i18nStrings";
import { LG_ADVICE } from "./adviceLg";

const KEY = "growell:lang";
const listeners = new Set<() => void>();

function read(): Lang {
  try {
    return localStorage.getItem(KEY) === "lg" ? "lg" : "en";
  } catch {
    return "en";
  }
}
let current: Lang = typeof window === "undefined" ? "en" : read();
if (typeof document !== "undefined") document.documentElement.lang = current;

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  listeners.forEach((l) => l());
  // Reload, so texts worked out when a file first loads (lists of steps,
  // tabs and so on) are in the new language too.
  if (typeof window !== "undefined" && typeof window.location?.reload === "function") window.location.reload();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getLang,
    () => "en",
  );
}

/** The text for a key in the current language, with {name} filled in. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  const text = (current === "lg" ? LG[key] : undefined) ?? EN[key];
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;
}

/** The locale for dates in the current language (Luganda month and day names where the browser has them). */
export function dateLocale(): string | undefined {
  return current === "lg" ? "lg-UG" : undefined;
}

/** A short phrase for a cause ("dry stress"), in the current language. */
export function causePhrase(cause: string | null | undefined): string {
  const key = `phrase.${cause}`;
  return key in EN ? t(key as Key) : t("phrase.unknown");
}

/** A word worked out from data (health, stage, crop), shown in the current language. Logic keeps the English word. */
export function tw(word: string | null | undefined): string {
  if (!word) return "";
  return current === "lg" ? LG_WORDS[word] ?? word : word;
}

/** A "What to do now" sentence in the current language (English when there is no translation). */
export function ta(sentence: string): string {
  return current === "lg" ? LG_ADVICE[sentence] ?? sentence : sentence;
}

const LG_MONTHS = ["Janwaliyo", "Febwaliyo", "Marisi", "Apuli", "Maayi", "Juuni", "Julaayi", "Agusito", "Sebuttemba", "Okitobba", "Novemba", "Desemba"];
const LG_DAYS = ["Ssabbiiti", "Bbalaza", "Lwakubiri", "Lwakusatu", "Lwakuna", "Lwakutaano", "Lwamukaaga"];

/**
 * A date in the current language. Browsers have no Luganda month or day
 * names, so they are filled in here; the layout follows English.
 */
export function formatDate(d: Date, opts: Intl.DateTimeFormatOptions): string {
  if (current !== "lg") return d.toLocaleDateString(undefined, opts);
  const parts = new Intl.DateTimeFormat("en-GB", opts).formatToParts(d);
  const utc = opts.timeZone === "UTC";
  const month = utc ? d.getUTCMonth() : d.getMonth();
  const day = utc ? d.getUTCDay() : d.getDay();
  return parts
    .map((p) => {
      if (p.type === "month" && opts.month && opts.month !== "numeric" && opts.month !== "2-digit") {
        const name = LG_MONTHS[month];
        return opts.month === "long" ? name : name.slice(0, 3);
      }
      if (p.type === "weekday") return opts.weekday === "long" ? LG_DAYS[day] : LG_DAYS[day].slice(0, 4);
      return p.value;
    })
    .join("");
}
