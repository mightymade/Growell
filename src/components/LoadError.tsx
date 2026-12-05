import { useState } from "react";
import { RefreshIcon } from "./icons";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

/**
 * Shown when data could not be loaded and there is no saved copy to show.
 * Without it, a failed load looked exactly like "you have no fields yet",
 * which could make a farmer think their fields were gone.
 */
export default function LoadError({
  what,
  onRetry,
  className = "",
  compact = false,
  headingLevel = 2,
}: {
  /** What failed, in plain words: "your fields", "your alerts". */
  what: string;
  onRetry: () => Promise<unknown> | void;
  className?: string;
  /** One line with a button, for a part of a page that failed while the rest loaded. */
  compact?: boolean;
  /** 1 when this card is the whole page, so the page still has a main heading. */
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const online = useOnlineStatus();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  }

  if (compact) {
    return (
      <div role="alert" className={`flex items-center gap-3 rounded-2xl bg-tint-peach px-4 py-2 text-sm text-ink dark:text-parchment md:rounded-lg ${className}`}>
        <span className="min-w-0 flex-1">Couldn't load {what}. {online ? "Try again in a moment." : "You're offline."}</span>
        <button
          type="button"
          onClick={retry}
          disabled={busy}
          className="-mr-2 flex h-11 shrink-0 items-center rounded-full px-3 font-semibold text-laterite-700 hover:underline disabled:opacity-60 md:h-9"
        >
          {busy ? "Trying..." : "Try again"}
        </button>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`rounded-card bg-white px-6 py-8 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/10 md:rounded-xl ${className}`}
    >
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-tint-peach text-laterite-700" aria-hidden>
        <RefreshIcon size={22} />
      </span>
      <Heading className="mt-4 font-display text-lg font-bold text-ink dark:text-parchment">Couldn't load {what}</Heading>
      <p className="mx-auto mt-1 max-w-xs text-sm text-ink/70 dark:text-parchment/70">
        {online
          ? "Growell could not reach the server. Your data is safe. Try again in a moment."
          : "You're offline. Your data is safe. Connect to the internet and try again."}
      </p>
      <button
        type="button"
        onClick={retry}
        disabled={busy}
        className="mx-auto mt-5 flex h-12 items-center justify-center rounded-full bg-growth-600 px-6 text-sm font-semibold text-white hover:bg-growth-700 disabled:opacity-60 md:h-10 md:rounded-lg dark:bg-growth-500 dark:text-night-950"
      >
        {busy ? "Trying again..." : "Try again"}
      </button>
    </div>
  );
}
