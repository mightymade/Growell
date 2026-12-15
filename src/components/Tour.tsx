import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTip } from "../hooks/useTips";
import { t } from "../i18n";

export type TourStep = {
  /** Matches a data-tour="…" attribute on the page. The first visible one is used. */
  target: string;
  title: string;
  body: string;
};

// Only one tour on screen at a time, even if two pages mount at once.
let running: string | null = null;

const PAD = 8; // room around the spotlit element
const GAP = 14; // space between the spotlight and the bubble

function findTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/**
 * Tutorial mode: a short guided tour the first time a farmer opens a page.
 * The screen dims, one part of the page is spotlit at a time, and a bubble
 * beside it explains it ("2 of 5", Back, Next, Skip). Steps whose part is
 * not on the page are left out. Finishing or skipping marks the tour as
 * seen for this account on this device; Settings can replay it.
 *
 * Keyboard: focus moves to Next on every step, Tab stays inside the
 * bubble, Escape skips. Screen readers hear it as a dialog.
 */
export default function Tour({ id, steps, ready = true }: { id: string; steps: TourStep[]; ready?: boolean }) {
  const { show, dismiss } = useTip(`tour:${id}`);
  const [active, setActive] = useState<TourStep[] | null>(null);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [bubbleH, setBubbleH] = useState(180);
  const titleId = useId();

  // Start once the page has drawn its parts (they may load a moment later).
  useEffect(() => {
    if (!show || !ready || active || (running && running !== id)) return;
    let tries = 0;
    const t = setInterval(() => {
      const present = steps.filter((s) => findTarget(s.target));
      if (present.length >= Math.min(2, steps.length) || ++tries > 30) {
        clearInterval(t);
        if (present.length > 0 && (!running || running === id)) {
          running = id;
          setActive(present);
          setI(0);
        }
      }
    }, 200);
    return () => clearInterval(t);
  }, [show, ready, active, steps, id]);

  const step = active?.[i] ?? null;

  // Bring the spotlit part into view, then follow it on scroll and resize.
  useEffect(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const live = findTarget(step.target);
        if (live) setRect(live.getBoundingClientRect());
      });
    };
    measure();
    const settle = setTimeout(measure, reduce ? 0 : 450);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(settle);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight);
  }, [step, rect]);

  useEffect(() => {
    if (step) nextRef.current?.focus({ preventScroll: true });
  }, [step]);

  const finish = useCallback(() => {
    dismiss();
    setActive(null);
    setRect(null);
    running = null;
  }, [dismiss]);

  useEffect(() => () => {
    if (running === id) running = null;
  }, [id]);

  if (!active || !step) return null;

  const dark = document.documentElement.classList.contains("dark");
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(340, vw - 32);
  const spot = rect && {
    top: rect.top - PAD,
    left: Math.max(4, rect.left - PAD),
    width: Math.min(vw - 8, rect.width + PAD * 2),
    height: rect.height + PAD * 2,
  };
  // Below the spotlight if it fits, otherwise above; never off screen.
  let top = vh / 2 - bubbleH / 2;
  let arrow: "up" | "down" | null = null;
  if (spot) {
    const below = spot.top + spot.height + GAP;
    const above = spot.top - GAP - bubbleH;
    if (below + bubbleH <= vh - 12) {
      top = below;
      arrow = "up";
    } else if (above >= 12) {
      top = above;
      arrow = "down";
    } else {
      top = Math.max(12, vh - bubbleH - 12);
    }
  }
  const centre = spot ? spot.left + spot.width / 2 : vw / 2;
  const left = Math.min(Math.max(16, centre - width / 2), vw - width - 16);
  const arrowX = Math.min(Math.max(20, centre - left), width - 20);
  const last = i === active.length - 1;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      finish();
    } else if (e.key === "Tab") {
      const buttons = [...(bubbleRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1200]" onKeyDown={onKeyDown}>
      {/* Catches taps on the page, so the tour is not left by accident. */}
      <div className="absolute inset-0" aria-hidden />
      {/* The dimmed screen with a clear window over the part being explained. */}
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-2xl transition-all duration-300 ease-out motion-reduce:transition-none"
        style={{
          ...(spot ? { top: spot.top, left: spot.left, width: spot.width, height: spot.height } : { top: vh / 2, left: vw / 2, width: 0, height: 0 }),
          // A bright outline, then the dim everywhere else. Darker in dark mode, so the lit part still stands out.
          boxShadow: dark
            ? "0 0 0 2px rgba(242, 240, 232, 0.9), 0 0 0 9999px rgba(0, 0, 0, 0.72)"
            : "0 0 0 2px rgba(255, 255, 255, 0.95), 0 0 0 9999px rgba(8, 18, 12, 0.62)",
        }}
      />
      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        key={i}
        className="m-in absolute rounded-2xl bg-white p-5 text-ink shadow-e3 dark:bg-night-800 dark:text-parchment"
        style={{ top, left, width }}
      >
        {arrow && (
          <span
            aria-hidden
            className={`absolute h-3 w-3 rotate-45 bg-white dark:bg-night-800 ${arrow === "up" ? "-top-1.5" : "-bottom-1.5"}`}
            style={{ left: arrowX - 6 }}
          />
        )}
        <p className="text-xs font-semibold uppercase tracking-wide text-growth-700 dark:text-[#7EE0A6]">
          {t("tour.count", { n: i + 1, total: active.length })}
        </p>
        <h2 id={titleId} className="mt-1 font-display text-lg font-bold tracking-tight">
          {step.title}
        </h2>
        <p className="mt-1 text-sm leading-5 text-ink/75 dark:text-parchment/75">{step.body}</p>

        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={finish} className="-ml-3 h-11 rounded-full px-3 text-sm font-medium text-ink/65 hover:text-ink dark:text-parchment/65 dark:hover:text-parchment md:h-9">
            {t("tour.skip")}
          </button>
          <span className="flex flex-1 justify-center gap-1.5" aria-hidden>
            {active.map((_, n) => (
              <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? "w-4 bg-growth-600" : "w-1.5 bg-ink/15 dark:bg-white/20"}`} />
            ))}
          </span>
          {i > 0 && (
            <button
              type="button"
              onClick={() => setI((n) => n - 1)}
              className="h-11 rounded-full px-4 text-sm font-semibold text-ink ring-1 ring-line hover:bg-parchment dark:text-parchment dark:ring-white/15 dark:hover:bg-white/5 md:h-9"
            >
              {t("common.back")}
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={() => (last ? finish() : setI((n) => n + 1))}
            className="h-11 rounded-full bg-growth-600 px-5 text-sm font-semibold text-white hover:bg-growth-700 md:h-9"
          >
            {last ? t("tour.done") : t("tour.next")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
