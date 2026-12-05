// Possible-weeds advisories (Part D, patch_015). Calm notes, not alerts:
// they are raised when a field looks greener than its crop should, with no
// drop in health. The farmer answers "Yes, weeds", "No weeds" or "Not sure".
import { supabase } from "../supabase";

export type WeedAnswer = "yes" | "no" | "not_sure";

export type WeedAdvisory = {
  id: string;
  field_id: string;
  field_name: string;
  crop_type: string | null;
  image_date: string;
  created_at: string;
  score: number;
  level: "low" | "medium";
  /** Each sign the check found, strongest first. */
  signals: { key: string; score: number; reason: string }[];
  title: string;
  message_text: string;
  viewed: boolean;
  answer: WeedAnswer | null;
  answer_note: string | null;
};

export const WEED_ANSWERS: { value: WeedAnswer; label: string; saved: string }[] = [
  { value: "yes", label: "Yes, weeds", saved: "You found weeds" },
  { value: "no", label: "No weeds", saved: "You found no weeds" },
  { value: "not_sure", label: "Not sure", saved: "You were not sure" },
];

/** The table is missing until patch_015 is run: treat that as "none yet". */
const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);

type Row = Omit<WeedAdvisory, "field_name" | "crop_type" | "viewed" | "score" | "signals"> & {
  score: number | string;
  signals: unknown;
  viewed_flag: boolean;
  fields: { field_name: string; crop_type: string | null; deleted_at: string | null } | null;
};

export async function fetchWeedAdvisories(): Promise<WeedAdvisory[]> {
  const { data, error } = await supabase
    .from("weed_advisories")
    .select("id, field_id, image_date, created_at, score, level, signals, title, message_text, viewed_flag, answer, answer_note, fields(field_name, crop_type, deleted_at)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (MISSING.has(error.code ?? "")) return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.fields && !r.fields.deleted_at)
    .map((r) => ({
      id: r.id,
      field_id: r.field_id,
      field_name: r.fields?.field_name ?? "Your field",
      crop_type: r.fields?.crop_type ?? null,
      image_date: r.image_date,
      created_at: r.created_at,
      score: Number(r.score),
      level: r.level,
      signals: Array.isArray(r.signals) ? (r.signals as WeedAdvisory["signals"]) : [],
      title: r.title,
      message_text: r.message_text,
      viewed: r.viewed_flag,
      answer: r.answer,
      answer_note: r.answer_note,
    }));
}

export async function answerWeedAdvisory(id: string, answer: WeedAnswer, note: string): Promise<void> {
  const { error } = await supabase.rpc("answer_weed_advisory", {
    p_advisory_id: id,
    p_answer: answer,
    p_note: note.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function markWeedAdvisoriesSeen(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.rpc("mark_weed_advisories_seen", { p_ids: ids });
  if (error && !MISSING.has(error.code ?? "")) throw new Error(error.message);
}
