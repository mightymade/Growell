import { localISO } from "../lib/chartStyle";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { normalizeSnapshots, reduceSnapshots, type SnapshotData } from "../lib/snapshots";

export type { SnapshotData };

const daysAgo = (n: number) => localISO(Date.now() - n * 86400000);

async function fetchSnapshots(): Promise<SnapshotData> {
  // One query for ALL of this farmer's fields together. It does not wait
  // for the field list first: the database only ever returns readings for
  // the farmer's own live fields (row level security), so the two requests
  // can run side by side, which makes Home appear sooner on slow networks.
  const { data, error } = await supabase
    .from("satellite_images")
    .select("field_id, capture_date, ndvi_value")
    .gte("capture_date", daysAgo(90))
    .order("capture_date", { ascending: false });
  if (error) throw error;
  return reduceSnapshots(data ?? []);
}

export function useFieldSnapshots(fieldIds: string[]) {
  const q = useQuery({
    queryKey: ["snapshots", "mine"],
    queryFn: fetchSnapshots,
    // Runs on restored saved data too, so an older saved shape cannot crash Home.
    select: (d) => normalizeSnapshots(d),
  });
  return { data: q.data ?? null, loading: fieldIds.length > 0 && q.isPending && !q.isError };
}
