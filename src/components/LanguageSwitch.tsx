import { LANGS, setLang, useLang } from "../i18n";

/**
 * English / Luganda, on the first screens (welcome, log in, sign up), so a
 * farmer who doesn't read English can switch before anything else. Each
 * choice is written in its own language.
 */
export default function LanguageSwitch({ onDark = false, compact = false, className = "" }: { onDark?: boolean; compact?: boolean; className?: string }) {
  const lang = useLang();
  if (compact) {
    // One button that switches to the other language, named in that language: fits a crowded header.
    const other = LANGS.find((l) => l.id !== lang)!;
    return (
      <button
        type="button"
        onClick={() => setLang(other.id)}
        lang={other.id}
        aria-label={`${other.label} (Language / Olulimi)`}
        className={`inline-flex h-11 items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold text-growth-700 hover:bg-canopy-900/5 dark:text-growth-500 dark:hover:bg-white/5 ${className}`}
      >
        {other.label}
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-label="Language / Olulimi" className={`inline-flex rounded-full p-1 ${onDark ? "bg-white/15" : "bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/10"} ${className}`}>
      {LANGS.map((l) => {
        const on = lang === l.id;
        return (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={on}
            lang={l.id}
            onClick={() => setLang(l.id)}
            className={`min-h-11 rounded-full px-4 text-sm font-semibold transition-colors md:min-h-9 ${
              on
                ? "bg-growth-600 text-white"
                : onDark
                  ? "text-white/85 hover:bg-white/10"
                  : "text-ink/75 hover:bg-parchment dark:text-parchment/75 dark:hover:bg-white/5"
            }`}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}
