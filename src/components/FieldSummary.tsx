import type { Field, NdviPoint } from "../lib/types";
import { healthTrend } from "../lib/ndviColor";
import { judgeField, judgementNote } from "../lib/cropHealth";
import { shortDay } from "../lib/chartStyle";
import GrowthStageCard from "./GrowthStageCard";
import { t, tw } from "../i18n";

/**
 * Phones: the top of a field page, in one card. First how the crop is
 * (one word, which way it is going, the image date), then where it is in
 * its season (stage, harvest month, a progress bar).
 */
export default function FieldSummary({ data, field, onUpdated }: { data: NdviPoint[]; field: Field; onUpdated: () => void }) {
  const last = data[data.length - 1] ?? null;
  const prev = data[data.length - 2] ?? null;
  const judgement = last ? judgeField(field.crop_type, field.planted_date, last.capture_date, last.ndvi_value) : null;
  const word = judgement?.word ?? null;
  const note = judgement ? judgementNote(judgement, field.crop_type) : null;
  const trend = last ? healthTrend(prev?.ndvi_value, last.ndvi_value) : null;
  const poor = word === "Poor" || word === "Fair";

  return (
    <section aria-label={t("fs.now")} className="rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5">
      {last ? (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={`font-display text-[28px] font-extrabold leading-8 tracking-tight ${poor ? "text-laterite-700 dark:text-[#F2A982]" : "text-growth-700 dark:text-growth-500"}`}>
              {tw(word)}
            </p>
            <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">
              {t("fs.cropHealthOn", { date: shortDay(last.capture_date) })}
              <span className="sr-only">
                . Reading {last.ndvi_value.toFixed(2)}.{note ? ` ${note}.` : ""}
              </span>
            </p>
          </div>
          {trend && (
            <span
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold ${
                trend.label === "Steady"
                  ? "bg-parchment text-ink/70 dark:bg-white/5 dark:text-parchment/70"
                  : trend.positive
                    ? "bg-tint-mint text-growth-700"
                    : "bg-tint-peach text-laterite-700"
              }`}
            >
              <span aria-hidden>{trend.label === "Steady" ? "→" : trend.positive ? "↑" : "↓"}</span>
              {tw(trend.label)}
            </span>
          )}
        </div>
      ) : (
        <p className="font-display text-xl font-bold text-ink/65 dark:text-parchment/65">{t("fs.noImage")}</p>
      )}

      <div className="my-4 h-px bg-line dark:bg-white/10" aria-hidden />
      <GrowthStageCard field={field} onUpdated={onUpdated} compact />
    </section>
  );
}
