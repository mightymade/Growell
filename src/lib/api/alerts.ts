import { supabase } from "../supabase";
import { toFriendlyError, unwrap } from "../apiError";
import type { AlertWithRecommendation } from "../types";
import { CAUSE_LABEL } from "../alertText";
import type { FieldAlert, RankedCauseView } from "../../hooks/useAllFieldAlerts";

const ALERT_BASE = "id, date_detected, severity, status, fields(id, field_name, crop_type), alerts(id, message_text, date_sent, viewed_flag)";
// rank and evidence come with patch_014. Without it, the old single cause is read.
const ALERT_SELECT = `${ALERT_BASE}, inferred_causes(cause_type, confidence_pct, rank, evidence)`;
const ALERT_SELECT_OLD = `${ALERT_BASE}, inferred_causes(cause_type, confidence_pct)`;

/** All saved causes of one drop, best first. */
export function toRankedCauses(raw: unknown): RankedCauseView[] {
  const list = (Array.isArray(raw) ? raw : raw ? [raw] : []) as any[];
  return list
    .map((c) => ({
      cause: String(c.cause_type),
      pct: c.confidence_pct == null ? null : Number(c.confidence_pct),
      rank: c.rank == null ? 0 : Number(c.rank),
      reasons: Array.isArray(c.evidence) ? c.evidence.map(String) : [],
    }))
    .sort((a, b) => a.rank - b.rank || (b.pct ?? 0) - (a.pct ?? 0))
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

function toFieldAlerts(rows: any[], farmerId: string): FieldAlert[] {
  return rows.flatMap((a: any) => {
    const causes = toRankedCauses(a.inferred_causes);
    const cause = causes[0];
    return (a.alerts ?? []).map((al: any) => ({
      id: al.id,
      anomaly_id: a.id,
      farmer_id: farmerId,
      field_id: a.fields?.id ?? "",
      field_name: a.fields?.field_name ?? "Unknown field",
      crop_type: a.fields?.crop_type ?? null,
      message_text: al.message_text,
      date_detected: a.date_detected,
      date_sent: al.date_sent ?? `${a.date_detected}T00:00:00Z`,
      viewed: al.viewed_flag === true,
      severity: a.severity,
      status: a.status,
      cause_type: cause?.cause ?? null,
      confidence_pct: cause?.pct ?? null,
      causes,
    }));
  });
}

/**
 * Every alert that still needs an answer, plus the 50 newest answered
 * ones. Open alerts are fetched on their own so the counts stay right even
 * for a farmer with a long history (a single "newest 50" list could push
 * an old unanswered alert off the end and out of every badge).
 */
export async function fetchAllAlerts(): Promise<FieldAlert[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const farmerId = sessionData.session?.user.id ?? "";
  const load = (select: string) =>
    Promise.all([
      supabase.from("anomalies").select(select).eq("status", "open").order("date_detected", { ascending: false }).limit(200),
      supabase.from("anomalies").select(select).neq("status", "open").order("date_detected", { ascending: false }).limit(50),
    ]);
  let [openRes, recentRes] = await load(ALERT_SELECT);
  if (openRes.error?.code === UNDEFINED_COLUMN || recentRes.error?.code === UNDEFINED_COLUMN) {
    // Database without patch_014 yet.
    [openRes, recentRes] = await load(ALERT_SELECT_OLD);
  }
  const all = [...toFieldAlerts(unwrap(openRes) ?? [], farmerId), ...toFieldAlerts(unwrap(recentRes) ?? [], farmerId)];
  return all.sort((x, y) => (x.date_sent < y.date_sent ? 1 : x.date_sent > y.date_sent ? -1 : 0));
}

/** Marks alerts as seen. Row level security only lets a farmer change
 *  their own alerts, so other ids are simply ignored by the database. */
export async function markAlertsViewed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from("alerts").update({ viewed_flag: true }).in("id", ids);
  if (error) throw toFriendlyError(error, "Couldn't mark those alerts as read.");
}

export type FieldAlertsResult = {
  ndviHistory: any[];
  weatherHistory: any[];
  alerts: AlertWithRecommendation[];
  /** Plain-language notes about parts that failed to load. Each part loads
   *  on its own, so a broken satellite query no longer blanks the weather
   *  and alerts too (which is what made every card show a dash). */
  problems: string[];
};

// Postgres code for "column does not exist".
const UNDEFINED_COLUMN = "42703";

async function fetchNdvi(fieldId: string) {
  const base = () =>
    supabase.from("satellite_images").select("capture_date, ndvi_value, is_approximate").eq("field_id", fieldId);
  const res = await base().order("capture_date", { ascending: true }).limit(400);
  if (res.error?.code !== UNDEFINED_COLUMN) return res;
  // Database not patched yet (patch_006). Load the readings without the
  // is_approximate flag rather than showing nothing at all.
  return supabase
    .from("satellite_images")
    .select("capture_date, ndvi_value")
    .eq("field_id", fieldId)
    .order("capture_date", { ascending: true })
    .limit(200);
}

export async function fetchFieldDetail(fieldId: string): Promise<FieldAlertsResult> {
  const [{ data: sessionData }, ndviRes, weatherRes, anomalyRes] = await Promise.all([
    supabase.auth.getSession(),
    fetchNdvi(fieldId),
    supabase
      .from("weather_records")
      .select("record_date, rainfall_mm, temperature_c, humidity_pct")
      .eq("field_id", fieldId)
      .order("record_date", { ascending: false })
      // Up to a year, for a field planted long ago.
      .limit(370),
    supabase
      .from("anomalies")
      .select("id, date_detected, severity, status, alerts(id, message_text, date_sent, viewed_flag), inferred_causes(cause_type, confidence_pct)")
      .eq("field_id", fieldId)
      .order("date_detected", { ascending: false })
      .limit(20),
  ]);

  // Nothing at all came back: that's a connection or session problem, so
  // let the normal error handling deal with it.
  if (ndviRes.error && weatherRes.error && anomalyRes.error) throw toFriendlyError(ndviRes.error);

  const problems: string[] = [];
  if (ndviRes.error) {
    console.error(ndviRes.error);
    problems.push("Satellite readings couldn't be loaded.");
  }
  if (weatherRes.error) {
    console.error(weatherRes.error);
    problems.push("Weather history couldn't be loaded.");
  }
  if (anomalyRes.error) {
    console.error(anomalyRes.error);
    problems.push("Alerts couldn't be loaded.");
  }

  const farmerId = sessionData.session?.user.id ?? "";
  const ndviHistory = ((ndviRes.data ?? []) as any[])
    .map((r) => ({ ...r, ndvi_value: Number(r.ndvi_value) }))
    // A stored "NaN" from the old parser is not a reading.
    .filter((r) => Number.isFinite(r.ndvi_value));
  // Newest year, then put back in date order for the charts.
  const weatherHistory = (weatherRes.data ?? [])
    .map((r) => ({
      ...r,
      rainfall_mm: r.rainfall_mm === null ? null : Number(r.rainfall_mm),
      temperature_c: r.temperature_c === null ? null : Number(r.temperature_c),
      humidity_pct: r.humidity_pct === null ? null : Number(r.humidity_pct),
    }))
    .reverse();
  const alerts: AlertWithRecommendation[] = (anomalyRes.data ?? []).flatMap((a: any) =>
    (a.alerts ?? []).map((al: any) => ({
      id: al.id,
      message_text: al.message_text,
      date_sent: al.date_sent,
      viewed_flag: al.viewed_flag,
      anomaly_id: a.id,
      date_detected: a.date_detected,
      severity: a.severity,
      status: a.status,
      farmer_id: farmerId,
      // The top cause. Order is not guaranteed in the nested list, so the
      // most confident one is taken (it is always rank 1).
      cause_type: toRankedCauses(
        (Array.isArray(a.inferred_causes) ? [...a.inferred_causes] : []).sort((x: any, y: any) => Number(y.confidence_pct) - Number(x.confidence_pct)).slice(0, 1),
      )[0]?.cause ?? null,
    })),
  );
  return { ndviHistory, weatherHistory, alerts, problems };
}

// Messages the database function raises on purpose; safe to show as-is.
const SHOWN_CODES = new Set(["P0002", "22023", "22001", "28000"]);
// The function isn't there yet (patch_009 not run).
const MISSING_FUNCTION = new Set(["PGRST202", "42883"]);

/**
 * Confirming or correcting an alert. One database call (patch_009) updates
 * the alert's status, marks it read and saves the feedback together, and
 * checks the alert belongs to the signed-in farmer. Answering again
 * replaces the earlier answer instead of adding a second one.
 */
export async function submitAlertFeedback(args: {
  anomalyId: string;
  alertId: string;
  farmerId: string;
  accurate: boolean;
  /** What the farmer says really happened: a cause key, or "not_sure". */
  causeKey?: string | null;
  /** An optional note in their own words. */
  note?: string;
}): Promise<"reviewed" | "dismissed"> {
  const note = args.note?.trim() || null;
  const key = args.accurate ? null : args.causeKey ?? null;
  const { data, error } = await supabase.rpc("submit_alert_feedback", {
    p_alert_id: args.alertId,
    p_accurate: args.accurate,
    p_correction: note,
    p_cause_key: key,
  });
  if (!error) return data as "reviewed" | "dismissed";
  if (SHOWN_CODES.has(error.code)) throw new Error(error.message);
  if (!MISSING_FUNCTION.has(error.code)) throw toFriendlyError(error, "Couldn't save your answer. Please try again.");

  // Database without patch_014: the three-part answer, with the picked
  // cause written into the note so it is not lost.
  const label = key ? (CAUSE_LABEL[key] ?? key) : null;
  const legacyNote = [label, note].filter(Boolean).join(". ") || null;
  const legacy = await supabase.rpc("submit_alert_feedback", {
    p_alert_id: args.alertId,
    p_accurate: args.accurate,
    p_correction: args.accurate ? null : legacyNote,
  });
  if (!legacy.error) return legacy.data as "reviewed" | "dismissed";
  if (SHOWN_CODES.has(legacy.error.code)) throw new Error(legacy.error.message);
  if (!MISSING_FUNCTION.has(legacy.error.code)) throw toFriendlyError(legacy.error, "Couldn't save your answer. Please try again.");

  // Older database without patch_009: the previous two-step save.
  console.warn("submit_alert_feedback is missing. Run supabase/patch_009_alert_system.sql.");
  const status = args.accurate ? "reviewed" : "dismissed";
  const [anomalyRes, feedbackRes] = await Promise.all([
    supabase.from("anomalies").update({ status }).eq("id", args.anomalyId),
    supabase.from("farmer_feedback").insert({
      alert_id: args.alertId,
      farmer_id: args.farmerId,
      actual_cause: args.accurate ? null : legacyNote,
    }),
  ]);
  if (anomalyRes.error) throw toFriendlyError(anomalyRes.error, "Couldn't save your answer. Please try again.");
  if (feedbackRes.error) throw toFriendlyError(feedbackRes.error, "Couldn't save your answer. Please try again.");
  return status;
}

export type DropEvidenceRow = {
  ndvi: number | null;
  baseline_ndvi: number | null;
  drop_pct: number | null;
  cloud_pct: number | null;
  share_below: number | null;
  rain_7d: number | null;
  rain_14d: number | null;
  rain_30d: number | null;
  rain_14d_normal: number | null;
  rain_30d_normal: number | null;
  days_since_rain: number | null;
  tmax_7d: number | null;
  rain_daily: { date: string; mm: number }[];
};

/** The evidence behind one drop (patch_014), or null when there is none. */
export async function fetchDropEvidence(anomalyId: string): Promise<DropEvidenceRow | null> {
  const { data, error } = await supabase.from("drop_evidence").select("*").eq("anomaly_id", anomalyId).maybeSingle();
  if (error) {
    // No table yet (patch_014 not run), or nothing saved for an older alert.
    if (error.code === "42P01" || error.code === "PGRST205") return null;
    throw toFriendlyError(error, "Couldn't load the details.");
  }
  if (!data) return null;
  const n = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  const d = data as Record<string, unknown>;
  return {
    ndvi: n(d.ndvi),
    baseline_ndvi: n(d.baseline_ndvi),
    drop_pct: n(d.drop_pct),
    cloud_pct: n(d.cloud_pct),
    share_below: n(d.share_below),
    rain_7d: n(d.rain_7d),
    rain_14d: n(d.rain_14d),
    rain_30d: n(d.rain_30d),
    rain_14d_normal: n(d.rain_14d_normal),
    rain_30d_normal: n(d.rain_30d_normal),
    days_since_rain: n(d.days_since_rain),
    tmax_7d: n(d.tmax_7d),
    rain_daily: Array.isArray(d.rain_daily) ? (d.rain_daily as { date: string; mm: number }[]) : [],
  };
}
