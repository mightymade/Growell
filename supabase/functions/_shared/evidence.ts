// Collects the evidence for one drop in crop health, so the cause rules
// (causes.ts) have more to go on than one day's rain. Every part is best
// effort: if a request fails, that part is left empty (null) and the rules
// work with what is there. A missing part never stops an alert.
//
// What is collected (see docs/cause-rules.md for why each one matters):
//   from Sentinel-2, on the same date and with the same cloud mask as the
//   reading: NDMI (leaf moisture), NDRE (red edge, chlorophyll), how
//   uneven the field is (spread of NDVI), and the share of the field more
//   than 20% below its usual level;
//   from the weather saved for the field: rain over 7, 14 and 30 days and
//   days since a good rain;
//   from Open-Meteo: usual rain for the same days of the year over the last
//   10 years, and the hottest day of the last week.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAccessToken } from "./sentinel.ts";
import { sentinelFetch } from "./sentinelBudget.ts";

const DAY = 86_400_000;
/** A day with at least this much rain counts as "a good rain". */
const GOOD_RAIN_MM = 5;
/** Years of past weather used for "usual rain". */
const NORMAL_YEARS = 10;

export type SpectralEvidence = {
  ndviSd: number | null;
  shareBelow: number | null;
  ndmi: number | null;
  ndre: number | null;
  clearPixels: number | null;
};

export type WeatherEvidence = {
  rain7: number | null;
  rain14: number | null;
  rain30: number | null;
  rain14Normal: number | null;
  rain30Normal: number | null;
  daysSinceRain: number | null;
  tmax7: number | null;
  /** Rain on each of the last 30 days, oldest first, for the chart in the app. */
  rainDaily: { date: string; mm: number }[];
};

/**
 * Per clear pixel: NDVI, NDMI, NDRE, and 1 if NDVI is more than 20% below
 * the field's usual level. Cloud goes in dataMask here (unlike the main
 * reading in sentinel.ts) because only clear pixels should count towards
 * the spread and the shares; the cloud share itself comes from the main
 * reading.
 */
function evidenceScript(badSclClasses: number[], baseline: number): string {
  const threshold = (baseline * 0.8).toFixed(4);
  return `
//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B05", "B08", "B8A", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "data", bands: 4 },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function nd(a, b) { const s = a + b; return s === 0 ? 0 : (a - b) / s; }
function evaluatePixel(s) {
  const ndvi = nd(s.B08, s.B04);
  const clear = [${badSclClasses.join(", ")}].indexOf(s.SCL) !== -1 ? 0 : 1;
  const valid = (s.B08 + s.B04) === 0 ? 0 : 1;
  return {
    data: [ndvi, nd(s.B8A, s.B11), nd(s.B8A, s.B05), ndvi < ${threshold} ? 1 : 0],
    dataMask: [s.dataMask * clear * valid]
  };
}
`;
}

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Reads the four bands for one date. Never throws: returns nulls on failure. */
export async function fetchSpectralEvidence(
  boundary: GeoJSON.Polygon,
  date: string,
  baselineNdvi: number,
  badSclClasses: number[],
): Promise<SpectralEvidence> {
  const empty: SpectralEvidence = { ndviSd: null, shareBelow: null, ndmi: null, ndre: null, clearPixels: null };
  try {
    const token = await getAccessToken();
    const res = await sentinelFetch("https://sh.dataspace.copernicus.eu/statistics/v1", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        input: {
          bounds: { geometry: boundary, properties: { crs: "http://www.opengis.net/def/crs/EPSG/0/4326" } },
          data: [{ type: "sentinel-2-l2a", dataFilter: { mosaickingOrder: "leastCC", maxCloudCoverage: 80 } }],
        },
        aggregation: {
          timeRange: { from: `${date}T00:00:00Z`, to: `${date}T23:59:59Z` },
          aggregationInterval: { of: "P1D" },
          evalscript: evidenceScript(badSclClasses, baselineNdvi),
          size: [64, 64],
        },
      }),
    });
    if (!res.ok) {
      console.warn(`evidence request failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
      return empty;
    }
    const json = await res.json();
    const bands = json?.data?.[0]?.outputs?.data?.bands;
    if (!bands) return empty;
    const sample = num(bands.B0?.stats?.sampleCount) ?? 0;
    const noData = num(bands.B0?.stats?.noDataCount) ?? 0;
    return {
      ndviSd: num(bands.B0?.stats?.stDev),
      ndmi: num(bands.B1?.stats?.mean),
      ndre: num(bands.B2?.stats?.mean),
      shareBelow: num(bands.B3?.stats?.mean),
      clearPixels: Math.max(0, sample - noData),
    };
  } catch (err) {
    console.warn("evidence request failed:", (err as Error).message);
    return empty;
  }
}

const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Sums rain over the `days` days ending on `end` (inclusive). */
function sumWindow(rows: { date: string; mm: number }[], end: string, days: number): number | null {
  const endT = Date.parse(end + "T00:00:00Z");
  const startT = endT - (days - 1) * DAY;
  const inWin = rows.filter((r) => {
    const t = Date.parse(r.date + "T00:00:00Z");
    return t >= startT && t <= endT;
  });
  // Most days must be known, or the sum would look drier than it was.
  if (inWin.length < days * 0.8) return null;
  return inWin.reduce((s, r) => s + r.mm, 0);
}

/** Rain from the field's saved weather, usual rain and heat from Open-Meteo. Never throws. */
export async function fetchWeatherEvidence(
  db: SupabaseClient,
  fieldId: string,
  lat: number,
  lon: number,
  imageDate: string,
): Promise<WeatherEvidence> {
  const endT = Date.parse(imageDate + "T00:00:00Z");
  const out: WeatherEvidence = {
    rain7: null, rain14: null, rain30: null, rain14Normal: null, rain30Normal: null, daysSinceRain: null, tmax7: null, rainDaily: [],
  };

  // 1. The field's own saved rain, last 30 days up to the image date.
  try {
    const { data } = await db
      .from("weather_records")
      .select("record_date, rainfall_mm")
      .eq("field_id", fieldId)
      .gte("record_date", isoDay(endT - 29 * DAY))
      .lte("record_date", imageDate)
      .order("record_date", { ascending: true });
    const rows = (data ?? []).map((r: { record_date: string; rainfall_mm: number | null }) => ({ date: r.record_date, mm: Number(r.rainfall_mm ?? 0) }));
    out.rainDaily = rows;
    out.rain7 = sumWindow(rows, imageDate, 7);
    out.rain14 = sumWindow(rows, imageDate, 14);
    out.rain30 = sumWindow(rows, imageDate, 30);
    const lastGood = [...rows].reverse().find((r) => r.mm >= GOOD_RAIN_MM);
    if (rows.length >= 7) {
      out.daysSinceRain = lastGood ? Math.round((endT - Date.parse(lastGood.date + "T00:00:00Z")) / DAY) : rows.length;
    }
  } catch (err) {
    console.warn("saved weather read failed:", (err as Error).message);
  }

  // 2. Usual rain: the same 14 and 30 days in each of the last 10 years.
  try {
    const year = new Date(endT).getUTCFullYear();
    const start = `${year - NORMAL_YEARS}-01-01`;
    const end = `${year - 1}-12-31`;
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${start}&end_date=${end}&daily=precipitation_sum&timezone=UTC`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const rows = (json?.daily?.time ?? []).map((d: string, i: number) => ({ date: d, mm: Number(json.daily.precipitation_sum[i] ?? 0) }));
      const md = imageDate.slice(5);
      const sums14: number[] = [];
      const sums30: number[] = [];
      for (let y = year - NORMAL_YEARS; y < year; y++) {
        // 29 February in a year without one: use 28 February.
        const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
        const dayEnd = md === "02-29" && !leap ? `${y}-02-28` : `${y}-${md}`;
        const s14 = sumWindow(rows, dayEnd, 14);
        const s30 = sumWindow(rows, dayEnd, 30);
        if (s14 !== null) sums14.push(s14);
        if (s30 !== null) sums30.push(s30);
      }
      const mean = (a: number[]) => (a.length >= 5 ? a.reduce((s, v) => s + v, 0) / a.length : null);
      out.rain14Normal = mean(sums14);
      out.rain30Normal = mean(sums30);
    } else {
      console.warn(`usual rain request failed (${res.status})`);
    }
  } catch (err) {
    console.warn("usual rain request failed:", (err as Error).message);
  }

  // 3. Hottest day in the 7 days up to the image.
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&start_date=${isoDay(endT - 6 * DAY)}&end_date=${imageDate}&daily=temperature_2m_max&timezone=UTC`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const temps = (json?.daily?.temperature_2m_max ?? []).filter((v: unknown) => Number.isFinite(Number(v)) && v !== null).map(Number);
      out.tmax7 = temps.length > 0 ? Math.max(...temps) : null;
    }
  } catch (err) {
    console.warn("heat request failed:", (err as Error).message);
  }

  return out;
}
