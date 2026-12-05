import { useCallback, useEffect, useState } from "react";
import type { AlertToast } from "../hooks/useLiveAlerts";
import { SEVERITY_DOT } from "../lib/alertText";
import { BellIcon } from "./icons";

const SHOW_MS = 8000;

/**
 * Pops up when a new alert arrives while the app is open. Sits bottom
 * right on a computer and above the tab bar on a phone. Stays while the
 * pointer or keyboard focus is on it, then hides after 8 seconds.
 * Announced politely to screen readers.
 */
export default function NewAlertToast({
  toast,
  onView,
  onDismiss,
}: {
  toast: AlertToast | null;
  onView: (t: AlertToast) => void;
  onDismiss: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Slide down and fade before going, instead of vanishing.
  const dismiss = useCallback(() => {
    setLeaving(true);
    setTimeout(() => {
      setLeaving(false);
      onDismiss();
    }, 160);
  }, [onDismiss]);

  useEffect(() => {
    if (!toast || paused) return;
    const t = setTimeout(dismiss, SHOW_MS);
    return () => clearTimeout(t);
  }, [toast, paused, dismiss]);

  return (
    <div aria-live="polite" className="phone-above-tabbar pointer-events-none fixed inset-x-4 z-[1000] flex justify-end md:bottom-6 md:right-6 md:left-auto">
      {toast && (
        <div
          key={toast.key}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          className={`${leaving ? "m-out" : "toast-in"} pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card bg-ink p-4 text-white shadow-float dark:bg-night-800 dark:ring-1 dark:ring-white/10 md:rounded-xl md:bg-white md:shadow-e2 md:ring-1 md:ring-canopy-900/10 md:dark:bg-night-900`}
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint-peach text-laterite-700 md:rounded-lg md:bg-laterite-50">
            <BellIcon size={16} />
            <span className={`absolute -right-1 -top-1 h-3 w-3 rounded-full ring-2 ring-ink dark:ring-night-800 md:ring-white md:dark:ring-night-900 ${SEVERITY_DOT[toast.first.severity]}`} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white md:text-ink md:dark:text-parchment">
              {toast.count === 1 ? `New alert on ${toast.first.field_name}` : `${toast.count} new alerts`}
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-white/75 md:text-ink/70 md:dark:text-parchment/70">
              {toast.count === 1 ? toast.first.message_text : `Including ${toast.first.field_name}. Open Alerts to see them all.`}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => onView(toast)}
                className="h-11 rounded-full bg-lime px-4 text-sm text-ink hover:bg-lime/90 max-md:dark:bg-growth-500 max-md:dark:text-night-950 md:h-8 md:rounded-md md:bg-growth-600 md:px-3 md:text-xs md:text-white md:hover:bg-growth-700 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-growth-600"
              >
                {toast.count === 1 ? "View alert" : "View alerts"}
              </button>
              <button
                onClick={dismiss}
                className="h-11 rounded-full px-4 text-sm font-medium text-white/80 hover:bg-white/10 md:h-8 md:rounded-md md:px-3 md:text-xs md:text-ink/70 md:hover:bg-parchment md:hover:text-ink md:dark:text-parchment/70 md:dark:hover:bg-white/5 md:dark:hover:text-parchment"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
