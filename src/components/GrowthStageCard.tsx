import { localISO } from "../lib/chartStyle";
import { BusyLabel } from "./Busy";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updatePlantedDate } from "../lib/api/fields";
import { needsOlderHistory, startBackfill } from "../lib/backfill";
import { computeGrowthStage, durationWords } from "../lib/cropStages";
import DatePicker from "./DatePicker";
import { useIsPhone } from "../hooks/useIsPhone";
import type { Field } from "../lib/types";
import { EditIcon } from "./icons";
import { formatDate, t, tw } from "../i18n";

type Props = {
  field: Field;
  onUpdated: () => void;
  /** Phones: a plain row with a progress bar, inside the field summary card. */
  compact?: boolean;
};

export default function GrowthStageCard({ field, onUpdated, compact = false }: Props) {
  const [editing, setEditing] = useState(false);
  const isPhone = useIsPhone();
  const [date, setDate] = useState("");
  const queryClient = useQueryClient();

  const mutation = useMutation<void, Error, string, { previous?: Field[]; oldDate: string | null }>({
    mutationFn: (newDate) => updatePlantedDate(field.id, newDate),
    // Optimistic: the growth bar updates from the new date immediately.
    // "fields" backs every screen that shows this field, so all of them
    // reflect the change at once; a failure restores the old list.
    onMutate: async (newDate) => {
      // Taken BEFORE the optimistic update below. Read later, the field
      // already shows the new date, so it would be compared with itself.
      const oldDate = field.planted_date ?? null;
      await queryClient.cancelQueries({ queryKey: ["fields"] });
      const previous = queryClient.getQueryData<Field[]>(["fields"]);
      queryClient.setQueryData<Field[]>(["fields"], (old) =>
        old ? old.map((f) => (f.id === field.id ? { ...f, planted_date: newDate } : f)) : old,
      );
      return { previous, oldDate };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(["fields"], context.previous);
    },
    onSuccess: (_data, newDate, context) => {
      setEditing(false);
      // Planted earlier than the history Growell has: fetch the missing part.
      if (needsOlderHistory(newDate, context?.oldDate ?? null)) startBackfill(field.id);
      onUpdated();
    },
  });

  function handleSave() {
    if (!date) return;
    mutation.mutate(date);
  }

  // Full width on phones while asking for or editing the date.
  const shell = compact ? "" : "col-span-2 rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0";

  if (!field.planted_date && !editing) {
    return (
      <div className={shell}>
        <p className="mb-1 font-display text-lg font-bold text-ink dark:text-parchment md:text-sm md:font-semibold">{t("gs.title")}</p>
        <p className="mb-3 text-sm text-ink/70 dark:text-parchment/70">{t("gs.addDate")}</p>
        <button
          onClick={() => setEditing(true)}
          className="h-11 rounded-full bg-ink px-5 text-sm font-semibold text-white active:bg-ink/85 max-md:dark:bg-parchment max-md:dark:text-night-950 md:h-auto md:rounded-lg md:bg-growth-50 md:px-3 md:py-2 md:text-xs md:text-growth-700 md:hover:bg-growth-100"
        >
          + Add planting date
        </button>
      </div>
    );
  }

  if (editing) {
    return (
      <div className={shell}>
        <p className="mb-2 font-display text-sm font-semibold text-ink dark:text-parchment">{t("gs.whenPlanted")}</p>
        <div className="flex flex-wrap gap-2 md:flex-nowrap">
          {isPhone ? (
            // The phone's own date picker.
            <input
              type="date"
              aria-label={t("gs.plantingDate")}
              value={date}
              max={localISO()}
              onChange={(e) => setDate(e.target.value)}
              className="h-12 min-w-0 basis-full rounded-2xl border border-line bg-white px-3 text-base text-ink dark:border-white/15 dark:bg-night-950 dark:text-parchment"
            />
          ) : (
            <DatePicker
              value={date}
              onChange={setDate}
              max={localISO()}
              placeholder={t("gs.selectDate")}
              className="flex-1"
            />
          )}
          <button
            onClick={handleSave}
            disabled={mutation.isPending || !date}
            className="h-12 flex-1 rounded-full bg-growth-600 px-4 text-sm font-semibold md:flex-none text-white hover:bg-growth-600/90 disabled:opacity-50 md:h-auto md:rounded-lg md:px-3 md:py-2 md:text-xs"
          >
            <BusyLabel busy={mutation.isPending} label={t("common.save")} busyLabel={t("common.saving")} />
          </button>
          <button
            onClick={() => setEditing(false)}
            disabled={mutation.isPending}
            className="h-12 flex-1 rounded-full border border-line px-4 text-sm font-medium md:flex-none md:rounded-lg text-ink/70 hover:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment/70 dark:hover:bg-white/5 md:h-auto md:px-3 md:py-2 md:text-xs"
          >
            {t("common.cancel")}
          </button>
        </div>
        {mutation.isError && <p className="mt-2 text-xs text-laterite-700">{mutation.error.message}</p>}
      </div>
    );
  }

  const stage = computeGrowthStage(field.crop_type, field.planted_date, new Date(), field.maturity_days ?? null);
  if (!stage) return null;

  const pct = stage.daysToMaturity ? Math.round(Math.min(1, Math.max(0, stage.fractionOfSeason ?? 0)) * 100) : null;
  const harvest =
    stage.daysToMaturity && field.planted_date
      ? formatDate(new Date(new Date(`${field.planted_date}T00:00:00`).getTime() + stage.daysToMaturity * 86_400_000), { month: "short" })
      : null;
  const ringColor = stage.nearingHarvest ? "#C1592D" : "#15884A";

  if (compact) {
    return (
      <div>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1">
            <span className="font-display text-lg font-extrabold text-ink dark:text-parchment">{tw(stage.stageName)}</span>
            <span className="ml-2 text-sm text-ink/65 dark:text-parchment/65">
              {pct !== null
                ? harvest
                  ? t("gs.harvestIn", { when: harvest })
                  : ""
                : stage.perennial && stage.firstHarvestDays && stage.daysSincePlanting < stage.firstHarvestDays
                  ? t("gs.firstHarvestIn", { when: durationWords(stage.firstHarvestDays - stage.daysSincePlanting) })
                  : t("gs.day", { n: stage.daysSincePlanting })}
            </span>
          </p>
          <button
            onClick={() => setEditing(true)}
            aria-label={t("gs.edit")}
            className="-my-3 -mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/60 hover:text-growth-700 active:bg-parchment dark:text-parchment/60 dark:active:bg-white/5"
          >
            <EditIcon size={16} />
          </button>
        </div>
        {pct !== null && (
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-parchment dark:bg-white/10"
            role="img"
            aria-label={t("gs.ring", { pct, day: stage.daysSincePlanting, total: stage.daysToMaturity ?? "" })}
          >
            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: ringColor }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${pct === null ? "col-span-2" : "col-span-1"} flex flex-col rounded-card bg-tint-sand p-4 text-ink dark:text-parchment md:rounded-xl md:bg-white md:shadow-e1 md:dark:bg-night-900`}
    >
      <div className="flex items-center justify-between">
        <p className="whitespace-nowrap text-sm font-semibold text-ink/70 dark:text-parchment/70">{t("gs.title")}</p>
        <button
          onClick={() => setEditing(true)}
          aria-label={t("gs.edit")}
          className="-my-3 -mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/60 hover:text-growth-700 active:bg-white/50 dark:text-parchment/60 dark:active:bg-white/5"
        >
          <EditIcon size={16} />
        </button>
      </div>
      {pct !== null ? (
        <>
          <div className="mt-2 flex flex-col items-start gap-2 md:flex-row md:items-center md:gap-3">
            {/* Season progress ring. */}
            <span className="relative h-14 w-14 shrink-0" role="img" aria-label={t("gs.ring", { pct, day: stage.daysSincePlanting, total: stage.daysToMaturity ?? "" })}>
              <svg viewBox="0 0 64 64" className="h-14 w-14 -rotate-90">
                <circle cx="32" cy="32" r="27" fill="none" strokeWidth="7" className="stroke-white/80 dark:stroke-white/10 md:stroke-parchment" />
                <circle
                  cx="32"
                  cy="32"
                  r="27"
                  fill="none"
                  strokeWidth="7"
                  strokeLinecap="round"
                  stroke={ringColor}
                  strokeDasharray={`${(pct / 100) * 169.6} 169.6`}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">{pct}%</span>
            </span>
            <span>
              <span className="block font-display text-lg font-extrabold leading-6">{tw(stage.stageName)}</span>
              {harvest && <span className="block text-sm text-ink/65 dark:text-parchment/65">{t("gs.harvestIn", { when: harvest })}</span>}
            </span>
          </div>
          {stage.nearingHarvest && <p className="sr-only">{t("gs.dipNote")}</p>}
        </>
      ) : (
        <>
          <p className="mt-1 font-display text-lg font-extrabold">{tw(stage.stageName)}</p>
          <p className="mt-1 text-sm text-ink/65 dark:text-parchment/65">
            {stage.perennial
              ? stage.firstHarvestDays && stage.daysSincePlanting < stage.firstHarvestDays
                ? t("gs.firstHarvestIn", { when: durationWords(stage.firstHarvestDays - stage.daysSincePlanting) })
                : t("gs.plantedAgo", { n: stage.daysSincePlanting })
              : t("gs.day", { n: stage.daysSincePlanting })}
          </p>
        </>
      )}
    </div>
  );
}
