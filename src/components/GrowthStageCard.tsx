import { BusyLabel } from "./Busy";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updatePlantedDate } from "../lib/api/fields";
import { needsOlderHistory, startBackfill } from "../lib/backfill";
import { computeGrowthStage } from "../lib/cropStages";
import DatePicker from "./DatePicker";
import { useIsPhone } from "../hooks/useIsPhone";
import type { Field } from "../lib/types";

type Props = {
  field: Field;
  onUpdated: () => void;
};

export default function GrowthStageCard({ field, onUpdated }: Props) {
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
  const shell = "col-span-2 rounded-card bg-white p-5 ring-1 ring-line dark:bg-night-900 dark:ring-white/5 md:rounded-xl md:p-4 md:shadow-e1 md:ring-0";

  if (!field.planted_date && !editing) {
    return (
      <div className={shell}>
        <p className="mb-1 font-display text-lg font-bold text-ink dark:text-parchment md:text-sm md:font-semibold">Growth stage</p>
        <p className="mb-3 text-sm text-ink/70 dark:text-parchment/70">
          Add a planting date to see this field's growth stage, and to stop a natural pre-harvest dip from being
          flagged as a false drought alert.
        </p>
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
        <p className="mb-2 font-display text-sm font-semibold text-ink dark:text-parchment">When was this field planted?</p>
        <div className="flex flex-wrap gap-2 md:flex-nowrap">
          {isPhone ? (
            // The phone's own date picker.
            <input
              type="date"
              aria-label="Planting date"
              value={date}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
              className="h-12 min-w-0 basis-full rounded-2xl border border-line bg-white px-3 text-base text-ink dark:border-white/15 dark:bg-night-950 dark:text-parchment"
            />
          ) : (
            <DatePicker
              value={date}
              onChange={setDate}
              max={new Date().toISOString().slice(0, 10)}
              placeholder="Select date"
              className="flex-1"
            />
          )}
          <button
            onClick={handleSave}
            disabled={mutation.isPending || !date}
            className="h-12 flex-1 rounded-full bg-growth-600 px-4 text-sm font-semibold md:flex-none text-white hover:bg-growth-600/90 disabled:opacity-50 md:h-auto md:rounded-lg md:px-3 md:py-2 md:text-xs"
          >
            <BusyLabel busy={mutation.isPending} label="Save" busyLabel="Saving…" />
          </button>
          <button
            onClick={() => setEditing(false)}
            disabled={mutation.isPending}
            className="h-12 flex-1 rounded-full border border-line px-4 text-sm font-medium md:flex-none md:rounded-lg text-ink/70 hover:bg-parchment disabled:opacity-50 dark:border-white/15 dark:text-parchment/70 dark:hover:bg-white/5 md:h-auto md:px-3 md:py-2 md:text-xs"
          >
            Cancel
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
      ? new Date(new Date(`${field.planted_date}T00:00:00`).getTime() + stage.daysToMaturity * 86_400_000).toLocaleDateString(undefined, { month: "long" })
      : null;
  const ringColor = stage.nearingHarvest ? "#C1592D" : "#15884A";

  return (
    <div
      className={`${pct === null ? "col-span-2" : "col-span-1"} flex flex-col rounded-card bg-tint-sand p-4 text-ink dark:text-parchment md:rounded-xl md:bg-white md:shadow-e1 md:dark:bg-night-900`}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Growth stage</p>
        <button
          onClick={() => setEditing(true)}
                    className="-my-2 -mr-2 flex h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-ink/70 hover:text-growth-700 active:bg-white/50 dark:text-parchment/70 dark:active:bg-white/5"
        >
          Edit<span className="sr-only"> planting date</span>
        </button>
      </div>
      {pct !== null ? (
        <>
          <div className="mt-2 flex flex-col items-start gap-2">
            {/* Season progress ring. */}
            <span className="relative h-16 w-16 shrink-0" role="img" aria-label={`${pct}% of the season`}>
              <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
                <circle cx="32" cy="32" r="27" fill="none" strokeWidth="7" className="stroke-white/80 dark:stroke-white/10" />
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
              <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums">{pct}%</span>
            </span>
            <span className="block font-display text-lg font-extrabold leading-6">{stage.stageName}</span>
          </div>
          <p className="mt-1 text-xs font-medium text-ink/70 dark:text-parchment/70">
            Day {stage.daysSincePlanting} of about {stage.daysToMaturity}
            {harvest ? `. Harvest around ${harvest}.` : ""}
          </p>
          {stage.nearingHarvest && (
            <p className="mt-1 text-xs text-ink/70 dark:text-parchment/70">A natural dip in crop health now is expected ripening.</p>
          )}
        </>
      ) : (
        <>
          <p className="mt-1 font-display text-lg font-extrabold">{stage.stageName}</p>
          <p className="mt-1 text-sm text-ink/70 dark:text-parchment/70">
            {stage.perennial
              ? `${field.crop_type} keeps producing, so there's no single harvest date. Planted ${stage.daysSincePlanting} days ago.`
              : `Planted ${stage.daysSincePlanting} days ago. Growell doesn't know how long ${field.crop_type ?? "this crop"} takes to mature.`}
          </p>
        </>
      )}
    </div>
  );
}
