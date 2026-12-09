import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import type { LayoutContext } from "../components/AppLayout";
import AlertsView from "../components/AlertsView";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useWeedAdvisories } from "../hooks/useWeedAdvisories";
import LoadError from "../components/LoadError";
import EmptyState from "../components/EmptyState";
import SearchFilterBar from "../components/SearchFilterBar";
import Tour from "../components/Tour";
import { BellIcon, MoreIcon, SearchIcon, SettingsIcon } from "../components/icons";
import { useNotificationActions, useNotificationHistory, useUnreadNotifications } from "../hooks/useNotifications";
import type { NotificationItem } from "../lib/api/notifications";
import { FILTERS, groupByDay, TYPE_STYLE, type NotificationFilter } from "../lib/notificationText";
import { timeAgo } from "../lib/alertText";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Notifications, the one inbox behind the bell tab. At the top, the alerts
 * and weed notes waiting for an answer (answered right here). Under them,
 * everything Growell has told the farmer, newest first, grouped by day.
 * A search icon and a filter menu narrow it down. Picking "Alerts" shows
 * every alert, open and answered, with the counts and breakdown, and lets
 * the farmer pick one field. /alerts links land here. Tapping one marks
 * it read and opens it. Each has a menu (mark read or unread, archive);
 * on phones a swipe to the left archives too. More load as the farmer
 * scrolls. Archived ones are one tap away and can be put back.
 */
export default function NotificationsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS.find((f) => f.id === params.get("show"))?.id ?? "all") as NotificationFilter;
  const archived = params.get("archived") === "1";
  const fieldFilter = params.get("field");
  const targetAlert = params.get("alert");
  const showAlerts = filter === "alerts" && !archived;
  const { fields } = useOutletContext<LayoutContext>();
  const { alerts } = useAllFieldAlerts();
  const { advisories } = useWeedAdvisories();
  const toAnswer = alerts.filter((a) => a.status === "open").length + advisories.filter((a) => a.answer === null).length;
  // Only fields that have alerts are offered, so there are no dead ends.
  const fieldsWithAlerts = fields.filter((f) => alerts.some((a) => a.field_id === f.id) || advisories.some((a) => a.field_id === f.id));
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const h = useNotificationHistory(filter, archived, debounced);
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

  const setQuery = (next: { show?: NotificationFilter; archived?: boolean; field?: string | null }) => {
    const show = next.show ?? filter;
    const arch = next.archived ?? archived;
    const field = next.field !== undefined ? next.field : fieldFilter;
    const q: Record<string, string> = {};
    if (show !== "all") q.show = show;
    if (arch) q.archived = "1";
    // The field choice only applies to alerts; a link's ?alert= is dropped once the farmer changes the view.
    if (show === "alerts" && field) q.field = field;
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
      <h1 className="mb-4 hidden font-display text-2xl font-semibold tracking-tight text-ink dark:text-parchment md:block">Notifications</h1>

      <SearchFilterBar
        status={
          archived
            ? "Archived"
            : showAlerts
              ? "Alerts"
              : search.trim()
                ? h.loading
                  ? "Searching…"
                  : `${visible.length}${h.hasMore ? "+" : ""} found`
                : toAnswer > 0
                  ? `${toAnswer} to answer`
                  : unread > 0
                    ? `${unread} unread`
                    : "All caught up"
        }
        query={search}
        onQuery={setSearch}
        searchLabel="Search notifications"
        filterLabel="Filter notifications"
        groups={[
          { title: "Show", value: filter, defaultValue: "all", onChange: (id) => setQuery({ show: id as NotificationFilter, field: null }), items: FILTERS.map((f) => ({ id: f.id, label: f.label })) },
          ...(showAlerts && fieldsWithAlerts.length > 1
            ? [
                {
                  title: "Field",
                  value: fieldFilter ?? "any",
                  defaultValue: "any",
                  onChange: (id: string) => setQuery({ field: id === "any" ? null : id }),
                  items: [{ id: "any", label: "All fields" }, ...fieldsWithAlerts.map((f) => ({ id: f.id, label: f.field_name }))],
                },
              ]
            : []),
          ...(missing
            ? []
            : [
                {
                  title: "Folder",
                  value: archived ? "archived" : "inbox",
                  defaultValue: "inbox",
                  onChange: (id: string) => setQuery({ archived: id === "archived" }),
                  items: [
                    { id: "inbox", label: "Notifications" },
                    { id: "archived", label: "Archived" },
                  ],
                },
              ]),
        ]}
      />

      <Tour
        id="notifications"
        ready={toAnswer > 0}
        steps={[
          { target: "answer", title: "Answer here", body: "Say what you found in the field. Growell learns which drops are real problems where you farm." },
          { target: "find", title: "Find anything", body: "Search every notification, or use the filter to see only alerts, reports or field updates." },
        ]}
      />

      {filter === "all" && !archived && (
        <AlertsView mode="toAnswer" fieldFilter={null} targetAlert={targetAlert} search={search} onShowAll={() => setSearch("")} />
      )}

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

      {showAlerts ? (
        <AlertsView mode="all" fieldFilter={fieldFilter} targetAlert={targetAlert} search={search} onShowAll={() => { setSearch(""); setQuery({ field: null }); }} />
      ) : h.loading ? (
        <ul className="space-y-2" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="h-20 animate-pulse rounded-card bg-white dark:bg-night-900 md:rounded-xl" />
          ))}
        </ul>
      ) : h.error ? (
        <LoadError what="your notifications" onRetry={async () => void (await h.refetch())} />
      ) : visible.length === 0 && filter === "all" && !archived && !debounced.trim() && toAnswer > 0 ? null : visible.length === 0 ? (
        <EmptyState
          card
          icon={debounced.trim() ? <SearchIcon size={24} /> : <BellIcon size={24} />}
          tone={debounced.trim() || archived ? "neutral" : "growth"}
          title={
            debounced.trim()
              ? "Nothing matches"
              : archived
                ? "Nothing archived"
                : filter === "all"
                  ? "No notifications yet"
                  : `No ${FILTERS.find((f) => f.id === filter)!.label.toLowerCase()} yet`
          }
          hint={
            debounced.trim()
              ? `Nothing has "${debounced.trim()}" in it. Try another word.`
              : archived
                ? "Notifications you archive move here."
                : "Growell checks your fields every day. Alerts, reports and reminders will show up here."
          }
          action={
            filter !== "all" || archived || debounced.trim()
              ? {
                  label: "Show all notifications",
                  onClick: () => {
                    setSearch("");
                    setQuery({ show: "all", archived: false });
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {groups.map((g, gi) => (
            <section key={g.group} aria-labelledby={`group-${g.group}`}>
              <div className="mb-2 flex h-6 items-center justify-between gap-3">
                <h2 id={`group-${g.group}`} className="text-sm font-semibold text-ink/70 dark:text-parchment/70">
                  {g.group}
                </h2>
                {gi === 0 && !archived && !debounced.trim() && unread > 0 && (
                  <button
                    onClick={() => markAll.mutate(missing ? h.items.filter((n) => !n.read_at) : [])}
                    className="-my-3 -mr-3 h-11 rounded-full px-3 text-sm font-semibold text-growth-700 hover:bg-growth-50 dark:text-growth-500 dark:hover:bg-white/5"
                  >
                    Mark all as read
                  </button>
                )}
              </div>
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

      <div className="mt-6 flex justify-center">
        <Link
          to="/settings/notifications"
          className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium text-ink/70 hover:bg-white hover:text-ink dark:text-parchment/70 dark:hover:bg-white/5 dark:hover:text-parchment"
        >
          <SettingsIcon size={16} />
          Notification settings
        </Link>
      </div>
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
