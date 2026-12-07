import { useEffect, useRef } from "react";
import type { Field } from "../lib/types";
import { useFarmSeason } from "../hooks/useFarmSeason";
import { KIND_LABEL, monthKinds, type SeasonKind } from "../lib/seasons";
import { KIND_SHORT, MONTHS } from "../lib/seasonUi";

/** The coloured dot above each month: what the month is for. */
const KIND_DOT: Record<SeasonKind, string> = {
  dry: "bg-ink/25 dark:bg-parchment/30",
  prepare: "bg-sky-600",
  plant: "bg-growth-600",
  grow: "bg-growth-500",
  harvest: "bg-laterite-600",
};

/**
 * The whole farming year as a strip of month chips, like a calendar date
 * strip: each chip names the month and what it is for, with a coloured
 * dot, and this month is the filled chip. Phones scroll it sideways and
 * start with this month in view. Shows nothing until there is a field to
 * place the farm in Uganda.
 */
export default function YearAtAGlance({ fields, compact = false }: { fields: Field[]; compact?: boolean }) {
  const { zone, now, phase } = useFarmSeason(fields);
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const current = strip?.querySelector<HTMLElement>('[aria-current="date"]');
    if (strip && current && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = Math.max(0, current.offsetLeft - strip.offsetLeft - 76);
    }
  }, [phase]);
  if (!phase) return null;

  const kinds = monthKinds(zone);

  return (
    <section className={`${compact ? "" : "mb-7"} md:mb-4 md:rounded-card md:bg-white md:p-5 md:shadow-e1 md:dark:bg-night-900`} aria-labelledby="farming-year">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="farming-year" className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">
          {compact ? "This season" : "Your farming year"}
        </h2>
        <p className="text-sm text-ink/65 dark:text-parchment/65">{KIND_LABEL[kinds[now.getMonth()]]}</p>
      </div>

      <div
        ref={stripRef}
        className="no-scrollbar -mx-5 mt-3 rounded-[22px] focus:outline-none focus-visible:ring-2 focus-visible:ring-growth-600 flex snap-x snap-mandatory scroll-px-5 gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:px-0 lg:grid lg:grid-cols-12 lg:overflow-visible"
        role="list"
        aria-label="What each month is for"
        tabIndex={0}
      >
        {MONTHS.map((m, i) => {
          const isNow = i === now.getMonth();
          const k = kinds[i];
          return (
            <div
              key={m}
              role="listitem"
              aria-current={isNow ? "date" : undefined}
              aria-label={`${m}: ${KIND_LABEL[k]}${isNow ? " (this month)" : ""}`}
              className={`flex ${compact ? "h-16 w-14" : "h-[84px] w-16"} shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[22px] text-center lg:w-auto ${
                isNow
                  ? "bg-ink text-white dark:bg-parchment dark:text-night-950"
                  : "bg-white text-ink ring-1 ring-line dark:bg-night-900 dark:text-parchment dark:ring-white/5"
              }`}
            >
              {!compact && <span className={`h-1.5 w-1.5 rounded-full ${isNow ? "bg-lime dark:bg-growth-600" : KIND_DOT[k]}`} aria-hidden />}
              <span className="text-sm font-bold leading-5">{m}</span>
              <span className={`text-xs font-medium leading-4 ${isNow ? "text-white/80 dark:text-night-950/75" : "text-ink/60 dark:text-parchment/60"}`}>
                {KIND_SHORT[k]}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
