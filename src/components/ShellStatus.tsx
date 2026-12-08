import { useEffect, useRef, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { CloseIcon, WifiIcon, WifiOffIcon } from "./icons";

/**
 * A thin bar along the top edge while data refreshes in the background.
 * The content already on screen stays put; this just says "updating".
 * Waits 300ms so quick refreshes never show it.
 */
export function RefreshBar() {
  const fetching = useIsFetching() > 0;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!fetching) {
      setShow(false);
      return;
    }
    const t = setTimeout(() => setShow(true), 300);
    return () => clearTimeout(t);
  }, [fetching]);
  return (
    <div
      className={`pointer-events-none fixed inset-x-0 top-0 z-[1200] h-0.5 overflow-hidden transition-opacity duration-pop ${show ? "opacity-100" : "opacity-0"}`}
      // Visual only: pages announce their own loading state (LoadingRegion).
      aria-hidden
    >
      <div className="m-progress h-full w-1/2 bg-growth-500" />
    </div>
  );
}

/**
 * Connection notices, as a small floating card near the top of the screen:
 * "You're offline" stays while there is no connection (it can be closed,
 * and comes back if the connection drops again); "Back online" shows for
 * three seconds after reconnecting. Announced to screen readers.
 */
export function OfflineBanner() {
  const online = useOnlineStatus();
  const [backOnline, setBackOnline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const wasOffline = useRef(!online);

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      setBackOnline(false);
      setDismissed(false);
      return;
    }
    if (!wasOffline.current) return;
    wasOffline.current = false;
    setBackOnline(true);
    const t = setTimeout(() => setBackOnline(false), 3000);
    return () => clearTimeout(t);
  }, [online]);

  const show = (!online && !dismissed) || backOnline;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-top)+var(--mtop)+8px)] z-[1100] flex justify-center md:inset-x-auto md:left-1/2 md:top-6 md:w-[400px] md:-translate-x-1/2"
    >
      {show && (
        <div
          role="status"
          className="m-drop pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-ink py-3 pl-3 pr-2 text-white shadow-e2 dark:bg-night-800 dark:ring-1 dark:ring-white/10"
        >
          <span
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${online ? "bg-growth-500/20 text-[#7EE0A6]" : "bg-laterite-600/25 text-[#F2A982]"}`}
            aria-hidden
          >
            {online ? <WifiIcon size={20} /> : <WifiOffIcon size={20} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{online ? "Back online" : "You're offline"}</span>
            <span className="block text-xs text-white/70">
              {online ? "Everything is up to date again." : "Showing your last saved data. Changes need a connection."}
            </span>
          </span>
          {!online && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Close"
              className="-my-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            >
              <CloseIcon size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
