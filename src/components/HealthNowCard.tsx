import type { NdviPoint } from "../lib/types";
import { healthTrend } from "../lib/ndviColor";
import { judgeField, judgementNote } from "../lib/cropHealth";

/**
 * Phones: the field's latest crop health in one word, and which way it
 * moved since the image before. The number is for screen readers only.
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
    <div className={`flex h-full flex-col rounded-card p-4 text-ink dark:text-parchment ${poor ? "bg-tint-peach" : "bg-tint-mint"}`}>
      <p className="text-sm font-semibold text-ink/70 dark:text-parchment/70">Crop health</p>
      {last ? (
        <>
          <p className={`mt-3 font-display text-2xl font-extrabold leading-7 ${poor ? "text-laterite-700" : "text-growth-700"}`}>{word}</p>
          <p className="sr-only">
            Reading {last.ndvi_value.toFixed(2)} on {when}.{note ? ` ${note}.` : ""}
          </p>
          {trend && (
            <span
              className={`mt-auto inline-flex h-8 w-fit items-center gap-1 rounded-full bg-white/70 px-3 text-sm font-semibold dark:bg-white/10 ${
                trend.label === "Steady" ? "text-ink/70 dark:text-parchment/70" : trend.positive ? "text-growth-700" : "text-laterite-700"
              }`}
              style={{ marginTop: 16 }}
            >
              <span aria-hidden>{trend.label === "Steady" ? "→" : trend.positive ? "↑" : "↓"}</span>
              {trend.label}
            </span>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-ink/70 dark:text-parchment/70">No image yet</p>
      )}
    </div>
  );
}
