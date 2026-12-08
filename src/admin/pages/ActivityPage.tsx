import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useIsPhone } from "../../hooks/useIsPhone";
import { adminApi, type AuditFilters } from "../api";
import { ACTION_GROUPS, describeText, actionInfo } from "../events";
import { FitEventList } from "../EventList";
import { downloadCsv, fullDate, todayStamp } from "../format";
import { EmptyState, ErrorState, InfoTip, PageArrows, PageHeader, btnGhost, card, inputClass, useUrlSearch, useUrlState } from "../ui";
import SearchFilterBar, { barIconButton } from "../../components/SearchFilterBar";
import { Skeleton, LoadingRegion } from "../../components/Skeleton";
import { CloseIcon, DownloadIcon } from "../../components/icons";

const RANGES = [
  { value: "", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "custom", label: "Custom dates" },
];


function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Turns the URL's date choice into a from/to pair the database understands. */
function rangeToDates(range: string, from: string, to: string): { from: string | null; to: string | null } {
  const today = startOfDay(new Date());
  if (range === "today") return { from: today.toISOString(), to: null };
  if (range === "7d") return { from: new Date(today.getTime() - 6 * 86_400_000).toISOString(), to: null };
  if (range === "30d") return { from: new Date(today.getTime() - 29 * 86_400_000).toISOString(), to: null };
  if (range === "custom") {
    const f = from ? new Date(`${from}T00:00:00`) : null;
    // "To" includes the whole of that day.
    const t = to ? new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000) : null;
    return { from: f ? f.toISOString() : null, to: t ? t.toISOString() : null };
  }
  return { from: null, to: null };
}

export default function ActivityPage() {
  const url = useUrlState();
  const user = url.get("user");
  const userName = url.get("uname");
  const actions = url.get("actions") ? url.get("actions").split(",") : [];
  const search = url.get("q");
  const range = url.get("range");
  const fromDay = url.get("from");
  const toDay = url.get("to");
  const dates = rangeToDates(range, fromDay, toDay);
  const filters: AuditFilters = { actor: user || null, actions, search, from: dates.from, to: dates.to };
  const anyFilter = !!(user || actions.length || search || range);
  const [text, setText] = useUrlSearch(url);
  const clearAll = () => url.set({ user: null, uname: null, actions: null, q: null, range: null, from: null, to: null });

  // Pages: each page starts right after the last event the previous page
  // showed. We remember where each page started, so Previous goes back
  // exactly. How many events a page holds depends on how many fit on screen.
  const filterKey = JSON.stringify(filters);
  const [pages, setPages] = useState<{ cursor: { time: string; id: number } | null; offset: number }[]>([{ cursor: null, offset: 0 }]);
  const [pageIndex, setPageIndex] = useState(0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setPages([{ cursor: null, offset: 0 }]);
    setPageIndex(0);
  }, [filterKey]);
  const page = pages[pageIndex] ?? pages[0];
  const isPhone = useIsPhone();

  const q = useQuery({
    queryKey: ["admin", "audit", "page", filterKey, page.cursor?.id ?? 0, page.cursor?.time ?? ""],
    queryFn: () => adminApi.audit(filters, page.cursor, isPhone ? 20 : 40),
    placeholderData: keepPreviousData,
  });
  const events = useMemo(() => q.data?.rows ?? [], [q.data]);
  const total = useQuery({ queryKey: ["admin", "audit", "count", filterKey], queryFn: () => adminApi.auditCount(filters) });
  const hasNext = shown < events.length || !!q.data?.has_more;

  function next() {
    const last = events[shown - 1];
    if (!last) return;
    setPages((ps) => [...ps.slice(0, pageIndex + 1), { cursor: { time: last.occurred_at, id: last.id }, offset: page.offset + shown }]);
    setPageIndex((i) => i + 1);
  }

  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: adminApi.overview });
  const logStarted = overview.data?.log_started ?? null;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const { rows, has_more } = await adminApi.audit(filters, null, 10000);
      downloadCsv(
        `growell-activity-${todayStamp()}.csv`,
        ["Time (UTC)", "Local time", "Action", "What happened", "User name", "User email", "Item type", "Item ID", "Item name", "Recorded by", "Details"],
        rows.map((e) => [
          e.occurred_at,
          new Date(e.occurred_at).toLocaleString("en-GB"),
          actionInfo(e.action).label,
          describeText(e),
          e.actor_name,
          e.actor_email,
          e.entity_type,
          e.entity_id,
          e.entity_name,
          e.source,
          JSON.stringify(e.details ?? {}),
        ]),
      );
      if (has_more) setExportError("Only the newest 10,000 events were exported. Narrow the filters to export the rest.");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Couldn't export. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col tall:h-full tall:min-h-0">
      <PageHeader title="Activity" description="Everything users did, and what the daily satellite check reported. Nothing here can be changed or deleted." />

      <SearchFilterBar
        status={total.data !== undefined && total.data !== null ? `${total.data.toLocaleString("en-GB")} ${total.data === 1 ? "event" : "events"}` : ""}
        query={text}
        onQuery={setText}
        searchLabel="Search by field, ID or email"
        filterLabel="Filter activity"
        onClear={clearAll}
        extra={
          <button
            type="button"
            className={barIconButton}
            onClick={exportCsv}
            disabled={exporting || events.length === 0}
            aria-label={exporting ? "Exporting" : "Export as CSV"}
            title="Export as CSV"
          >
            {exporting ? <Spinner /> : <DownloadIcon size={18} />}
          </button>
        }
        groups={[
          { title: "When", value: range, defaultValue: "", onChange: (v) => url.set({ range: v || null, from: null, to: null }), items: RANGES.map((r) => ({ id: r.value, label: r.label })) },
          ...ACTION_GROUPS.map((g) => ({
            title: g.group,
            multi: true as const,
            values: actions.filter((a) => g.actions.some((x) => x.action === a)),
            onToggle: (a: string) => {
              const next = actions.includes(a) ? actions.filter((x) => x !== a) : [...actions, a];
              url.set({ actions: next.length ? next.join(",") : null });
            },
            items: g.actions.map((a) => ({ id: a.action, label: a.label })),
          })),
        ]}
      />

      {(user || range === "custom") && (
        <div className="-mt-1 mb-4 flex shrink-0 flex-wrap items-center gap-2">
          {user && (
            <span className="inline-flex h-9 items-center gap-1 rounded-full bg-growth-50 pl-3 pr-1 text-sm font-medium text-growth-700 dark:bg-white/5 dark:text-growth-500">
              {userName || "One user"}
              <button type="button" aria-label="Show every user" onClick={() => url.set({ user: null, uname: null })} className="grid h-8 w-8 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10">
                <CloseIcon size={14} />
              </button>
            </span>
          )}
          {range === "custom" && (
            <span className="flex items-center gap-2">
              <input type="date" aria-label="From date" className={`${inputClass} !h-9 w-40 max-md:!h-11`} value={fromDay} max={toDay || undefined} onChange={(e) => url.set({ from: e.target.value })} />
              <span className="text-sm text-ink/65 dark:text-parchment/65">to</span>
              <input type="date" aria-label="To date" className={`${inputClass} !h-9 w-40 max-md:!h-11`} value={toDay} min={fromDay || undefined} onChange={(e) => url.set({ to: e.target.value })} />
            </span>
          )}
        </div>
      )}

      {exportError && (
        <p role="alert" className="mb-4 shrink-0 rounded-lg bg-laterite-50 px-3 py-2 text-sm text-laterite-700">
          {exportError}
        </p>
      )}

      {q.isError ? (
        <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <LoadingRegion label="Loading activity">
          <div className={`${card} space-y-4 p-6`}>
            <Skeleton className="h-4 w-24" />
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-8 w-8 rounded-full" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        </LoadingRegion>
      ) : events.length === 0 ? (
        <div className={card}>
          <EmptyState
            title={anyFilter ? "No activity matches these filters" : "Nothing recorded yet"}
            hint={anyFilter ? "Try a wider date range or fewer filters." : "Sign-ins, new fields, answered alerts and each daily satellite check will appear here."}
            action={
              anyFilter ? (
                <button className={btnGhost} onClick={clearAll}>
                  Clear filters
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <section aria-labelledby="activity-list-title" className={`${card} flex min-h-0 flex-col overflow-hidden tall:grow tall:basis-0 ${q.isPlaceholderData ? "opacity-60 transition-opacity" : ""}`}>
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-4 md:px-6 tall:px-4">
            <h2 id="activity-list-title" className="text-sm font-semibold text-ink/70 dark:text-parchment/70">
              Newest first
            </h2>
            <InfoTip
              align="right"
              label="About this list"
              text={
                logStarted
                  ? `Recording started on ${fullDate(logStarted)}. Earlier account and field events are reconstructed from their dates; earlier sign-ins can't be recovered. Nothing in this list can be changed or deleted.`
                  : "Nothing in this list can be changed or deleted."
              }
            />
          </div>
          <FitEventList events={events} onFit={setShown} />
          <PageArrows
            text={
              shown > 0
                ? `${(page.offset + 1).toLocaleString("en-GB")} to ${(page.offset + shown).toLocaleString("en-GB")}${
                    total.data !== undefined && total.data !== null ? ` of ${total.data.toLocaleString("en-GB")}` : ""
                  } events`
                : ""
            }
            canBack={pageIndex > 0}
            canNext={hasNext}
            busy={q.isFetching}
            onBack={() => setPageIndex((i) => Math.max(0, i - 1))}
            onNext={next}
            hideWhenSingle={pageIndex === 0 && !hasNext}
          />
        </section>
      )}
    </div>
  );
}

function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />;
}
