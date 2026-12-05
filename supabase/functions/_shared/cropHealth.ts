// Crop health judged per crop. ONE file, used by both the web app and the
// server (field-frame draws the "Compared to this crop" map from it), so
// the words, the bar, the legend and the map picture always agree.
//
// It has no imports on purpose: Deno and Vite resolve imports differently,
// and a plain file works in both. Pass it the crop from crops.ts (findCrop).
//
// Why: a healthy bean field and a healthy coffee garden do not give the
// same NDVI, and young maize is supposed to be low. One scale for every
// crop made some crops always look worse than they are. Here a reading is
// compared with what is usual for THAT crop at THAT point in its season.
//
// The numbers are field averages from Sentinel-2 for smallholder fields.
// They are ESTIMATES. Sources and what still needs field checking are in
// docs/crop-ndvi-ranges.md. Part F of the project plan replaces them with
// numbers learned from Ugandan fields.

/** The parts of a crop (from crops.ts) this file needs. */
export type CropLike = { group: string; days: number; perennial?: boolean } | null | undefined;

/** Usual NDVI for a crop at one point in its season: the bottom of normal,
 *  a typical healthy field, and a very good field. */
export type NdviRange = { low: number; typical: number; high: number };

type Curve = [fraction: number, low: number, typical: number, high: number][];

// Seasonal crops: points through the season, as a share of the days from
// planting to harvest (0 = planting, 1 = harvest). In between, values are
// joined with straight lines.
const CURVES: Record<string, Curve> = {
  // Maize, sorghum, millet, rice. Peak around tasselling and silking.
  cereals: [
    [0, 0.12, 0.2, 0.32],
    [0.15, 0.18, 0.28, 0.42],
    [0.45, 0.35, 0.5, 0.7],
    [0.6, 0.4, 0.55, 0.78],
    [0.8, 0.32, 0.48, 0.7],
    [1, 0.18, 0.32, 0.55],
  ],
  // Beans and other pulses. Peak at flowering and pod filling, then a
  // drop as leaves yellow before harvest.
  pulses: [
    [0, 0.12, 0.2, 0.32],
    [0.3, 0.22, 0.35, 0.52],
    [0.65, 0.35, 0.5, 0.7],
    [0.85, 0.33, 0.48, 0.68],
    [1, 0.2, 0.33, 0.52],
  ],
  // Cassava, sweet potatoes, yams. The canopy stays green for months.
  roots: [
    [0, 0.12, 0.2, 0.32],
    [0.2, 0.25, 0.38, 0.55],
    [0.4, 0.38, 0.52, 0.72],
    [0.8, 0.38, 0.52, 0.72],
    [1, 0.3, 0.45, 0.65],
  ],
  // Vegetables: many are small plants with soil showing between them.
  vegetables: [
    [0, 0.12, 0.2, 0.32],
    [0.3, 0.22, 0.35, 0.52],
    [0.6, 0.32, 0.48, 0.68],
    [0.85, 0.32, 0.48, 0.68],
    [1, 0.25, 0.4, 0.6],
  ],
};

// Trees and long-lived crops (coffee, bananas, tea, fruit trees). They stay
// green all year, so one range, lower while still young.
const PERENNIAL_YOUNG: NdviRange = { low: 0.25, typical: 0.38, high: 0.6 };
const PERENNIAL_MATURE: NdviRange = { low: 0.35, typical: 0.48, high: 0.7 };

const CURVE_FOR_GROUP: Record<string, keyof typeof CURVES> = {
  Cereals: "cereals",
  "Beans and pulses": "pulses",
  "Roots and tubers": "roots",
  Vegetables: "vegetables",
  // Seasonal cash and oil crops (cotton, tobacco, sunflower, simsim) grow
  // and ripen much like cereals.
  "Cash crops": "cereals",
  "Oil crops": "cereals",
};

/** Long crops that are not trees (sugarcane, pineapples): treated like
 *  perennials, because their canopy stays up for well over a year. */
const LONG_SEASON_DAYS = 365;

/**
 * What is usual for this crop at this age. Null when it cannot be judged
 * fairly: crop not on the list, no planting date, a reading from before
 * planting, or long after the expected harvest (the field is probably
 * harvested or replanted). Callers then fall back to the plain scale.
 */
export function expectedNdvi(crop: CropLike, daysSincePlanting: number | null): NdviRange | null {
  if (!crop) return null;
  const longLived = crop.perennial || crop.days >= LONG_SEASON_DAYS || crop.group === "Fodder" || crop.group === "Bananas";
  // An old coffee or banana garden often has no planting date. It stays
  // green all year, so it can still be judged: as an established garden.
  if (longLived && daysSincePlanting === null) return PERENNIAL_MATURE;
  if (daysSincePlanting === null || !Number.isFinite(daysSincePlanting) || daysSincePlanting < 0) return null;
  if (longLived) return daysSincePlanting < crop.days ? PERENNIAL_YOUNG : PERENNIAL_MATURE;
  const key = CURVE_FOR_GROUP[crop.group];
  if (!key) return null;
  const f = daysSincePlanting / crop.days;
  if (f > 1.2) return null;
  const curve = CURVES[key];
  const x = Math.min(f, 1);
  for (let i = 1; i < curve.length; i++) {
    const [f1, l1, t1, h1] = curve[i];
    const [f0, l0, t0, h0] = curve[i - 1];
    if (x <= f1) {
      const t = (x - f0) / (f1 - f0);
      const mix = (a: number, b: number) => Math.round((a + (b - a) * t) * 1000) / 1000;
      return { low: mix(l0, l1), typical: mix(t0, t1), high: mix(h0, h1) };
    }
  }
  const [, l, t, h] = curve[curve.length - 1];
  return { low: l, typical: t, high: h };
}

/** Days between planting and a reading's date ("YYYY-MM-DD"). */
export function daysBetween(plantedDate: string | null | undefined, readingDate: string): number | null {
  if (!plantedDate) return null;
  const a = Date.parse(plantedDate + "T00:00:00Z");
  const b = Date.parse(readingDate.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.floor((b - a) / 86_400_000);
}

/**
 * Points that turn a reading into a 0 to 100 health score for one crop and
 * stage, joined with straight lines. At the bottom of the usual range the
 * crop is still "Good"; a typical healthy field is "Very good".
 */
export function scoreStops(e: NdviRange): [ndvi: number, score: number][] {
  return [
    [0, 0],
    [e.low * 0.5, 15],
    [e.low * 0.75, 35],
    [e.low, 55],
    [e.typical, 80],
    [e.high, 100],
  ];
}

/** The plain scale used when a crop cannot be judged on its own terms:
 *  0.8 and above counts as 100. Keeps the old words exactly as they were. */
export const RAW_FULL_SCALE = 0.8;

/** Health from 0 to 100. With an expected range, compared with this crop
 *  at this stage; without one, on the plain scale. */
export function healthScore(ndvi: number, expected: NdviRange | null): number {
  const v = Number.isFinite(ndvi) ? ndvi : 0;
  if (!expected) return Math.round(Math.max(0, Math.min(1, v / RAW_FULL_SCALE)) * 100);
  const stops = scoreStops(expected);
  if (v <= 0) return 0;
  for (let i = 1; i < stops.length; i++) {
    const [x1, s1] = stops[i];
    const [x0, s0] = stops[i - 1];
    if (v <= x1) return Math.round(s0 + ((v - x0) / (x1 - x0)) * (s1 - s0));
  }
  return 100;
}

export type HealthWord = "Poor" | "Fair" | "Good" | "Very good";

/** One word for a 0 to 100 score. On the plain scale these are the same
 *  cut-offs as before (NDVI 0.2, 0.4 and 0.6). */
export function scoreWord(score: number): HealthWord {
  if (score < 25) return "Poor";
  if (score < 50) return "Fair";
  if (score < 75) return "Good";
  return "Very good";
}

/** Everything about one reading for one field, in one call. */
export function judgeReading(
  crop: CropLike,
  plantedDate: string | null | undefined,
  readingDate: string,
  ndvi: number,
): { score: number; word: HealthWord; expected: NdviRange | null; comparedToCrop: boolean } {
  const expected = expectedNdvi(crop, daysBetween(plantedDate, readingDate));
  const score = healthScore(ndvi, expected);
  return { score, word: scoreWord(score), expected, comparedToCrop: expected !== null };
}
