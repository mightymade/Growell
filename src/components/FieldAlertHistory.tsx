import { useNavigate } from "react-router-dom";
import type { AlertWithRecommendation } from "../lib/types";
import { CAUSE_COLOR, causeLabel, formatAlertDate, SEVERITY_DOT, SEVERITY_LABEL } from "../lib/alertText";

const MAX_ROWS = 4;

/**
 * Short history of one field's alerts for the field page, as a timeline.
 * Reading an alert in full and answering it happens on the Alerts page;
 * each entry and the link go there, already filtered to this field.
 */
export default function FieldAlertHistory({ alerts, fieldId }: { alerts: AlertWithRecommendation[]; fieldId: string }) {
  const navigate = useNavigate();
  const toAlerts = () => navigate(`/alerts?field=${fieldId}`);
  const open = alerts.filter((a) => a.status === "open").length;
  const shown = alerts.slice(0, MAX_ROWS);

  return (
    <div className="rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold tracking-tight text-ink dark:text-parchment md:text-sm">Alert history</h3>
        {alerts.length > 0 && (
          <button
            onClick={toAlerts}
            className="-my-3 -mr-3 flex h-11 items-center rounded-full px-3 text-sm font-semibold text-growth-700 hover:underline active:bg-growth-50 dark:text-growth-500 md:-my-0 md:-mr-0 md:h-auto md:px-0 md:text-xs"
          >
            {open > 0 ? `Answer ${open} in Alerts` : "Open in Alerts"}
          </button>
        )}
      </div>

      {alerts.length === 0 ? (
        <p className="mt-2 text-sm text-ink/70 dark:text-parchment/70">
          No drops detected on this field so far. Crop health is tracking its usual level.
        </p>
      ) : (
        <ol className="m-stagger mt-4">
          {shown.map((a, i) => (
            <li key={a.id} className="relative pl-7">
              {/* The line joining entries. */}
              {i < shown.length - 1 && <span className="absolute bottom-0 left-[7px] top-5 w-px bg-line dark:bg-white/10" aria-hidden />}
              {/* The dot wears the likely cause's colour; very old alerts use the severity colour. */}
              <span
                className={`absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full ring-4 ring-white dark:ring-night-900 ${a.cause_type ? "" : SEVERITY_DOT[a.severity]}`}
                style={a.cause_type ? { backgroundColor: CAUSE_COLOR[a.cause_type] ?? CAUSE_COLOR.unknown } : undefined}
                aria-hidden
              />
              <button
                onClick={() => navigate(`/alerts?field=${fieldId}&alert=${a.id}`)}
                className="-mx-2 mb-2 block w-[calc(100%+16px)] rounded-2xl px-2 pb-3 text-left hover:bg-parchment/60 active:bg-parchment dark:hover:bg-white/5 dark:active:bg-white/5"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink dark:text-parchment">{formatAlertDate(a.date_detected)}</span>
                  {a.cause_type && <span className="text-xs font-semibold text-ink/75 dark:text-parchment/75">{causeLabel(a.cause_type)}</span>}
                  <span className="text-xs text-ink/60 dark:text-parchment/60">{SEVERITY_LABEL[a.severity]}</span>
                  {a.status === "open" ? (
                    <span className="inline-flex h-6 items-center rounded-full bg-tint-peach px-2.5 text-xs font-semibold text-laterite-700">Needs your answer</span>
                  ) : (
                    <span className="inline-flex h-6 items-center rounded-full bg-tint-mint px-2.5 text-xs font-semibold text-growth-700">
                      {a.status === "reviewed" ? "You confirmed this" : "You said something else"}
                    </span>
                  )}
                </span>
                <span className="mt-1 line-clamp-2 block text-sm text-ink/75 dark:text-parchment/75">{a.message_text}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {alerts.length > MAX_ROWS && (
        <p className="mt-1 text-xs text-ink/65 dark:text-parchment/65">
          {alerts.length - MAX_ROWS} older alert{alerts.length - MAX_ROWS === 1 ? "" : "s"} on the Alerts page.
        </p>
      )}
    </div>
  );
}
