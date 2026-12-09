import { supabase } from "../supabase";
import { toFriendlyError } from "../apiError";

/** What a diary entry can be. Kept in step with patch_020's check. */
export const DIARY_KINDS = ["planted", "weeded", "watered", "fertilised", "sprayed", "harvested", "note"] as const;
export type DiaryKind = (typeof DIARY_KINDS)[number];
export const DIARY_UNITS = ["kg", "bags", "bunches", "basins", "tonnes"] as const;
export type DiaryUnit = (typeof DIARY_UNITS)[number];

export const KIND_LABEL: Record<DiaryKind, string> = {
  planted: "Planted",
  weeded: "Weeded",
  watered: "Watered",
  fertilised: "Manure or fertiliser",
  sprayed: "Sprayed",
  harvested: "Harvested",
  note: "Note",
};

export type DiaryEntry = {
  id: string;
  field_id: string;
  entry_date: string;
  kind: DiaryKind;
  note: string | null;
  quantity: number | null;
  unit: DiaryUnit | null;
  created_at: string;
};

export type NewDiaryEntry = Pick<DiaryEntry, "field_id" | "entry_date" | "kind" | "note" | "quantity" | "unit">;

// Before patch_020 the table is missing: the diary is simply not shown.
const MISSING = new Set(["42P01", "PGRST205"]);

export async function fetchDiary(fieldId: string): Promise<{ entries: DiaryEntry[]; missing: boolean }> {
  const { data, error } = await supabase
    .from("field_diary")
    .select("id, field_id, entry_date, kind, note, quantity, unit, created_at")
    .eq("field_id", fieldId)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (MISSING.has(error.code ?? "")) return { entries: [], missing: true };
    throw toFriendlyError(error, "Couldn't load the field diary.");
  }
  return {
    entries: (data ?? []).map((r) => ({ ...r, quantity: r.quantity == null ? null : Number(r.quantity) })) as DiaryEntry[],
    missing: false,
  };
}

export async function addDiaryEntry(entry: NewDiaryEntry): Promise<void> {
  const note = entry.note?.trim() || null;
  const harvest = entry.kind === "harvested";
  const { error } = await supabase.from("field_diary").insert({
    ...entry,
    note,
    quantity: harvest ? entry.quantity : null,
    unit: harvest ? entry.unit : null,
  });
  if (error) throw toFriendlyError(error, "Couldn't save that entry. Please try again.");
}

export async function deleteDiaryEntry(id: string): Promise<void> {
  const { error } = await supabase.from("field_diary").delete().eq("id", id);
  if (error) throw toFriendlyError(error, "Couldn't delete that entry. Please try again.");
}

/** Harvest totals per unit, for the entries given (e.g. this year's). */
export function harvestTotals(entries: DiaryEntry[]): { unit: DiaryUnit; total: number }[] {
  const sums = new Map<DiaryUnit, number>();
  for (const e of entries) {
    if (e.kind !== "harvested" || e.quantity == null || !e.unit) continue;
    sums.set(e.unit, (sums.get(e.unit) ?? 0) + e.quantity);
  }
  return DIARY_UNITS.filter((u) => sums.has(u)).map((u) => ({ unit: u, total: Math.round(sums.get(u)! * 10) / 10 }));
}
