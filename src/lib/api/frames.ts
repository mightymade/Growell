import { supabase } from "../supabase";

export type Frame = { image: string; bounds: [[number, number], [number, number]] };

/** "crop": coloured against what is usual for the field's crop at that
 *  stage. "raw": the reading itself on one scale for every crop. */
export type FrameView = "crop" | "raw";

/** One real Sentinel-2 picture of a field on a date with a saved reading.
 *  See supabase/functions/field-frame. */
export async function fetchFrame(fieldId: string, date: string, view: FrameView = "raw"): Promise<Frame> {
  const { data, error } = await supabase.functions.invoke<Frame & { error?: string }>("field-frame", {
    body: { field_id: fieldId, date, view },
  });
  if (error) throw new Error("Couldn't load this day's picture.");
  if (!data || data.error || !data.image) throw new Error(data?.error ?? "Couldn't load this day's picture.");
  return { image: data.image, bounds: data.bounds };
}

export const frameKey = (fieldId: string, date: string, view: FrameView = "raw") => ["frame", fieldId, date, view] as const;
