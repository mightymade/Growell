import type { ReactNode } from "react";

type Tone = "growth" | "sky" | "neutral";
const TONE: Record<Tone, string> = {
  growth: "bg-tint-mint text-growth-700 dark:bg-growth-500/15 dark:text-[#7EE0A6]",
  sky: "bg-sky-100 text-sky-700 dark:bg-sky-700/25 dark:text-[#A9CBE0]",
  neutral: "bg-parchment text-ink/60 dark:bg-white/5 dark:text-parchment/60",
};

/**
 * The one empty state used across Growell and its admin: a tinted icon
 * tile, a short title, one helpful line, and an optional button (with an
 * optional quieter second one). Compact on purpose: it says what is
 * missing and what to do, without a tall blank card around it.
 */
export default function EmptyState({
  icon,
  title,
  hint,
  action,
  secondary,
  tone = "growth",
  card = false,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: { label: string; onClick: () => void; icon?: ReactNode };
  secondary?: { label: string; onClick: () => void };
  tone?: Tone;
  /** Draw its own card (for pages where nothing else is around it). */
  card?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center px-6 py-12 text-center ${
        card ? "rounded-card bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:shadow-e1 md:ring-0" : ""
      }`}
    >
      <span className={`grid h-14 w-14 place-items-center rounded-2xl ${TONE[tone]}`} aria-hidden>
        {icon}
      </span>
      <p className="mt-4 font-display text-base font-semibold text-ink dark:text-parchment">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-sm leading-5 text-ink/65 dark:text-parchment/65">{hint}</p>}
      {(action || secondary) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/90 active:bg-ink/85 dark:bg-parchment dark:text-night-950 dark:hover:bg-parchment/90 md:h-10"
            >
              {action.icon}
              {action.label}
            </button>
          )}
          {secondary && (
            <button
              type="button"
              onClick={secondary.onClick}
              className="inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold text-ink/75 hover:bg-parchment dark:text-parchment/75 dark:hover:bg-white/5 md:h-10"
            >
              {secondary.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
