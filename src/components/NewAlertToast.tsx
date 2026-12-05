import { useCallback, useEffect, useState } from "react";
import { BellIcon } from "./icons";

/** What the toast shows: one notification, or a count of several. */
export type ToastData = { key: number; count: number; title: string; body: string; urgent: boolean; viewLabel: string };

const SHOW_MS = 8000;

/**
 * Pops up when a new notification arrives while the app is open (from
 * Realtime, not polling). Sits bottom
 * right on a computer and above the tab bar on a phone. Stays while the
 * pointer or keyboard focus is on it, then hides after 8 seconds. Screen
 * readers hear it through the app's polite live region (AppLayout).
 */
export default function NewAlertToast({
  toast,
  onView,
  onDismiss,
}: {
  toast: ToastData | null;
  onView: (t: ToastData) => void;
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
    <div className="phone-above-tabbar pointer-events-none fixed inset-x-4 z-[1000] flex justify-end md:bottom-6 md:right-6 md:left-auto">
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
            {toast.urgent && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-laterite-600 ring-2 ring-ink dark:ring-night-800 md:ring-white md:dark:ring-night-900" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white md:text-ink md:dark:text-parchment">
              {toast.title}
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-white/75 md:text-ink/70 md:dark:text-parchment/70">
              {toast.body}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => onView(toast)}
                className="h-11 rounded-full bg-lime px-4 text-sm text-ink hover:bg-lime/90 max-md:dark:bg-growth-500 max-md:dark:text-night-950 md:h-8 md:rounded-md md:bg-growth-600 md:px-3 md:text-xs md:text-white md:hover:bg-growth-700 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-growth-600"
              >
                {toast.viewLabel}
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
