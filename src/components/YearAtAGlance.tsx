import type { Field } from "../lib/types";
import { useFarmSeason } from "../hooks/useFarmSeason";
import { KIND_LABEL, monthKinds, type SeasonKind } from "../lib/seasons";
import { KIND_SHORT, MONTHS } from "../lib/seasonUi";

/**
 * One colour per kind of month. Two greens of clearly different lightness
 * for planting and growing; harvest is amber so it is never read as an
 * alert. Every colour also has a word in the key, so colour is never the
 * only clue.
 */
const KIND_FILL: Record<SeasonKind, string> = {
  dry: "bg-ink/15 dark:bg-white/15",
  prepare: "bg-sky-600",
  plant: "bg-growth-700 dark:bg-growth-600",
  grow: "bg-growth-500 dark:bg-[#5FCB8C]",
  harvest: "bg-[#D99A2B]",
};
const ORDER: SeasonKind[] = ["prepare", "plant", "grow", "harvest", "dry"];

/**
 * The farming year as a single timeline: twelve segments coloured by what
 * each month is for, this month marked, and a short key. Fits any width
 * without scrolling. Shows nothing until there is a field to place the
 * farm in Uganda.
 */
export default function YearAtAGlance({ fields, compact = false }: { fields: Field[]; compact?: boolean }) {
  const { zone, now, phase } = useFarmSeason(fields);
  if (!phase) return null;

  const kinds = monthKinds(zone);
  const current = now.getMonth();
  const present = ORDER.filter((k) => kinds.includes(k));

  return (
    <section
      className={`${compact ? "" : "mb-7"} rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:mb-4 md:rounded-xl md:shadow-e1 md:ring-0`}
      aria-labelledby="farming-year"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="farming-year" className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:text-base md:font-semibold">
          {compact ? "This season" : "Your farming year"}
        </h2>
        <p className="text-sm font-semibold text-ink/70 dark:text-parchment/70">{KIND_LABEL[kinds[current]]}</p>
      </div>

      <ol className="mt-4 grid grid-cols-12 gap-1" aria-label="What each month is for">
        {MONTHS.map((m, i) => {
          const isNow = i === current;
          const k = kinds[i];
          return (
            <li key={m} aria-current={isNow ? "date" : undefined} aria-label={`${m}: ${KIND_LABEL[k]}${isNow ? ", this month" : ""}`} className="flex flex-col items-center gap-2">
              <span className="flex h-3 w-full items-center" aria-hidden>
                <span
                  className={`w-full rounded-full ${KIND_FILL[k]} ${isNow ? "h-3 ring-2 ring-ink ring-offset-2 ring-offset-white dark:ring-parchment dark:ring-offset-night-900" : "h-2"}`}
                />
              </span>
              <span
                aria-hidden
                className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs tabular-nums ${
                  isNow ? "bg-ink font-semibold text-white dark:bg-parchment dark:text-night-950" : "text-ink/65 dark:text-parchment/65"
                }`}
              >
                <span className="sm:hidden">{m[0]}</span>
                <span className="max-sm:hidden">{m}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink/70 dark:text-parchment/70" aria-label="Key">
        {present.map((k) => (
          <li key={k} className="flex items-center gap-2">
            <span className={`h-2 w-3 rounded-full ${KIND_FILL[k]}`} aria-hidden />
            {KIND_SHORT[k]}
          </li>
        ))}
      </ul>
    </section>
  );
}
