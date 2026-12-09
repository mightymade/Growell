import { useQuery } from "@tanstack/react-query";
import { fetchAllAlerts } from "../lib/api/alerts";

export type FieldAlert = {
  id: string;
  anomaly_id: string;
  farmer_id: string;
  field_id: string;
  field_name: string;
  /** The field's crop, for crop-specific advice. Missing on old cached data. */
  crop_type?: string | null;
  message_text: string;
  date_detected: string;
  /** When the alert was raised (a timestamp, newer than date_detected). */
  date_sent: string;
  /** The farmer has seen it. Drives the red "new" counts, not the "to answer" counts. */
  viewed: boolean;
  severity: "low" | "moderate" | "high";
  status: "open" | "reviewed" | "dismissed";
  /** The top cause (rank 1). */
  cause_type: string | null;
  confidence_pct: number | null;
  /** Every saved cause, best first, with the reasons behind it. Old alerts have one. */
  causes: RankedCauseView[];
};

export type RankedCauseView = { cause: string; pct: number | null; rank: number; reasons: string[] };

const NONE: FieldAlert[] = [];

export const ALERTS_KEY = ["alerts", "all"] as const;

/** Alerts across every field. Layout, Home and the Alerts page all use
 *  this, sharing one cache entry, so it is fetched once, not three times.
 *  It also re-checks every 5 minutes and when the farmer comes back to the
 *  tab, as a safety net under the live updates (useLiveAlerts). */
export function useAllFieldAlerts() {
  const q = useQuery({
    queryKey: ALERTS_KEY,
    queryFn: fetchAllAlerts,
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
  return {
    alerts: q.data ?? NONE,
    loading: q.isPending && !q.isError,
    /** Failed to load and there is no saved copy to show. */
    error: q.isError && q.data === undefined,
    refetch: async () => {
      await q.refetch();
    },
  };
}
