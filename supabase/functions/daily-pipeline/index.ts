// Daily pipeline Edge Function.
// Runs the six-step process from the System Design Document:
//   1. Data Ingestion   2. Pre-processing   3. Anomaly Detection
//   4. Cause Inference  5. Recommendation   6. Alert Generation
//
// Deploy:   supabase functions deploy daily-pipeline --no-verify-jwt
// Schedule: pg_cron calls it daily with the secret key header
//           x-pipeline-key (see supabase/patch_011_legal_security_accuracy.sql)
// (--no-verify-jwt: this runs as a scheduled/service job, not on behalf
// of a logged-in user, so there's no user JWT to verify.)
//
// REQUIRES two secrets to actually fetch real satellite data — see
// supabase/SENTINEL_SETUP.md for the one-time setup.
//
// New fields get their history filled in immediately by backfill-field
// (see AddField.tsx) — this function only looks at a short recent
// window, since its job is "what changed since yesterday," not history.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchNdviTimeSeries, polygonCentroid, SCL_ALWAYS_EXCLUDE, SCL_RELAXED_FOR_SMALL_FIELDS } from "../_shared/sentinel.ts";
import { MIN_RELIABLE_HECTARES } from "../_shared/fieldSize.ts";
import { fetchSpectralEvidence, fetchWeatherEvidence } from "../_shared/evidence.ts";
import { adviceFor, CAUSE_PHRASE, type DropEvidence } from "../_shared/causes.ts";
import { rankCausesBest } from "../_shared/causeModel.ts";
import { findCrop, type CropInfo } from "../_shared/crops.ts";
import { daysBetween, expectedNdvi } from "../_shared/cropHealth.ts";
import { weedAdvisoryText, weedCheck, type WeedInput, type WeedResult } from "../_shared/weeds.ts";
import { fetchWeatherHistory } from "../_shared/weather.ts";
import { computeGrowthStage } from "../_shared/cropStages.ts";
import { createNotification } from "../_shared/notify.ts";
import { localDate } from "../_shared/notifyRules.ts";
import { harvestReminder, plantingReminders } from "../_shared/reminders.ts";
import { judgeReading } from "../_shared/cropHealth.ts";
import { saveNdviReadings, saveWeatherReadings } from "../_shared/store.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, // service role: bypasses RLS, server-side only
);

const DROP_THRESHOLD_PCT = 15; // flag an anomaly if NDVI falls >15% below baseline
const CLOUD_COVER_LIMIT = 40; // % — skip images cloudier than this
const LOOKBACK_DAYS = 10; // how far back to search for the most recent usable Sentinel-2 pass
// A field with no saved history at all gets a full 90-day pull instead.
// This repairs fields whose first backfill failed, without anyone having
// to notice and re-run it by hand.
const HEAL_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

type Field = {
  id: string;
  field_name: string;
  boundary_coords: GeoJSON.Polygon;
  crop_type: string | null;
  planted_date: string | null;
  farmer_id: string;
  /** Days to harvest for a crop that isn't on the list (patch_012). */
  maturity_days?: number | null;
  area_hectares: number | null;
};

// ---- Steps 4 and 5: Cause inference and advice -------------------------------
// The causes are scored in _shared/causes.ts from the evidence collected in
// _shared/evidence.ts. Rules first; Part G of the project adds a model.

/**
 * Records a pipeline event in the admin audit trail (patch_010). Never
 * stops the run: if the patch isn't installed yet, it only logs a warning.
 */
async function logEvent(action: "pipeline.check_failed" | "pipeline.run_finished", details: Record<string, unknown>, field?: Field) {
  const { error } = await supabase.rpc("log_system_event", {
    p_action: action,
    p_entity_id: field?.id ?? null,
    p_entity_name: field?.field_name ?? null,
    p_details: details,
  });
  if (error) console.warn(`could not record ${action}: ${error.message}`);
}

// ---- Part D: possible weeds ----------------------------------------------------
// Runs on every new clear image of a field with a crop, drop or no drop.
// On a drop the score feeds the "weeds" cause; with no drop a strong
// enough score becomes a calm advisory (at most one per field in 21 days,
// enforced by the database). See docs/weeds.md for what it can't do.

type Spectral = Awaited<ReturnType<typeof fetchSpectralEvidence>>;

function isLongLived(crop: CropInfo | undefined) {
  return !!crop && (crop.perennial === true || crop.days >= 365 || crop.group === "Fodder" || crop.group === "Bananas");
}

async function buildWeedInput(
  field: Field,
  image: { date: string; ndvi: number; cloudCoverPct: number },
  spectral: Spectral,
  approximate: boolean,
  withNearby: boolean,
): Promise<WeedInput> {
  const crop = findCrop(field.crop_type);
  const days = daysBetween(field.planted_date, image.date);
  const cropDays = crop?.days ?? field.maturity_days ?? null;
  const { data: prev } = await supabase
    .from("weed_checks")
    .select("image_date, ndvi, ndvi_sd")
    .eq("field_id", field.id)
    .lt("image_date", image.date)
    .is("skipped", null)
    .order("image_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  let nearby = 0;
  if (withNearby) {
    const { data } = await supabase.rpc("nearby_weed_reports", { p_field_id: field.id });
    nearby = typeof data === "number" ? data : 0;
  }
  return {
    cropName: crop?.name ?? field.crop_type,
    cropDays,
    longLived: isLongLived(crop),
    daysSincePlanting: days,
    expected: expectedNdvi(crop ?? (cropDays ? { group: "", days: cropDays } : null), days),
    ndvi: image.ndvi,
    ndre: spectral.ndre,
    ndviSd: spectral.ndviSd,
    previous: prev
      ? {
          ndvi: Number(prev.ndvi),
          ndviSd: prev.ndvi_sd == null ? null : Number(prev.ndvi_sd),
          daysAgo: daysBetween(prev.image_date, image.date) ?? 0,
        }
      : null,
    nearbyReports: nearby,
    cloudPct: image.cloudCoverPct,
    approximate,
    clearPixels: spectral.clearPixels,
  };
}

/** The weed check for one image, saved to weed_checks. Nearby reports are
 *  only looked up when the field itself already shows a sign. */
async function checkWeeds(
  field: Field,
  image: { date: string; ndvi: number; cloudCoverPct: number },
  spectral: Spectral,
  approximate: boolean,
): Promise<{ input: WeedInput; result: WeedResult }> {
  let input = await buildWeedInput(field, image, spectral, approximate, false);
  let result = weedCheck(input);
  if (result.signals.length > 0) {
    input = await buildWeedInput(field, image, spectral, approximate, true);
    result = weedCheck(input);
  }
  const { error } = await supabase.from("weed_checks").upsert(
    {
      field_id: field.id,
      image_date: image.date,
      crop_type: field.crop_type,
      days_since_planting: input.daysSincePlanting,
      ndvi: image.ndvi,
      ndre: spectral.ndre,
      ndvi_sd: spectral.ndviSd,
      cloud_pct: image.cloudCoverPct,
      score: result.score,
      level: result.level,
      signals: result.signals,
      skipped: result.skipped,
    },
    { onConflict: "field_id,image_date" },
  );
  if (error) console.warn(`weed check not saved for ${field.field_name}: ${error.message}`);
  return { input, result };
}

/** No drop: run the weed check and, if it is strong enough, leave a calm
 *  advisory. Returns a note for the run log. */
async function weedAdvisoryFor(
  field: Field,
  image: { date: string; ndvi: number; cloudCoverPct: number },
  approximate: boolean,
  mask: number[],
  baseline: number | null,
): Promise<{ note: string; pushes: number; created: boolean }> {
  if (!field.crop_type) return { note: "", pushes: 0, created: false };
  // Don't spend a satellite request on an image the check would not judge.
  if (approximate || image.cloudCoverPct > 30) return { note: "", pushes: 0, created: false };
  const spectral = await fetchSpectralEvidence(field.boundary_coords, image.date, baseline ?? image.ndvi, mask);
  const { input, result } = await checkWeeds(field, image, spectral, approximate);
  if (result.level === "none") return { note: "", pushes: 0, created: false };
  const text = weedAdvisoryText(input, result);
  const { data, error } = await supabase.rpc("create_weed_advisory", {
    p_field_id: field.id,
    p_image_date: image.date,
    p_score: result.score,
    p_level: result.level,
    p_signals: result.signals,
    p_title: text.title,
    p_message: text.message,
  });
  if (error) return { note: `weed advisory not saved: ${error.message}`, pushes: 0, created: false };
  const status = (data as { status?: string } | null)?.status;
  if (status !== "created") return { note: `possible weeds (${result.score}), ${status}`, pushes: 0, created: false };
  const advisoryId = (data as { id?: string }).id ?? null;
  const sent = await createNotification(supabase, {
    farmerId: field.farmer_id,
    type: "advisory",
    title: `${field.field_name}: ${text.title.toLowerCase()}`,
    body: text.message,
    link: `/alerts?field=${field.id}`,
    priority: "normal",
    dedupeKey: `advisory:${advisoryId ?? `${field.id}:${image.date}`}`,
    fieldId: field.id,
    weedAdvisoryId: advisoryId,
    tag: `weeds-${field.id}`,
  });
  return { note: `WEED ADVISORY (${result.level}, ${result.score})`, pushes: sent.pushed, created: true };
}

/** Harvest reminders per field, planting reminders per farmer (by area). Returns how many were new. */
async function sendReminders(fields: Field[]): Promise<number> {
  const today = localDate(new Date());
  let made = 0;
  const byFarmer = new Map<string, Field[]>();
  for (const f of fields) byFarmer.set(f.farmer_id, [...(byFarmer.get(f.farmer_id) ?? []), f]);
  for (const [farmerId, own] of byFarmer) {
    const list = [
      ...own.flatMap((f) => {
        const crop = findCrop(f.crop_type);
        const r = harvestReminder(f, crop ? crop : f.maturity_days ? { name: f.crop_type ?? "Crop", days: f.maturity_days } : null, today);
        return r ? [r] : [];
      }),
      ...plantingReminders(own.filter((f) => f.boundary_coords).map((f) => polygonCentroid(f.boundary_coords)), today),
    ];
    for (const r of list) {
      try {
        const res = await createNotification(supabase, {
          farmerId,
          type: r.dedupeKey.startsWith("harvest:") ? "harvest_reminder" : "planting_reminder",
          title: r.title,
          body: r.body,
          link: r.link,
          priority: "normal",
          dedupeKey: r.dedupeKey,
          fieldId: r.fieldId,
        });
        if (res.status === "created") made++;
      } catch (err) {
        console.warn("reminder failed:", (err as Error).message);
      }
    }
  }
  return made;
}

/** Constant-time compare, so the key can't be guessed one letter at a time. */
function sameKey(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  // The function's address is public, so only a caller that knows the
  // secret key may start a run: the daily schedule sends it (see
  // patch_011). Anyone else is refused before any satellite quota is used.
  const expected = Deno.env.get("PIPELINE_KEY") ?? "";
  if (!expected) {
    return new Response(JSON.stringify({ error: "PIPELINE_KEY is not set. See patch_011 setup steps." }), { status: 500 });
  }
  if (!sameKey(req.headers.get("x-pipeline-key") ?? "", expected)) {
    return new Response(JSON.stringify({ error: "Not allowed" }), { status: 401 });
  }
  const started = Date.now();
  // Deleted fields stay in the table for the admin's history (patch_010),
  // but are never checked again.
  const { data: fields, error } = await supabase
    .from("fields")
    // "*" so a database without patch_012's maturity_days still works.
    .select("*")
    .is("deleted_at", null);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  const results: string[] = [];
  let newImages = 0;
  let failures = 0;
  let alertsCreated = 0;
  let advisoriesCreated = 0;
  let pushesSent = 0;
  const failed = async (field: Field, reason: string) => {
    failures++;
    await logEvent("pipeline.check_failed", { reason: reason.slice(0, 300) }, field);
  };

  for (const field of (fields ?? []) as Field[]) {
    if (!field.boundary_coords) {
      results.push(`${field.field_name}: no boundary saved, skipped`);
      continue;
    }
    const to = new Date();
    const { lat, lon } = polygonCentroid(field.boundary_coords);

    // What does this field already have? Used to (a) pick a 90-day window
    // for a field with nothing saved yet, and (b) avoid creating the same
    // alert again for an image date that was already checked on an
    // earlier run. Sentinel-2 passes every few days, so the 10-day window
    // returns the same latest image on several runs in a row.
    const [{ count: ndviCount }, { count: weatherCount }, { data: knownRows }] = await Promise.all([
      supabase.from("satellite_images").select("id", { count: "exact", head: true }).eq("field_id", field.id),
      supabase.from("weather_records").select("id", { count: "exact", head: true }).eq("field_id", field.id),
      supabase
        .from("satellite_images")
        .select("capture_date")
        .eq("field_id", field.id)
        .gte("capture_date", new Date(to.getTime() - HEAL_DAYS * DAY_MS).toISOString().slice(0, 10)),
    ]);
    const knownDates = new Set((knownRows ?? []).map((r: { capture_date: string }) => r.capture_date));
    const ndviDays = (ndviCount ?? 0) === 0 ? HEAL_DAYS : LOOKBACK_DAYS;
    const weatherDays = (weatherCount ?? 0) === 0 ? HEAL_DAYS : LOOKBACK_DAYS;
    const notes: string[] = [];
    if (ndviDays === HEAL_DAYS) notes.push("no satellite history, pulled 90 days");
    if (weatherDays === HEAL_DAYS) notes.push("no weather history, pulled 90 days");

    // Weather first, and every day of the window, not only today. Today's
    // value is partly a forecast, so saving the whole window each run also
    // replaces yesterday's partial number with the final one.
    let weatherReadings: Awaited<ReturnType<typeof fetchWeatherHistory>> = [];
    try {
      weatherReadings = await fetchWeatherHistory(lat, lon, weatherDays);
      const w = await saveWeatherReadings(supabase, field.id, weatherReadings);
      if (w.error) notes.push(`weather save failed: ${w.error}`);
    } catch (err) {
      notes.push(`weather fetch failed: ${(err as Error).message}`);
    }

    // 1. Ingestion
    let ndviResult: Awaited<ReturnType<typeof fetchNdviTimeSeries>>;
    try {
      const from = new Date(to.getTime() - ndviDays * DAY_MS);
      ndviResult = await fetchNdviTimeSeries(field.boundary_coords, from, to, field.area_hectares);
    } catch (err) {
      results.push(`${field.field_name}: satellite fetch failed: ${(err as Error).message}${notes.length ? ` [${notes.join("; ")}]` : ""}`);
      await failed(field, `Satellite fetch failed: ${(err as Error).message}`);
      continue;
    }

    // 2. Pre-processing: keep EVERY clear-enough day in the window, not
    // just the newest one. The old code looked only at the newest day, so
    // one cloudy pass threw away a clear pass from three days earlier.
    const usable = ndviResult.readings.filter((r) => r.cloudCoverPct <= CLOUD_COVER_LIMIT);
    const tooCloudy = ndviResult.readings.length - usable.length;

    const saved = await saveNdviReadings(supabase, field.id, usable, ndviResult.approximate);
    if (saved.warning) notes.push(saved.warning);
    if (saved.error) {
      results.push(`${field.field_name}: could not save NDVI: ${saved.error}`);
      await failed(field, `Could not save the reading: ${saved.error}`);
      continue;
    }

    if (usable.length === 0) {
      const reasons = ndviResult.skipped.length > 0
        ? `; ${ndviResult.skipped.map((s) => `${s.date}=${s.reason}`).join(", ")}`
        : "";
      results.push(
        `${field.field_name}: no clear pass in the last ${ndviDays} days (${tooCloudy} too cloudy${reasons})` +
          (notes.length ? ` [${notes.join("; ")}]` : ""),
      );
      continue;
    }
    if (ndviResult.approximate) notes.push(`approximate reading (field is ${field.area_hectares ?? "?"} ha)`);

    // 3. Anomaly detection runs on the newest usable image only, and only
    // if that image date is new. Older days in the window are history.
    const image = usable[usable.length - 1];
    const noteText = notes.length ? ` [${notes.join("; ")}]` : "";
    const isSmall = field.area_hectares != null && Number(field.area_hectares) < MIN_RELIABLE_HECTARES;
    const mask = isSmall ? SCL_ALWAYS_EXCLUDE : [...SCL_ALWAYS_EXCLUDE, ...SCL_RELAXED_FOR_SMALL_FIELDS];
    /** Part D with no drop. Best effort: a failure here never stops the run. */
    const weedsNoDrop = async (baselineNdvi: number | null) => {
      try {
        const w = await weedAdvisoryFor(field, image, ndviResult.approximate, mask, baselineNdvi);
        if (w.created) advisoriesCreated++;
        pushesSent += w.pushes;
        return w.note ? `; ${w.note}` : "";
      } catch (err) {
        return `; weed check failed: ${(err as Error).message}`;
      }
    };
    if (knownDates.has(image.date)) {
      results.push(`${field.field_name}: no new image (latest ${image.date} already checked), saved ${saved.saved}${noteText}`);
      continue;
    }
    newImages++;
    // A field that just got its first 90 days: treat it like a backfill.
    // Alerts should mean "just detected", not something from weeks ago.
    const ageDays = (to.getTime() - new Date(image.date).getTime()) / DAY_MS;
    if (ageDays > LOOKBACK_DAYS) {
      results.push(`${field.field_name}: saved ${saved.saved} past readings, newest ${image.date} too old to alert on${noteText}`);
      continue;
    }

    // Part E: "New satellite image for North plot". Kept in the app's
    // history; pushed only if the farmer turned that on (off by default).
    {
      const judged = judgeReading(findCrop(field.crop_type), field.planted_date, image.date, image.ndvi);
      const when = new Date(image.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
      const r = await createNotification(supabase, {
        farmerId: field.farmer_id,
        type: "new_image",
        title: `New satellite image for ${field.field_name}`,
        body: `A clear image from ${when}. Crop health: ${judged.word.toLowerCase()}.${ndviResult.approximate ? " This field is small, so the reading is approximate." : ""}`,
        link: `/fields/${field.id}`,
        priority: "normal",
        dedupeKey: `image:${field.id}:${image.date}`,
        fieldId: field.id,
        tag: `image-${field.id}`,
      });
      pushesSent += r.pushed;
    }

    // Baseline: this field's own readings BEFORE this image date.
    const { data: history } = await supabase
      .from("satellite_images")
      .select("ndvi_value")
      .eq("field_id", field.id)
      .lt("capture_date", image.date)
      .order("capture_date", { ascending: false })
      .limit(30);

    if (!history || history.length < 3) {
      const weedNote = await weedsNoDrop(null);
      results.push(`${field.field_name}: NDVI ${image.ndvi.toFixed(2)} saved, not enough history for a baseline yet${weedNote}${noteText}`);
      continue;
    }
    const baseline = history.reduce((sum, r) => sum + Number(r.ndvi_value), 0) / history.length;
    const dropPct = baseline > 0 ? ((baseline - image.ndvi) / baseline) * 100 : 0;

    if (dropPct < DROP_THRESHOLD_PCT) {
      const weedNote = await weedsNoDrop(baseline);
      results.push(`${field.field_name}: normal (NDVI ${image.ndvi.toFixed(2)}, baseline ${baseline.toFixed(2)})${weedNote}${noteText}`);
      continue;
    }

    // 4. Evidence: what else the satellite and the weather say about this
    // drop. Each part is best effort; a missing part is left empty.
    const growthStage = computeGrowthStage(field.crop_type, field.planted_date, new Date(image.date), field.maturity_days ?? null);
    const [spectral, weatherEv] = await Promise.all([
      fetchSpectralEvidence(field.boundary_coords, image.date, baseline, mask),
      fetchWeatherEvidence(supabase, field.id, lat, lon, image.date),
    ]);
    const crop = findCrop(field.crop_type);
    const evidence: DropEvidence = {
      ndvi: image.ndvi,
      baselineNdvi: baseline,
      dropPct,
      cloudPct: image.cloudCoverPct,
      clearPixels: spectral.clearPixels,
      approximate: ndviResult.approximate,
      areaHectares: field.area_hectares == null ? null : Number(field.area_hectares),
      ndviSd: spectral.ndviSd,
      shareBelow: spectral.shareBelow,
      ndmi: spectral.ndmi,
      ndre: spectral.ndre,
      rain7: weatherEv.rain7,
      rain14: weatherEv.rain14,
      rain30: weatherEv.rain30,
      rain14Normal: weatherEv.rain14Normal,
      rain30Normal: weatherEv.rain30Normal,
      daysSinceRain: weatherEv.daysSinceRain,
      tmax7: weatherEv.tmax7,
      stageFraction: growthStage?.fractionOfSeason ?? null,
      perennial: crop?.perennial === true,
    };
    // Part D: the weed signs feed the "weeds" cause. Best effort.
    if (field.crop_type) {
      try {
        const { result: weeds } = await checkWeeds(field, image, spectral, ndviResult.approximate);
        evidence.weedScore = weeds.score;
        evidence.weedReasons = weeds.signals.map((x) => x.reason);
      } catch (err) {
        console.warn(`weed check failed for ${field.field_name}: ${(err as Error).message}`);
      }
    }

    // 5. Every possible cause, ranked, with its reasons and advice. Part G:
    // a learned model re-weights the rules if one has been saved (it only is
    // once it beats the rules on farmers' answers); otherwise the rules alone.
    const { ranked, source: rankedBy, modelVersion } = rankCausesBest(evidence);
    const topCause = ranked[0];
    const cause = topCause.cause;
    const isExpectedSenescence = cause === "natural_senescence";
    const solutionText = adviceFor(cause, evidence);

    // 6. Alert, in plain words. The farmer sees "crop health", not "NDVI".
    const drop = dropPct.toFixed(0);
    const message = isExpectedSenescence
      ? `Crop health dropped ${drop}% below this field's usual level, which is normal close to harvest. ${solutionText}`
      : cause === "data_problem"
        ? `Crop health looks ${drop}% lower, but this image may be unreliable. ${solutionText}`
        : `Possible ${CAUSE_PHRASE[cause]}: crop health dropped ${drop}% below this field's usual level. ${solutionText}`;
    const severity = isExpectedSenescence || cause === "data_problem" ? "low" : dropPct > 30 ? "high" : "moderate";

    // The drop, cause, advice and alert are saved together in one database
    // transaction (patch_009), so a farmer can never get half an alert. The
    // same function refuses repeats: one alert per image date, and none
    // while this field already has an unanswered alert from the last 14 days.
    const causesPayload = ranked.map((c) => ({
      cause_type: c.cause,
      confidence_pct: c.pct,
      rank: c.rank,
      evidence: c.reasons,
      solution_text: adviceFor(c.cause, evidence),
      source: rankedBy,
      model_version: modelVersion,
    }));
    const evidencePayload = {
      ndvi: image.ndvi,
      baseline_ndvi: baseline,
      drop_pct: Number(dropPct.toFixed(1)),
      cloud_pct: image.cloudCoverPct,
      clear_pixels: spectral.clearPixels,
      is_approximate: ndviResult.approximate,
      ndvi_sd: spectral.ndviSd,
      share_below: spectral.shareBelow,
      ndmi: spectral.ndmi,
      ndre: spectral.ndre,
      rain_7d: weatherEv.rain7,
      rain_14d: weatherEv.rain14,
      rain_30d: weatherEv.rain30,
      rain_14d_normal: weatherEv.rain14Normal,
      rain_30d_normal: weatherEv.rain30Normal,
      days_since_rain: weatherEv.daysSinceRain,
      tmax_7d: weatherEv.tmax7,
      stage_fraction: evidence.stageFraction,
      days_since_planting: growthStage?.daysSincePlanting ?? null,
      rain_daily: weatherEv.rainDaily,
    };
    let { data: created, error: createErr } = await supabase.rpc("create_alert_v2", {
      p_field_id: field.id,
      p_date_detected: image.date,
      p_drop_pct: Number(dropPct.toFixed(1)),
      p_severity: severity,
      p_causes: causesPayload,
      p_evidence: evidencePayload,
      p_message_text: message,
    });
    // Database without patch_014 yet: save the top cause the old way.
    if (createErr && (createErr.code === "PGRST202" || /create_alert_v2/.test(createErr.message))) {
      ({ data: created, error: createErr } = await supabase.rpc("create_alert", {
        p_field_id: field.id,
        p_date_detected: image.date,
        p_drop_pct: Number(dropPct.toFixed(1)),
        p_severity: severity,
        p_cause_type: cause,
        p_confidence: topCause.pct,
        p_solution_text: solutionText,
        p_message_text: message,
      }));
    }
    if (createErr) {
      results.push(`${field.field_name}: ${drop}% drop found but the alert could not be saved: ${createErr.message}${noteText}`);
      await failed(field, `Alert could not be saved: ${createErr.message}`);
      continue;
    }
    const outcome = (created as { status?: string; open_since?: string } | null)?.status;
    if (outcome === "suppressed") {
      results.push(`${field.field_name}: ${drop}% drop, no new alert (one from ${(created as { open_since?: string }).open_since} is still unanswered)${noteText}`);
      continue;
    }
    if (outcome === "duplicate") {
      results.push(`${field.field_name}: ${drop}% drop already alerted for ${image.date}${noteText}`);
      continue;
    }
    alertsCreated++;
    results.push(
      `${field.field_name}: ${isExpectedSenescence ? "EXPECTED RIPENING" : "ALERT"} (${ranked.map((c) => `${c.cause} ${c.pct}%`).join(", ")}; ${drop}% drop)${noteText}`,
    );

    // Saved in the farmer's notification history, and sent the way they
    // chose. Ripening and a likely bad image are low priority: in the app
    // only, no buzz. A big drop is high priority: it can come through
    // quiet hours if the farmer allows that.
    const ids = created as { alert_id?: string; anomaly_id?: string } | null;
    const sent = await createNotification(supabase, {
      farmerId: field.farmer_id,
      type: "alert",
      title: isExpectedSenescence
        ? `${field.field_name}: normal ripening`
        : cause === "data_problem"
          ? `${field.field_name}: possible bad satellite image`
          : `${field.field_name}: possible ${CAUSE_PHRASE[cause]}`,
      body: `Crop health dropped ${drop}% below this field's usual level. Tap to see what to do.`,
      link: `/alerts?field=${field.id}${ids?.alert_id ? `&alert=${ids.alert_id}` : ""}`,
      priority: isExpectedSenescence || cause === "data_problem" ? "low" : severity === "high" ? "high" : "normal",
      dedupeKey: `alert:${ids?.anomaly_id ?? `${field.id}:${image.date}`}`,
      fieldId: field.id,
      anomalyId: ids?.anomaly_id ?? null,
      tag: `alert-${field.id}`,
    });
    pushesSent += sent.pushed;
  }

  // Part E: harvest and planting reminders, once a day, and tidy-up.
  const reminders = await sendReminders((fields ?? []) as Field[]);
  const { data: archived, error: archiveErr } = await supabase.rpc("archive_old_notifications", { p_days: 90 });
  if (archiveErr) console.warn("could not archive old notifications:", archiveErr.message);

  await logEvent("pipeline.run_finished", {
    reminders_sent: reminders,
    notifications_archived: typeof archived === "number" ? archived : 0,
    fields_checked: (fields ?? []).length,
    new_images: newImages,
    failures,
    alerts_created: alertsCreated,
    weed_advisories_created: advisoriesCreated,
    notifications_sent: pushesSent,
    duration_ms: Date.now() - started,
  });

  return new Response(JSON.stringify({ processed: results.length, results }), {
    headers: { "Content-Type": "application/json" },
  });
});
