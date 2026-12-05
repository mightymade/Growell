import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNotificationActions, useNotificationFeed, useUnreadNotifications } from "../hooks/useNotifications";
import type { NotificationItem } from "../lib/api/notifications";
import { TYPE_STYLE } from "../lib/notificationText";
import { timeAgo } from "../lib/alertText";
import { BellIcon, CheckIcon } from "./icons";

/**
 * The bell and its panel. The badge counts unread notifications of every
 * type (alerts, weed notes, reports, reminders). The panel lists the newest
 * 10 with type icons, unread dots and how long ago; tapping one marks it
 * read and opens it. "Mark all as read" clears the badge; "See all" opens
 * the notification history.
 *
 * Keyboard: Enter or Space opens, Escape closes and returns focus to the
 * bell, Tab moves through the items. Clicking outside also closes it.
 */
export default function NotificationBell({ tone = "light" }: { tone?: "light" | "onDark" | "round" }) {
  const navigate = useNavigate();
  const { items, loading, missing } = useNotificationFeed();
  const { count: unreadCount } = useUnreadNotifications();
  const { markRead, markAll } = useNotificationActions();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    headingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        bellRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  function openItem(n: NotificationItem) {
    if (!n.read_at) markRead.mutate([n]);
    setOpen(false);
    navigate(n.link || "/notifications");
  }

  const bellClass =
    tone === "round"
      ? "!h-11 !w-11 !rounded-full bg-white text-ink ring-1 ring-line dark:bg-night-900 dark:text-parchment dark:ring-white/10"
      : tone === "onDark"
      ? "text-parchment hover:bg-white/10"
      : "bg-white text-ink/70 shadow-e1 hover:text-ink dark:bg-night-900 dark:text-parchment/70 dark:hover:text-parchment";

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={bellRef}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-growth-600 ${bellClass}`}
      >
        <BellIcon size={tone === "round" ? 20 : 18} />
        {unreadCount > 0 && (
          <span
            aria-hidden
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-laterite-600 px-1 text-xs font-bold leading-none text-white ring-2 ring-white dark:ring-night-900"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-labelledby={`${panelId}-title`}
          className="m-drop fixed inset-x-4 top-[calc(var(--safe-top)+72px)] origin-top sm:origin-top-right z-[900] flex max-h-[70vh] flex-col overflow-hidden rounded-card bg-white shadow-e2 ring-1 ring-canopy-900/10 dark:bg-night-900 dark:ring-white/10 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96"
        >
          <div className="flex items-center justify-between gap-3 border-b border-canopy-900/5 px-4 py-3 dark:border-white/5">
            <div>
              <h2
                ref={headingRef}
                id={`${panelId}-title`}
                tabIndex={-1}
                className="font-display text-base font-semibold text-ink outline-none dark:text-parchment"
              >
                Notifications
              </h2>
              <p className="text-xs text-ink/65 dark:text-parchment/65">
                {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                onClick={() => markAll.mutate(missing ? items.filter((n) => !n.read_at) : [])}
                className="-mr-2 h-11 rounded-full px-3 text-sm font-semibold text-growth-700 md:mr-0 md:h-8 md:rounded-md md:px-2 md:text-xs md:font-medium hover:bg-growth-50 dark:text-growth-500 dark:hover:bg-white/5"
              >
                Mark all as read
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-3 p-4" aria-label="Loading notifications">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-parchment dark:bg-white/5" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-growth-100 text-growth-700">
                <CheckIcon size={20} />
              </span>
              <p className="text-sm font-semibold text-ink dark:text-parchment">Nothing yet</p>
              <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">
                Growell checks your fields every day. Alerts, reports and reminders will show here.
              </p>
            </div>
          ) : (
            <ul className="flex-1 overflow-y-auto py-1">
              {items.map((n) => {
                const isUnread = !n.read_at;
                const style = TYPE_STYLE[n.type] ?? TYPE_STYLE.system;
                return (
                  <li key={n.id}>
                    <button
                      onClick={() => openItem(n)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-parchment focus-visible:bg-parchment focus-visible:outline-none dark:hover:bg-white/5 dark:focus-visible:bg-white/5 ${
                        isUnread ? "bg-growth-50/60 dark:bg-white/[0.03]" : ""
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${style.tile}`} aria-hidden>
                        <style.Icon size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm text-ink dark:text-parchment ${isUnread ? "font-semibold" : "font-medium"}`}>{n.title}</span>
                          <span className="shrink-0 text-xs text-ink/65 dark:text-parchment/65">{timeAgo(n.created_at)}</span>
                        </span>
                        <span className="mt-1 line-clamp-2 text-sm text-ink/70 dark:text-parchment/70">{n.body}</span>
                        <span className="sr-only">
                          {style.name}. {isUnread ? "Unread." : ""}
                        </span>
                      </span>
                      {isUnread && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-laterite-600" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="border-t border-canopy-900/5 p-2 dark:border-white/5">
            <button
              onClick={() => {
                setOpen(false);
                navigate("/notifications");
              }}
              className="h-11 w-full rounded-full text-sm font-semibold text-growth-700 md:h-10 md:rounded-lg hover:bg-parchment dark:text-growth-500 dark:hover:bg-white/5"
            >
              See all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
