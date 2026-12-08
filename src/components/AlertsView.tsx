import LoadError from "./LoadError";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAllFieldAlerts } from "../hooks/useAllFieldAlerts";
import { useMarkAlertsViewed } from "../hooks/useMarkAlertsViewed";
import type { LayoutContext } from "./AppLayout";
import AlertCard from "./AlertCard";
import AlertBreakdownDonut from "./AlertBreakdownDonut";
import { BellIcon } from "./icons";
import { AlertsSkeleton } from "./Skeleton";
import WeedAdvisoryCard from "./WeedAdvisoryCard";
import { useWeedAdvisories } from "../hooks/useWeedAdvisories";
import { markWeedAdvisoriesSeen } from "../lib/api/weeds";

/**
 * Alerts inside the Notifications page.
 *
 * "toAnswer": only what is waiting for the farmer (drop alerts to answer and
 * possible-weeds notes), shown above the notification list. Nothing at all
 * when there is nothing to answer.
 * "all": every alert, open and answered, with the counts and the breakdown.
 * Shown when the farmer picks Alerts in the filter menu. Can be narrowed to
 * one field (?field=<id>); a link with ?alert=<id> scrolls to that alert
 * and outlines it.
 *
 * Opening it marks the alerts it shows as read. They keep a "New" label for
 * the rest of this visit, so the farmer can tell what just arrived.
 */
export default function AlertsView({
  mode,
  fieldFilter,
  targetAlert,
  search = "",
  onShowAll,
}: {
  mode: "toAnswer" | "all";
  fieldFilter: string | null;
  targetAlert: string | null;
  search?: string;
  onShowAll: () => void;
}) {
  const navigate = useNavigate();
  const { fields } = useOutletContext<LayoutContext>();
  const { alerts, loading, error: alertsError, refetch: refetchAlerts } = useAllFieldAlerts();
  const markViewed = useMarkAlertsViewed();
  // Alerts that were unread when they first appeared on this visit.
  const [newThisVisit, setNewThisVisit] = useState<Set<string>>(() => new Set());
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const marking = useRef(false);
  // Possible-weeds notes (Part D). They load on their own: if they fail,
  // the drop alerts still show.
  const { advisories } = useWeedAdvisories();
  const markingWeeds = useRef(false);

  const word = search.trim().toLowerCase();
  const matches = (text: string) => !word || text.toLowerCase().includes(word);
  const shown = useMemo(
    () =>
      alerts.filter(
        (a) =>
          (!fieldFilter || a.field_id === fieldFilter) &&
          (mode === "all" || a.status === "open") &&
          matches(`${a.field_name} ${a.message_text ?? ""}`),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alerts, fieldFilter, mode, word],
  );
  const open = shown.filter((a) => a.status === "open");
  const past = shown.filter((a) => a.status !== "open");
  const shownWeeds = useMemo(
    () =>
      advisories.filter(
        (a) => (!fieldFilter || a.field_id === fieldFilter) && (mode === "all" || a.answer === null) && matches(`${a.field_name} ${a.message_text ?? ""}`),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [advisories, fieldFilter, mode, word],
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

  const notice = (
    <p role="status" className={savedNotice ? "m-in mb-4 rounded-2xl bg-tint-mint px-4 py-3 text-sm font-medium text-growth-700 md:rounded-lg md:bg-growth-50" : "sr-only"}>
      {savedNotice ?? ""}
    </p>
  );

  if (loading) return mode === "all" ? <AlertsSkeleton /> : null;
  // A failed load must never look like "no alerts".
  if (alertsError) return <div className="mb-6"><LoadError what="your alerts" onRetry={refetchAlerts} /></div>;

  // Above the notification list: just the cards waiting for an answer.
  if (mode === "toAnswer") {
    if (open.length === 0 && weedsToAnswer.length === 0) return notice;
    return (
      <div className="mb-8 space-y-6">
        {notice}
        {open.length > 0 && (
          <section className="space-y-3 md:space-y-0 md:rounded-xl md:bg-white md:p-5 md:shadow-e1 md:dark:bg-night-900" aria-labelledby="to-answer">
            <h2 id="to-answer" className="text-sm font-semibold text-ink/70 dark:text-parchment/70 md:mb-4">
              To answer ({open.length})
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
          <section className="space-y-3" aria-labelledby="worth-a-look">
            <h2 id="worth-a-look" className="text-sm font-semibold text-ink/70 dark:text-parchment/70">
              Worth a look ({weedsToAnswer.length})
            </h2>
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
      </div>
    );
  }

  return (
    <div>
      {notice}

      {shown.length === 0 && shownWeeds.length === 0 ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-card md:rounded-xl bg-white p-10 text-center ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:border md:border-dashed md:border-canopy-900/20 md:ring-0 md:dark:border-white/20">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-tint-mint text-growth-700">
            <BellIcon size={26} />
          </span>
          <p className="mb-1 font-display font-semibold text-ink dark:text-parchment">{word ? "Nothing matches" : `No alerts${filterName ? ` for ${filterName}` : ""}`}</p>
          <p className="max-w-sm text-sm text-ink/70 dark:text-parchment/70">
            Growell raises an alert when a field's crop health drops well below its own usual level.
          </p>
          {(fieldFilter || word) && (
            <button onClick={onShowAll} className="mt-4 h-11 rounded-full bg-parchment px-5 text-sm font-semibold text-ink dark:bg-white/5 dark:text-parchment">
              Show all alerts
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
