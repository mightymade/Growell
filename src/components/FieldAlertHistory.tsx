import { useNavigate } from "react-router-dom";
import type { AlertWithRecommendation } from "../lib/types";
import { CAUSE_COLOR, causeLabel, SEVERITY_DOT, SEVERITY_LABEL } from "../lib/alertText";
import { shortDay } from "../lib/chartStyle";
import { t } from "../i18n";

const MAX_ROWS = 4;

/**
 * Short history of one field's alerts for the field page, one line each.
 * Reading an alert in full and answering it happens on the Alerts page;
 * each entry and the link go there, already filtered to this field.
 */
export default function FieldAlertHistory({ alerts, fieldId }: { alerts: AlertWithRecommendation[]; fieldId: string }) {
  const navigate = useNavigate();
  const toAlerts = () => navigate(`/notifications?show=alerts&field=${fieldId}`);
  const open = alerts.filter((a) => a.status === "open").length;
  const shown = alerts.slice(0, MAX_ROWS);

  return (
    <div className="rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink/70 dark:text-parchment/70">{t("fd.alertHistory")}</h3>
        {alerts.length > 0 && (
          <button
            onClick={toAlerts}
            className="-my-3 -mr-3 flex h-11 items-center rounded-full px-3 text-sm font-semibold text-growth-700 hover:underline active:bg-growth-50 dark:text-growth-500 md:-my-0 md:-mr-0 md:h-auto md:px-0 md:text-xs"
          >
            See all{open > 0 ? <span className="sr-only">, {open} need your answer</span> : null}
          </button>
        )}
      </div>

      {alerts.length === 0 ? (
        <p className="mt-2 text-sm text-ink/70 dark:text-parchment/70">{t("fd.noDrops")}</p>
      ) : (
        <ul className="m-stagger -mx-2 mt-2">
          {shown.map((a) => (
            <li key={a.id}>
              <button
                onClick={() => navigate(`/notifications?show=alerts&field=${fieldId}&alert=${a.id}`)}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-parchment/60 active:bg-parchment dark:hover:bg-white/5 dark:active:bg-white/5"
              >
                {/* The dot wears the likely cause's colour; very old alerts use the severity colour. */}
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.cause_type ? "" : SEVERITY_DOT[a.severity]}`}
                  style={a.cause_type ? { backgroundColor: CAUSE_COLOR[a.cause_type] ?? CAUSE_COLOR.unknown } : undefined}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink dark:text-parchment">
                  {a.cause_type ? causeLabel(a.cause_type) : t("fd.severityDrop", { level: SEVERITY_LABEL[a.severity] })}
                </span>
                {a.status === "open" && (
                  <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-tint-peach px-2.5 text-xs font-semibold text-laterite-700">{t("home.answer")}</span>
                )}
                <span className="shrink-0 text-xs tabular-nums text-ink/65 dark:text-parchment/65">{shortDay(a.date_detected)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > MAX_ROWS && (
        <p className="mt-1 text-xs text-ink/65 dark:text-parchment/65">{t("fd.older", { n: alerts.length - MAX_ROWS })}</p>
      )}
    </div>
  );
}
