import type { NdviPoint } from "../lib/types";
import { healthTrend } from "../lib/ndviColor";
import { judgeField, judgementNote } from "../lib/cropHealth";

/**
 * Phones: the field's latest crop health in one word, with the number
 * underneath and which way it moved since the image before.
 */
export default function HealthNowCard({
  data,
  cropType,
  plantedDate,
}: {
  data: NdviPoint[];
  cropType: string | null;
  plantedDate: string | null;
}) {
  const last = data[data.length - 1] ?? null;
  const prev = data[data.length - 2] ?? null;
  // Judged against this crop at this point in its season (see lib/cropHealth.ts).
  const judgement = last ? judgeField(cropType, plantedDate, last.capture_date, last.ndvi_value) : null;
  const word = judgement?.word ?? null;
  const note = judgement ? judgementNote(judgement, cropType) : null;
  const trend = last ? healthTrend(prev?.ndvi_value, last.ndvi_value) : null;
  const poor = word === "Poor" || word === "Fair";
  const when = last
    ? new Date(`${last.capture_date.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : null;

  return (
    <div className={`flex flex-col rounded-card p-4 text-ink dark:text-parchment ${poor ? "bg-tint-peach" : "bg-tint-mint"}`}>
      <p className="text-sm font-semibold">Crop health</p>
      {last ? (
        <>
          <p className={`mt-3 font-display text-2xl font-extrabold leading-7 ${poor ? "text-laterite-700" : "text-growth-700"}`}>{word}</p>
          <p className="mt-1 text-xs font-medium tabular-nums text-ink/70 dark:text-parchment/70">
            Reading {last.ndvi_value.toFixed(2)} on {when}
          </p>
          {note && <p className="mt-1 text-xs leading-4 text-ink/70 dark:text-parchment/70">{note}</p>}
          {trend && (
            <span
              className={`mt-auto inline-flex h-7 w-fit items-center gap-1 rounded-full bg-white/70 px-2.5 pt-0 text-xs font-semibold dark:bg-white/10 ${
                trend.positive ? "text-growth-700" : "text-laterite-700"
              }`}
              style={{ marginTop: 12 }}
            >
              <span aria-hidden>{trend.label === "Steady" ? "→" : trend.positive ? "↑" : "↓"}</span>
              {trend.label}
            </span>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-ink/70 dark:text-parchment/70">No clear satellite image yet.</p>
      )}
    </div>
  );
}
