import type { FieldAlert } from "../hooks/useAllFieldAlerts";
import { BellIcon, CheckIcon, ChevronRightIcon } from "./icons";
import { CAUSE_COLOR, CAUSE_TINT, SEVERITY_LABEL, causeLabel, timeAgo } from "../lib/alertText";

const STATUS_LABEL: Record<string, string> = { reviewed: "Confirmed", dismissed: "Not this cause" };

type Props = {
  alerts: FieldAlert[];
  openCount: number;
  onOpenAlert: (alert: FieldAlert) => void;
  onViewAll: () => void;
};

/**
 * The latest alerts across all fields: each with its likely cause in that
 * cause's colour, the field, and how long ago. When there are none, the
 * card shows a centered "all clear" instead of a line of text and empty space.
 */
export default function RecentAlertsCard({ alerts, openCount, onOpenAlert, onViewAll }: Props) {
  return (
    <section className="flex flex-col rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:shadow-e1 md:ring-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment">Recent alerts</h2>
        {openCount > 0 && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tint-peach px-3 text-xs font-semibold text-laterite-700">
            <span className="h-1.5 w-1.5 rounded-full bg-laterite-600" aria-hidden />
            {openCount} to answer
          </span>
        )}
      </div>

      {alerts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-tint-mint text-growth-700">
            <CheckIcon size={28} />
          </span>
          <p className="font-display text-base font-bold text-ink dark:text-parchment">All clear</p>
          <p className="mt-1 max-w-[16rem] text-sm text-ink/70 dark:text-parchment/70">
            Nothing needs your attention right now. Growell checks your fields every day.
          </p>
        </div>
      ) : (
        <>
          <div className="m-stagger -mx-2 mt-3">
            {alerts.map((a) => {
              const closed = a.status !== "open";
              const cause = causeLabel(a.cause_type);
              return (
                <button
                  key={a.id}
                  onClick={() => onOpenAlert(a)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left hover:bg-parchment active:bg-parchment dark:hover:bg-white/5 dark:active:bg-white/5"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                      a.cause_type ? CAUSE_TINT[a.cause_type] ?? CAUSE_TINT.natural_senescence : "bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70"
                    }`}
                    aria-hidden
                  >
                    <BellIcon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-base font-semibold text-ink dark:text-parchment">{a.field_name}</span>
                      {!a.viewed && !closed && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-laterite-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-laterite-600" aria-hidden />
                          New
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-sm text-ink/65 dark:text-parchment/65">
                      {cause && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: CAUSE_COLOR[a.cause_type ?? ""] ?? "#7A887F" }} aria-hidden />}
                      <span className="truncate">
                        {cause ?? `${SEVERITY_LABEL[a.severity]} alert`}
                        {closed ? `, ${(STATUS_LABEL[a.status] ?? a.status).toLowerCase()}` : ""}
                        {` · ${timeAgo(a.date_sent)}`}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-ink/35 dark:text-parchment/35" aria-hidden>
                    <ChevronRightIcon size={18} />
                  </span>
                </button>
              );
            })}
          </div>
          <button
            onClick={onViewAll}
            className="mt-3 h-12 rounded-full bg-parchment text-sm font-semibold text-ink hover:bg-parchment-dark active:bg-parchment-dark dark:bg-white/5 dark:text-parchment dark:hover:bg-white/10 md:mt-auto"
          >
            View all alerts
          </button>
        </>
      )}
    </section>
  );
}
