import { signOutAndLog } from "../lib/api/audit";
import { useCallback, useEffect, useRef, useState } from "react";

const IDLE_LIMIT_MS = 20 * 60 * 1000; // 20 minutes
const WARNING_BEFORE_MS = 60 * 1000; // warn 60s before it happens
const ACTIVITY_EVENTS = ["mousedown", "mousemove", "keydown", "touchstart", "wheel", "scroll"] as const;
const BROADCAST_KEY = "growell_last_activity";

/**
 * Signs the farmer out after 20 minutes with no real interaction —
 * mouse, keyboard, touch or scroll, not just the tab being open. Shows a
 * 60-second warning first with a "stay signed in" option, rather than
 * logging out silently mid-task.
 *
 * Activity in ANY open tab resets the clock in all of them (via a
 * localStorage broadcast) — otherwise switching to read something in a
 * second tab would let the first one time out from under you.
 */
export function useIdleLogout() {
  const [warning, setWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const warnTimer = useRef<ReturnType<typeof setTimeout>>();
  const logoutTimer = useRef<ReturnType<typeof setTimeout>>();
  const tickTimer = useRef<ReturnType<typeof setInterval>>();
  // Wall-clock time of the last activity (any tab). Phones freeze timers
  // while locked or in the background, so the timers alone could keep a
  // farmer signed in for hours; this is checked when the app comes back.
  const lastActivity = useRef(Date.now());
  const signedOut = useRef(false);
  const signOutOnce = useCallback(() => {
    if (signedOut.current) return;
    signedOut.current = true;
    signOutAndLog("idle");
  }, []);

  const clearTimers = () => {
    clearTimeout(warnTimer.current);
    clearTimeout(logoutTimer.current);
    clearInterval(tickTimer.current);
  };

  const schedule = useCallback(() => {
    clearTimers();
    setWarning(false);
    warnTimer.current = setTimeout(() => {
      setWarning(true);
      setSecondsLeft(Math.round(WARNING_BEFORE_MS / 1000));
      tickTimer.current = setInterval(() => {
        setSecondsLeft((s) => Math.max(0, s - 1));
      }, 1000);
    }, IDLE_LIMIT_MS - WARNING_BEFORE_MS);
    logoutTimer.current = setTimeout(signOutOnce, IDLE_LIMIT_MS);
  }, [signOutOnce]);

  const recordActivity = useCallback(
    (broadcast: boolean, at = Date.now()) => {
      lastActivity.current = Math.max(lastActivity.current, at);
      schedule();
      if (broadcast) {
        try {
          localStorage.setItem(BROADCAST_KEY, String(Date.now()));
        } catch {
          // ignore — worst case, activity in another tab doesn't reset this one
        }
      }
    },
    [schedule],
  );

  useEffect(() => {
    let lastRecorded = 0;
    // Throttled: activity events fire constantly (mousemove especially) —
    // no need to reset the timer more than a few times a second.
    const handler = () => {
      const now = Date.now();
      if (now - lastRecorded < 1000) return;
      lastRecorded = now;
      recordActivity(true);
    };
    for (const evt of ACTIVITY_EVENTS) window.addEventListener(evt, handler, { passive: true });

    function onStorage(e: StorageEvent) {
      if (e.key === BROADCAST_KEY) recordActivity(false, Number(e.newValue) || Date.now());
    }
    window.addEventListener("storage", onStorage);

    // Back on screen after the phone was locked or the tab hidden: if the
    // limit has passed on the real clock, sign out now.
    function onReturn() {
      if (document.visibilityState !== "visible") return;
      let last = lastActivity.current;
      try {
        last = Math.max(last, Number(localStorage.getItem(BROADCAST_KEY)) || 0);
      } catch {
        // use this tab's own record
      }
      if (Date.now() - last >= IDLE_LIMIT_MS) signOutOnce();
    }
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);

    recordActivity(false);

    return () => {
      for (const evt of ACTIVITY_EVENTS) window.removeEventListener(evt, handler);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      clearTimers();
    };
  }, [recordActivity, signOutOnce]);

  useEffect(() => {
    if (warning && secondsLeft === 0) signOutOnce();
  }, [warning, secondsLeft, signOutOnce]);

  return {
    warning,
    secondsLeft,
    staySignedIn: () => recordActivity(true),
  };
}
