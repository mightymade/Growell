import type { ReactNode } from "react";
import { useTip } from "../hooks/useTips";
import { LightbulbIcon } from "./icons";

/**
 * A one-time tip for new users, shown where it helps: a lightbulb, a short
 * title with "Got it" beside it, and a line or two. Once dismissed it is
 * gone for good (Settings, Appearance can bring tips back). Quiet by
 * design: it sits in the page flow instead of covering anything.
 */
export default function Tip({ id, title, children, className = "" }: { id: string; title: string; children: ReactNode; className?: string }) {
  const { show, dismiss } = useTip(id);
  if (!show) return null;
  return (
    <aside aria-label={`Tip: ${title}`} className={`m-in flex gap-3 rounded-card bg-tint-sky py-3 pl-3 pr-2 dark:bg-sky-700/20 md:rounded-xl ${className}`}>
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/80 text-sky-700 dark:bg-white/10 dark:text-[#A9CBE0]" aria-hidden>
        <LightbulbIcon size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="py-1.5 text-sm font-semibold text-ink dark:text-parchment">{title}</p>
          <button
            type="button"
            onClick={dismiss}
            className="-my-1 h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-sky-700 hover:bg-white/60 dark:text-[#A9CBE0] dark:hover:bg-white/5 md:h-8"
          >
            Got it
          </button>
        </div>
        <p className="pr-2 text-sm leading-5 text-ink/75 dark:text-parchment/75">{children}</p>
      </div>
    </aside>
  );
}
