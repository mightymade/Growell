import { localISO } from "./chartStyle";
// Crop health in the app. The scoring itself lives in one file shared with
// the server (supabase/functions/_shared/cropHealth.ts); this adds the
// crop lookup and the colours.
import { findCrop } from "./cropStages";
import { ndviColor } from "./ndviColor";
import { judgeReading, RAW_FULL_SCALE, type HealthWord, type NdviRange } from "../../supabase/functions/_shared/cropHealth";

export { expectedNdvi, healthScore, scoreWord, daysBetween, scoreStops } from "../../supabase/functions/_shared/cropHealth";
export type { HealthWord, NdviRange };

export type Judgement = {
  score: number;
  word: HealthWord;
  expected: NdviRange | null;
  /** True when the reading was compared with this crop at this stage. */
  comparedToCrop: boolean;
  /** Why it could not be compared with the crop, in a few words, or null. */
  why: "no-date" | "unknown-crop" | "out-of-season" | null;
};

/** How healthy a field's reading is, judged against its own crop. */
export function judgeField(
  cropType: string | null | undefined,
  plantedDate: string | null | undefined,
  readingDate: string | null | undefined,
  ndvi: number,
): Judgement {
  const crop = findCrop(cropType);
  const j = judgeReading(crop, plantedDate, readingDate ?? localISO(), ndvi);
  const why = j.comparedToCrop ? null : !crop ? "unknown-crop" : !plantedDate ? "no-date" : "out-of-season";
  return { ...j, why };
}

/** The colour for a 0 to 100 score: the same brown-to-green scale as the
 *  map, so a score and a raw reading of the same health look the same. */
export function scoreColor(score: number): string {
  return ndviColor((Math.max(0, Math.min(100, score)) / 100) * RAW_FULL_SCALE);
}

/** One short line saying what the health word was compared with. */
export function judgementNote(j: Judgement, cropType: string | null | undefined): string | null {
  if (j.comparedToCrop) return `Compared with healthy ${cropType?.toLowerCase() ?? "crops"} at this stage`;
  if (j.why === "no-date") return "Add a planting date for a fairer reading";
  return null;
}
