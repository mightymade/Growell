import { useSyncExternalStore } from "react";

/**
 * The app's language: English, or Luganda (a DRAFT, see docs/translations.md).
 *
 * - t("key") gives the text in the chosen language, or English when a
 *   Luganda text is missing, so nothing is ever blank.
 * - The choice is kept on this device. Changing it re-draws the app (App.tsx
 *   keys the page on it), so plain t() calls are enough: no hook per string.
 * - Only the most-used words are translated so far: navigation, greetings
 *   and the alert card. Everything else stays in English.
 *
 * To add a text: put it in EN, then (optionally) in LG. `npm run i18n:csv`
 * writes both into a sheet for a Luganda speaker to check.
 */

export { EN, LG, LANGS, type Key, type Lang } from "./i18nStrings";
import { EN, LG, type Key, type Lang } from "./i18nStrings";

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
