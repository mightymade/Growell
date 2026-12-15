import { computeGrowthStage } from "../lib/cropStages";
import { judgeField, scoreColor } from "../lib/cropHealth";
import { cropBg, cropStyle } from "../lib/cropColor";
import type { FieldRow } from "./FieldsOverview";
import CropThumb from "./CropThumb";
import { ChevronRightIcon, ClockIcon } from "./icons";
import { t, tw } from "../i18n";

/** Status pill colours. Light tints become a soft wash in dark mode (index.css). */
const HEALTH_CHIP: Record<string, { cls: string; dot: string }> = {
  Poor: { cls: "bg-tint-peach text-laterite-700", dot: "bg-laterite-600" },
  Fair: { cls: "bg-tint-sand text-[#7A5A00] dark:text-[#E8C766]", dot: "bg-[#D99A2B]" },
  Good: { cls: "bg-tint-mint text-growth-700", dot: "bg-growth-500" },
  "Very good": { cls: "bg-tint-mint text-growth-700", dot: "bg-growth-500" },
  "Needs attention": { cls: "bg-tint-peach text-laterite-700", dot: "bg-laterite-600" },
};

export function StatusPill({ word, className = "" }: { word: string; className?: string }) {
  const s = HEALTH_CHIP[word] ?? HEALTH_CHIP.Good;
  return (
    <span className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${s.cls} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {tw(word)}
    </span>
  );
}

/**
 * One field as a phone card: a big crop photo, the name (up to two lines,
 * never cut to a few letters), crop and size, pills for growth stage and
 * health, and a thin bar showing the latest crop health. The whole card
 * opens the field.
 */
export default function FieldListRow({ row, onOpen }: { row: FieldRow; onOpen: (id: string) => void }) {
  const stage = computeGrowthStage(row.crop_type, row.planted_date, new Date(), row.maturity_days ?? null);
  // Health is judged against this crop at this point in its season.
  const health = row.latestNdvi !== null ? judgeField(row.crop_type, row.planted_date, row.lastImage, row.latestNdvi) : null;
  const word = row.openAlerts > 0 ? "Needs attention" : health ? health.word : null;
  const healthPct = health ? Math.max(4, health.score) : null;
  const stageName = stage?.stageName && stage.stageName !== "No harvest time set" ? stage.stageName : null;

  return (
    <button
      onClick={() => onOpen(row.id)}
      className="tappable flex w-full items-center gap-3 rounded-card bg-white p-3 text-left ring-1 ring-line transition-colors active:bg-parchment-dark dark:bg-night-900 dark:ring-white/5 dark:active:bg-night-800"
    >
      <CropThumb fieldId={row.id} cropType={row.crop_type} size={76} />
      <span className="min-w-0 flex-1 py-0.5">
        <span className="line-clamp-2 text-base font-semibold leading-snug text-ink dark:text-parchment">{row.field_name}</span>
        <span className="mt-0.5 line-clamp-2 text-sm text-ink/65 dark:text-parchment/65">
          <span className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-[0.05em] ${cropBg}`} style={cropStyle(row.crop_type)} aria-hidden />
          {row.crop_type ? tw(row.crop_type) : t("field.cropNotSet")}
          {row.area_hectares !== null && `, ${row.area_hectares.toFixed(2)} ha`}
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-1.5">
          {word && <StatusPill word={word} />}
          {stageName && (
            <span className="inline-flex min-h-6 items-center rounded-xl bg-parchment px-2.5 py-0.5 text-xs font-medium text-ink/75 dark:bg-white/5 dark:text-parchment/75">
              {tw(stageName)}
            </span>
          )}
          {row.openAlerts > 0 && <span className="sr-only">{t("field.openAlerts", { n: row.openAlerts })}</span>}
        </span>
        {healthPct !== null ? (
          <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-parchment-dark dark:bg-white/10" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${healthPct}%`, backgroundColor: scoreColor(health?.score ?? 0) }} />
          </span>
        ) : (
          <span className="mt-2 flex items-center gap-1 text-xs text-ink/60 dark:text-parchment/60">
            <ClockIcon size={12} />
            {t("field.noImage")}
          </span>
        )}
      </span>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-full bg-ink text-white dark:bg-white/10 dark:text-parchment"
        aria-hidden
      >
        <ChevronRightIcon size={18} />
      </span>
    </button>
  );
}
