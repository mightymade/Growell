import LoadError from "../components/LoadError";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useMarkAlertsViewed } from "../hooks/useMarkAlertsViewed";
import type { LayoutContext } from "../components/AppLayout";
import AlertCard from "../components/AlertCard";
import AlertBreakdownDonut from "../components/AlertBreakdownDonut";
import { BellIcon } from "../components/icons";
import { AlertsSkeleton } from "../components/Skeleton";
import WeedAdvisoryCard from "../components/WeedAdvisoryCard";
import { useWeedAdvisories } from "../hooks/useWeedAdvisories";
import { markWeedAdvisoriesSeen } from "../lib/api/weeds";

/**
 * Every alert from every field, in one place. This is where the farmer
 * reads what was detected, its likely cause and what to do, and answers
 * whether it was right. Filter by field with the chips at the top; a
 * field page links here already filtered to that field (?field=<id>).
 *
 * Opening the page marks the alerts it shows as read, which clears the red
 * counts. They still carry a "New" label for the rest of this visit, so
 * the farmer can tell what just arrived. A notification links here with
 * ?alert=<id>, which scrolls to that alert and outlines it.
 */
export default function AlertsPage() {
  const navigate = useNavigate();
  const { fields } = useOutletContext<LayoutContext>();
  const { alerts, loading, error: alertsError, refetch: refetchAlerts } = useAllFieldAlerts();
  const [params, setParams] = useSearchParams();
  const fieldFilter = params.get("field");
  const targetAlert = params.get("alert");
  const markViewed = useMarkAlertsViewed();
  // Alerts that were unread when they first appeared on this visit.
  const [newThisVisit, setNewThisVisit] = useState<Set<string>>(() => new Set());
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const marking = useRef(false);
  // Possible-weeds notes (Part D). They load on their own: if they fail,
  // the drop alerts still show.
  const { advisories } = useWeedAdvisories();
  const markingWeeds = useRef(false);

  const shown = useMemo(
    () => (fieldFilter ? alerts.filter((a) => a.field_id === fieldFilter) : alerts),
    [alerts, fieldFilter],
  );
  const open = shown.filter((a) => a.status === "open");
  const past = shown.filter((a) => a.status !== "open");
  const shownWeeds = useMemo(
    () => (fieldFilter ? advisories.filter((a) => a.field_id === fieldFilter) : advisories),
    [advisories, fieldFilter],
  );
  const weedsToAnswer = shownWeeds.filter((a) => a.answer === null);
  const weedsAnswered = shownWeeds.filter((a) => a.answer !== null);
  const filterName = fields.find((f) => f.id === fieldFilter)?.field_name;

  // Mark what is on screen as read, once per batch. Runs again if a new
  // alert arrives while the page is open.
  useEffect(() => {
    if (loading || marking.current) return;
    const unread = shown.filter((a) => !a.viewed).map((a) => a.id);
    if (unread.length === 0) return;
    setNewThisVisit((prev) => new Set([...prev, ...unread]));
    marking.current = true;
    markViewed.mutate(unread, { onSettled: () => (marking.current = false) });
  }, [loading, shown, markViewed]);

  useEffect(() => {
    if (markingWeeds.current) return;
    const unread = shownWeeds.filter((a) => !a.viewed).map((a) => a.id);
    if (unread.length === 0) return;
    setNewThisVisit((prev) => new Set([...prev, ...unread]));
    markingWeeds.current = true;
    markWeedAdvisoriesSeen(unread)
      .catch(() => undefined)
      .finally(() => (markingWeeds.current = false));
  }, [shownWeeds]);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(null), 4000);
    return () => clearTimeout(t);
  }, [savedNotice]);

  // Only fields that have alerts get a chip, so there are no dead ends.
  const fieldsWithAlerts = fields.filter((f) => alerts.some((a) => a.field_id === f.id) || advisories.some((a) => a.field_id === f.id));

  if (loading) return <AlertsSkeleton />;
  // A failed load must never look like "no alerts".
  if (alertsError) return <LoadError what="your alerts" onRetry={refetchAlerts} />;

  const setFilter = (id: string | null) => {
    if (id) setParams({ field: id }, { replace: true }); // also drops ?alert
    else setParams({}, { replace: true });
  };

  return (
    <div>
      <header className="mb-5">
        <h1 className="hidden font-display text-2xl font-semibold tracking-tight text-ink dark:text-parchment md:block">Alerts</h1>
        <p className="-mt-1 text-sm text-ink/65 dark:text-parchment/65 md:mt-1 md:text-ink/70">
          {open.length > 0
            ? `${open.length} alert${open.length === 1 ? "" : "s"} waiting for your answer${filterName ? ` on ${filterName}` : ""}.`
            : `Nothing waiting for your answer${filterName ? ` on ${filterName}` : ""}.`}
          {weedsToAnswer.length > 0 && ` ${weedsToAnswer.length} field${weedsToAnswer.length === 1 ? "" : "s"} worth a look for weeds.`}
        </p>
      </header>

      {fieldsWithAlerts.length > 1 && (
        // Phones: one sideways-scrolling row of chips, with a fade at the
        // right edge when more continue. Computers: chips wrap as before.
        <div className="relative mb-5">
        <div
          className="-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
          role="group"
          aria-label="Filter by field"
        >
          {[{ id: null as string | null, name: "All fields" }, ...fieldsWithAlerts.map((f) => ({ id: f.id, name: f.field_name }))].map(
            (opt) => {
              const active = (opt.id ?? null) === (fieldFilter ?? null);
              return (
                <button
                  key={opt.id ?? "all"}
                  onClick={() => setFilter(opt.id)}
                  aria-pressed={active}
                  className={`h-11 shrink-0 snap-start rounded-full px-4 text-sm font-semibold transition active:scale-[0.98] md:h-auto md:px-3 md:py-2 md:font-normal ${
                    active
                      ? "bg-ink text-white dark:bg-parchment dark:text-ink"
                      : "bg-white text-ink/75 ring-1 ring-line hover:text-ink dark:bg-night-900 dark:text-parchment/75 dark:ring-white/10 dark:hover:text-parchment md:ring-0"
                  }`}
                >
                  {opt.name}
                </button>
              );
            },
          )}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 -right-5 w-8 bg-gradient-to-l from-parchment to-transparent dark:from-night-950 md:hidden" />
        </div>
      )}

      <p role="status" className={savedNotice ? "m-in mb-4 rounded-2xl bg-tint-mint px-4 py-3 text-sm font-medium text-growth-700 md:rounded-lg md:bg-growth-50" : "sr-only"}>
        {savedNotice ?? ""}
      </p>

      {shown.length === 0 && shownWeeds.length === 0 ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-card md:rounded-xl bg-white p-10 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:border md:border-dashed md:border-canopy-900/20 md:ring-0 md:dark:border-white/20">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-tint-mint text-growth-700">
            <BellIcon size={26} />
          </span>
          <p className="mb-1 font-display font-semibold text-ink dark:text-parchment">No alerts{filterName ? ` for ${filterName}` : ""}</p>
          <p className="max-w-sm text-sm text-ink/70 dark:text-parchment/70">
            Growell raises an alert when a field's crop health drops well below its own usual level.
          </p>
          {fieldFilter && (
            <button onClick={() => setFilter(null)} className="mt-4 h-11 rounded-lg px-4 text-sm font-medium text-growth-700 active:bg-growth-50 dark:text-growth-500 md:h-auto md:px-0">
              Show all fields
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Phones: the counts in one short row instead of the donut. */}
          <dl className="grid grid-cols-3 gap-2 md:hidden">
            {[
              { label: "To answer", value: open.length, tile: "bg-tint-peach", tone: open.length > 0 ? "text-laterite-700" : "text-ink dark:text-parchment" },
              { label: "Answered", value: past.length, tile: "bg-tint-mint", tone: "text-growth-700" },
              { label: "Total", value: shown.length, tile: "bg-white ring-1 ring-line dark:bg-night-900 dark:ring-white/5", tone: "text-ink dark:text-parchment" },
            ].map((c) => (
              <div key={c.label} className={`flex flex-col-reverse rounded-[20px] px-3 py-3 ${c.tile}`}>
                <dt className="text-xs font-semibold text-ink/70 dark:text-parchment/70">{c.label}</dt>
                <dd className={`font-display text-[28px] font-extrabold leading-8 tabular-nums ${c.tone}`}>{c.value}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-4 lg:col-span-2">
            {open.length > 0 && (
              <section className="space-y-3 md:space-y-0 md:rounded-xl md:bg-white md:p-5 md:shadow-e1 md:dark:bg-night-900">
                <h2 className="mb-1 font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:mb-4 md:text-sm md:font-semibold">
                  Waiting for your answer ({open.length})
                </h2>
                {open.map((a) => (
                  <AlertCard
                    key={a.id}
                    alert={a}
                    isNew={newThisVisit.has(a.id)}
                    highlighted={a.id === targetAlert}
                    onOpenField={() => navigate(`/fields/${a.field_id}`)}
                    onAnswered={() => setSavedNotice(`Answer saved for ${a.field_name}. Thank you, this helps Growell get more accurate.`)}
                  />
                ))}
              </section>
            )}
            {weedsToAnswer.length > 0 && (
              <section className="space-y-3 md:rounded-xl md:bg-white md:p-5 md:shadow-e1 md:dark:bg-night-900">
                <h2 className="mb-1 font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:mb-1 md:text-sm md:font-semibold">
                  Worth a look ({weedsToAnswer.length})
                </h2>
                <p className="text-sm text-ink/65 dark:text-parchment/65">Not a drop in health. Check when you next walk the field.</p>
                {weedsToAnswer.map((w) => (
                  <WeedAdvisoryCard
                    key={w.id}
                    advisory={w}
                    isNew={newThisVisit.has(w.id)}
                    onOpenField={() => navigate(`/fields/${w.field_id}`)}
                    onAnswered={() => setSavedNotice(`Answer saved for ${w.field_name}. Thank you, this helps Growell spot weeds better.`)}
                  />
                ))}
              </section>
            )}
            {(past.length > 0 || weedsAnswered.length > 0) && (
              <section className="space-y-3 pt-3 md:space-y-0 md:rounded-xl md:bg-white md:p-5 md:pt-5 md:shadow-e1 md:dark:bg-night-900">
                <h2 className="mb-1 font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:mb-4 md:text-sm md:font-semibold">Answered</h2>
                {past.map((a) => (
                  <AlertCard
                    key={a.id}
                    alert={a}
                    isNew={newThisVisit.has(a.id)}
                    highlighted={a.id === targetAlert}
                    onOpenField={() => navigate(`/fields/${a.field_id}`)}
                    onAnswered={() => setSavedNotice(`Answer saved for ${a.field_name}. Thank you, this helps Growell get more accurate.`)}
                  />
                ))}
                {weedsAnswered.length > 0 && <div className="space-y-3 md:mt-4 md:space-y-3">
                  {weedsAnswered.map((w) => (
                    <WeedAdvisoryCard
                      key={w.id}
                      advisory={w}
                      isNew={newThisVisit.has(w.id)}
                      onOpenField={() => navigate(`/fields/${w.field_id}`)}
                      onAnswered={() => setSavedNotice(`Answer saved for ${w.field_name}.`)}
                    />
                  ))}
                </div>}
              </section>
            )}
          </div>
          <div>
            <AlertBreakdownDonut alerts={shown} title={filterName ? `${filterName} at a glance` : "At a glance"} />
          </div>
        </div>
      )}
    </div>
  );
}
