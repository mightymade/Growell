import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNotificationActions, useNotificationFeed } from "../hooks/useNotifications";
import type { NotificationItem } from "../lib/api/notifications";
import { TYPE_STYLE } from "../lib/notificationText";
import { timeAgo } from "../lib/alertText";
import { BellIcon, CheckIcon } from "./icons";
import { t } from "../i18n";

/**
 * The bell and its panel: today's notifications. The badge shows how many
 * arrived today (9+ above nine): red while any of them is unread, grey once
 * all are read. The panel lists today's with type icons, unread dots and
 * how long ago; tapping one marks it read and opens it. "See all" opens the
 * full history on the Notifications page.
 *
 * Keyboard: Enter or Space opens, Escape closes and returns focus to the
 * bell, Tab moves through the items. Clicking outside also closes it.
 */
export default function NotificationBell({ tone = "light" }: { tone?: "light" | "onDark" | "round" }) {
  const navigate = useNavigate();
  const { items, loading } = useNotificationFeed();
  const todayCount = items.length;
  const unreadCount = items.filter((n) => !n.read_at).length;
  const { markRead } = useNotificationActions();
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
        data-tour="bell"
        ref={bellRef}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        // The label starts with what the badge shows ("9+"), then the exact numbers.
        aria-label={
          todayCount > 0
            ? `${t("nav.notifications")}, ${todayCount > 9 ? t("bell.today9", { n: todayCount }) : t("bell.today", { n: todayCount })}${unreadCount > 0 ? `, ${t("notif.unread", { n: unreadCount })}` : ""}`
            : t("nav.notifications")
        }
        className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-growth-600 ${bellClass}`}
      >
        <BellIcon size={tone === "round" ? 20 : 18} />
        {todayCount > 0 && (
          <span
            aria-hidden
            className={`absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold leading-none tabular-nums ring-2 ring-white dark:ring-night-900 ${
              unreadCount > 0 ? "bg-laterite-700 text-white" : "bg-ink/15 text-ink dark:bg-white/20 dark:text-parchment"
            }`}
          >
            {todayCount > 9 ? "9+" : todayCount}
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
                {t("bell.todayTitle")}
              </h2>
              <p className="text-xs text-ink/65 dark:text-parchment/65">
                {todayCount === 0
                  ? t("bell.noneToday")
                  : `${todayCount === 1 ? t("bell.one") : t("bell.many", { n: todayCount })}${unreadCount > 0 ? `, ${t("notif.unread", { n: unreadCount })}` : ""}`}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                onClick={() => markRead.mutate(items.filter((n) => !n.read_at))}
                className="-mr-2 h-11 rounded-full px-3 text-sm font-semibold text-growth-700 md:mr-0 md:h-8 md:rounded-md md:px-2 md:text-xs md:font-medium hover:bg-growth-50 dark:text-growth-500 dark:hover:bg-white/5"
              >
                {t("notif.markAll")}
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-3 p-4" aria-label={t("notif.loading")}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-parchment dark:bg-white/5" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-growth-100 text-growth-700">
                <CheckIcon size={20} />
              </span>
              <p className="text-sm font-semibold text-ink dark:text-parchment">{t("bell.nothing")}</p>
              <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">{t("bell.earlier")}</p>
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
                          {style.name}. {isUnread ? `${t("notif.unreadOne")}.` : ""}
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
              {t("bell.seeAll")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
