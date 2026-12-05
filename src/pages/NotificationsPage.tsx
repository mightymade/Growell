import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import LoadError from "../components/LoadError";
import { BellIcon, MoreIcon, SettingsIcon } from "../components/icons";
import { useNotificationActions, useNotificationHistory, useUnreadNotifications } from "../hooks/useNotifications";
import type { NotificationItem } from "../lib/api/notifications";
import { FILTERS, groupByDay, TYPE_STYLE, type NotificationFilter } from "../lib/notificationText";
import { timeAgo } from "../lib/alertText";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Notification history: everything Growell has told the farmer, newest
 * first, grouped by day. Filter by kind with the chips. Tapping one marks
 * it read and opens it. Each has a menu (mark read or unread, archive);
 * on phones a swipe to the left archives too. More load as the farmer
 * scrolls. Archived ones are one tap away and can be put back.
 */
export default function NotificationsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS.find((f) => f.id === params.get("show"))?.id ?? "all") as NotificationFilter;
  const archived = params.get("archived") === "1";
  const h = useNotificationHistory(filter, archived);
  const { count: unread, missing } = useUnreadNotifications();
  const { markRead, markUnread, markAll, archive } = useNotificationActions();
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  // Load the next 20 when the end of the list comes into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !h.hasMore) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !h.loadingMore) h.loadMore();
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [h.hasMore, h.loadingMore, h]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const setQuery = (next: { show?: NotificationFilter; archived?: boolean }) => {
    const show = next.show ?? filter;
    const arch = next.archived ?? archived;
    const q: Record<string, string> = {};
    if (show !== "all") q.show = show;
    if (arch) q.archived = "1";
    setParams(q, { replace: true });
  };

  const open = (n: NotificationItem) => {
    if (!n.read_at) markRead.mutate([n]);
    navigate(n.link || "/home");
  };
  const doArchive = (n: NotificationItem, value: boolean) => {
    archive.mutate({ n, archived: value });
    setNotice(
      value
        ? { text: `Archived "${n.title}".`, undo: () => archive.mutate({ n, archived: false }) }
        : { text: `Moved "${n.title}" back to your notifications.` },
    );
  };

  const visible = h.items.filter((n) => (archived ? n.archived_at : !n.archived_at));
  const groups = groupByDay(visible);

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="hidden font-display text-2xl font-semibold tracking-tight text-ink dark:text-parchment md:block">
            {archived ? "Archived notifications" : "Notifications"}
          </h1>
          <p className="-mt-1 text-sm text-ink/65 dark:text-parchment/65 md:mt-1">
            {archived ? "Notifications you archived. Put one back with its menu." : unread > 0 ? `${unread} unread.` : "You're all caught up."}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {!archived && unread > 0 && (
            <button
              onClick={() => markAll.mutate(missing ? h.items.filter((n) => !n.read_at) : [])}
              className="h-11 rounded-full px-3 text-sm font-semibold text-growth-700 hover:bg-growth-50 dark:text-growth-500 dark:hover:bg-white/5 md:h-9 md:rounded-lg"
            >
              Mark all as read
            </button>
          )}
          <Link
            to="/settings/notifications"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink/70 hover:bg-white hover:text-ink dark:text-parchment/70 dark:hover:bg-white/5 md:h-9 md:w-9 md:rounded-lg"
            aria-label="Notification settings"
            title="Notification settings"
          >
            <SettingsIcon size={18} />
          </Link>
        </div>
      </header>

      <div className="relative mb-5">
        <div
          className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Show"
        >
          {FILTERS.map((f) => {
            const active = f.id === filter;
            return (
              <button
                key={f.id}
                onClick={() => setQuery({ show: f.id })}
                aria-pressed={active}
                className={`h-11 shrink-0 snap-start rounded-full px-4 text-sm font-semibold transition active:scale-[0.98] md:h-9 md:px-3 md:font-medium ${
                  active
                    ? "bg-ink text-white dark:bg-parchment dark:text-ink"
                    : "bg-white text-ink/75 ring-1 ring-line hover:text-ink dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10 dark:hover:text-parchment"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 -right-5 w-8 bg-gradient-to-l from-parchment to-transparent dark:from-night-950 md:hidden" />
      </div>

      <p role="status" aria-live="polite" className={notice ? "m-in mb-4 flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white dark:bg-night-800" : "sr-only"}>
        <span>{notice?.text ?? ""}</span>
        {notice?.undo && (
          <button
            onClick={() => {
              notice.undo?.();
              setNotice(null);
            }}
            className="-my-2 h-11 shrink-0 rounded-full px-3 font-semibold text-lime"
          >
            Undo
          </button>
        )}
      </p>

      {h.loading ? (
        <ul className="space-y-2" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="h-20 animate-pulse rounded-card bg-white dark:bg-night-900 md:rounded-xl" />
          ))}
        </ul>
      ) : h.error ? (
        <LoadError what="your notifications" onRetry={async () => void (await h.refetch())} />
      ) : visible.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-card bg-white p-10 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-tint-mint text-growth-700">
            <BellIcon size={26} />
          </span>
          <p className="mb-1 font-display font-semibold text-ink dark:text-parchment">
            {archived ? "Nothing archived" : filter === "all" ? "No notifications yet" : `No ${FILTERS.find((f) => f.id === filter)!.label.toLowerCase()} yet`}
          </p>
          <p className="max-w-sm text-sm text-ink/70 dark:text-parchment/70">
            {archived
              ? "When you archive a notification, it moves here."
              : "Growell checks your fields every day. Alerts, weekly reports and reminders will show here."}
          </p>
          {filter !== "all" && (
            <button onClick={() => setQuery({ show: "all" })} className="mt-4 h-11 rounded-lg px-4 text-sm font-medium text-growth-700 dark:text-growth-500">
              Show all
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.group} aria-labelledby={`group-${g.group}`}>
              <h2 id={`group-${g.group}`} className="mb-2 text-sm font-semibold text-ink/70 dark:text-parchment/70">
                {g.group}
              </h2>
              <ul className="rounded-card bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:shadow-e1 md:ring-0">
                {g.items.map((n) => (
                  <Row
                    key={n.id}
                    n={n}
                    canArchive={!missing}
                    onOpen={() => open(n)}
                    onToggleRead={() => (n.read_at ? markUnread.mutate(n) : markRead.mutate([n]))}
                    onArchive={(v) => doArchive(n, v)}
                  />
                ))}
              </ul>
            </section>
          ))}
          <div ref={sentinel} />
          {h.hasMore && (
            <div className="flex justify-center">
              <button
                onClick={() => h.loadMore()}
                disabled={h.loadingMore}
                className="h-11 rounded-full px-5 text-sm font-semibold text-growth-700 ring-1 ring-line hover:bg-white disabled:opacity-60 dark:text-growth-500 dark:ring-white/10 dark:hover:bg-white/5"
              >
                {h.loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </div>
      )}

      {!missing && (
        <div className="mt-6 flex justify-center">
          <button
            onClick={() => setQuery({ archived: !archived })}
            className="h-11 rounded-lg px-3 text-sm font-medium text-ink/70 underline-offset-2 hover:text-ink hover:underline dark:text-parchment/70 dark:hover:text-parchment"
          >
            {archived ? "Back to notifications" : "See archived"}
          </button>
        </div>
      )}
    </div>
  );
}

/** One notification. Tap opens it; the menu marks read or archives; swipe left archives on touch screens. */
function Row({
  n,
  canArchive,
  onOpen,
  onToggleRead,
  onArchive,
}: {
  n: NotificationItem;
  canArchive: boolean;
  onOpen: () => void;
  onToggleRead: () => void;
  onArchive: (archived: boolean) => void;
}) {
  const style = TYPE_STYLE[n.type] ?? TYPE_STYLE.system;
  const unread = !n.read_at;
  const [menu, setMenu] = useState(false);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const menuId = useId();
  const wrap = useRef<HTMLLIElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") {
          setMenu(false);
          menuButton.current?.focus();
        }
        return;
      }
      if (!wrap.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    (wrap.current?.querySelector('[role="menuitem"]') as HTMLElement | null)?.focus();
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  // Swipe to archive: touch only, and only sideways movement counts.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || !canArchive || n.archived_at) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    swiped.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (Math.abs(e.clientY - s.y) > 24 && Math.abs(x) < 24) {
      start.current = null;
      setDx(0);
      return;
    }
    if (x < -8) {
      swiped.current = true;
      setDx(Math.max(-140, x));
    }
  };
  const onPointerUp = () => {
    if (!start.current) return;
    start.current = null;
    if (dx <= -90) {
      if (!reducedMotion()) setDx(-400);
      setTimeout(() => onArchive(true), reducedMotion() ? 0 : 150);
    } else setDx(0);
  };

  return (
    <li
      ref={wrap}
      className={`relative border-b border-canopy-900/5 first:rounded-t-card last:rounded-b-card last:border-0 dark:border-white/5 md:first:rounded-t-xl md:last:rounded-b-xl ${menu ? "z-10" : ""}`}
    >
      {dx < 0 && (
        <div aria-hidden className="absolute inset-0 flex items-center justify-end rounded-[inherit] bg-sky-700 pr-5 text-sm font-semibold text-white">
          Archive
        </div>
      )}
      <div
        className={`relative flex items-start gap-1 rounded-[inherit] bg-white dark:bg-night-900 ${unread ? "md:bg-growth-50/40 md:dark:bg-white/[0.03]" : ""} ${dx === 0 ? "transition-transform motion-reduce:transition-none" : ""}`}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <button
          onClick={() => {
            if (swiped.current) return;
            onOpen();
          }}
          className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-growth-600"
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${style.tile}`} aria-hidden>
            <style.Icon size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className={`text-[15px] leading-6 text-ink dark:text-parchment md:text-sm ${unread ? "font-semibold" : "font-medium"}`}>{n.title}</span>
            </span>
            <span className="mt-0.5 block text-sm leading-5 text-ink/70 dark:text-parchment/70">{n.body}</span>
            <span className="mt-1 block text-xs text-ink/60 dark:text-parchment/60">
              {style.name}, {timeAgo(n.created_at)}
              {unread && <span className="sr-only">. Unread.</span>}
            </span>
          </span>
          {unread && <span className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full bg-laterite-600" aria-hidden />}
        </button>
        <div className="relative py-2 pr-2">
          <button
            ref={menuButton}
            onClick={() => setMenu((m) => !m)}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-controls={menuId}
            aria-label={`More for ${n.title}`}
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink/60 hover:bg-parchment hover:text-ink dark:text-parchment/60 dark:hover:bg-white/5 dark:hover:text-parchment md:h-9 md:w-9 md:rounded-lg"
          >
            <MoreIcon size={18} />
          </button>
          {menu && (
            <div id={menuId} role="menu" className="m-drop absolute right-2 top-12 z-20 w-52 overflow-hidden rounded-xl bg-white py-1 shadow-e2 ring-1 ring-canopy-900/10 dark:bg-night-800 dark:ring-white/10">
              {(canArchive || unread) && <button
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  onToggleRead();
                }}
                className="block h-11 w-full px-4 text-left text-sm text-ink hover:bg-parchment focus-visible:bg-parchment focus-visible:outline-none dark:text-parchment dark:hover:bg-white/5 dark:focus-visible:bg-white/5"
              >
                {unread ? "Mark as read" : "Mark as unread"}
              </button>}
              {canArchive && (
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    onArchive(!n.archived_at);
                  }}
                  className="block h-11 w-full px-4 text-left text-sm text-ink hover:bg-parchment focus-visible:bg-parchment focus-visible:outline-none dark:text-parchment dark:hover:bg-white/5 dark:focus-visible:bg-white/5"
                >
                  {n.archived_at ? "Move back" : "Archive"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
