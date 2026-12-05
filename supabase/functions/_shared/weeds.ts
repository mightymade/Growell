// Possible weeds: crops that look green because of weeds. Pure code with
// no imports, so the daily job (Deno), the tests (Node) and the app can all
// use it.
//
// Be clear about the limit: a Sentinel-2 pixel is 10 m by 10 m, so in a
// smallholder field the satellite cannot see a weed. What it can see is
// greenness that does not fit the crop: too green too early, green when the
// field should be bare, or green that the red-edge band does not back up.
// So this check never says "you have weeds". It says the field looks
// different from what the crop should look like, and asks the farmer to walk
// the field. The answers they give are the labelled data Part G learns from.
//
// Every threshold here is an ESTIMATE from general remote sensing and crop
// knowledge, explained in docs/weeds.md. Part F replaces them with numbers
// learned from Ugandan fields and farmers' answers.

/** The parts of the crop ranges (cropHealth.ts) this file needs. */
export type ExpectedRange = { low: number; typical: number; high: number };

export type WeedInput = {
  /** Crop name as the farmer sees it, for the message. */
  cropName: string | null;
  /** Days from planting to harvest for this crop. Null if unknown. */
  cropDays: number | null;
  /** Coffee, bananas, napier and other crops that stay up for years. */
  longLived: boolean;
  /** Days since the planting date. Negative: the date is still ahead. Null: no date. */
  daysSincePlanting: number | null;
  /** What is usual for this crop at this age (cropHealth.expectedNdvi). */
  expected: ExpectedRange | null;
  ndvi: number;
  /** Red-edge index (B8A, B05). Follows leaf colour (chlorophyll). */
  ndre: number | null;
  /** Spread of NDVI across the field's clear pixels. */
  ndviSd: number | null;
  /** The previous weed check on this field, if any. */
  previous: { ndvi: number; ndviSd: number | null; daysAgo: number } | null;
  /** Answers of "yes, weeds" from farmers growing the same crop nearby, last 30 days. A count only. */
  nearbyReports: number;
  /** Data quality: share of the field under cloud, 0 to 100. */
  cloudPct: number | null;
  /** The reading came from a small square at the field's centre. */
  approximate: boolean;
  clearPixels: number | null;
};

export type WeedSignalKey = "too_green_early" | "green_when_bare" | "red_edge_low" | "more_uneven" | "nearby_reports";

export type WeedSignal = { key: WeedSignalKey; score: number; reason: string };

export type WeedLevel = "none" | "low" | "medium";

export type WeedResult = {
  /** 0 to 1. Signals combined so that two weak signs add up, but never past 1. */
  score: number;
  /** How sure the app is. Never "high": the satellite cannot see weeds directly. */
  level: WeedLevel;
  signals: WeedSignal[];
  /** Why the check did not run, when it could not judge this reading. */
  skipped: string | null;
};

/** Show an advisory from this score up. */
export const ADVISE_FROM = 0.45;
/** "Medium" from this score up. */
export const MEDIUM_FROM = 0.6;
/** At most one advisory per field in this many days. */
export const ADVISORY_EVERY_DAYS = 21;
/** Red-edge compared with NDVI below this is low for the greenness (same line as the nutrient rule). */
export const RED_EDGE_RATIO_LOW = 0.45;

const has = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const weeks = (days: number) => Math.max(1, Math.round(days / 7));
const crop = (i: WeedInput) => (i.cropName ? i.cropName.toLowerCase() : "this crop");

// ---- One function per signal -------------------------------------------------

/** 1. Too green too early: 2 to 5 weeks after planting, greener than a very
 *  good field of this crop at this age. The crop is still small, so the
 *  extra green is probably something else. */
export function signalTooGreenEarly(i: WeedInput): WeedSignal | null {
  if (i.longLived || !i.expected || !has(i.daysSincePlanting)) return null;
  if (i.daysSincePlanting < 14 || i.daysSincePlanting > 35) return null;
  const over = i.ndvi - i.expected.high;
  if (over <= 0) return null;
  const strength = clamp01(over / 0.15);
  return {
    key: "too_green_early",
    score: 0.35 + 0.35 * strength,
    reason: `Planted about ${weeks(i.daysSincePlanting)} weeks ago, but the field is greener than young ${crop(i)} usually is. The crop is still small, so the extra green may be weeds.`,
  };
}

/** 2. Green when the field should be bare: before the planting date, or
 *  well after the usual harvest. */
export function signalGreenWhenBare(i: WeedInput): WeedSignal | null {
  if (i.longLived || !has(i.daysSincePlanting)) return null;
  if (i.daysSincePlanting < 0 && i.ndvi >= 0.4) {
    return {
      key: "green_when_bare",
      score: 0.3 + 0.3 * clamp01((i.ndvi - 0.4) / 0.2),
      reason: "The planting date is still ahead, but the field is already green. Before planting this is usually weeds or grass.",
    };
  }
  if (has(i.cropDays) && i.daysSincePlanting > i.cropDays * 1.15 && i.daysSincePlanting <= i.cropDays + 120 && i.ndvi >= 0.45) {
    const late = weeks(i.daysSincePlanting - i.cropDays);
    return {
      key: "green_when_bare",
      score: 0.3 + 0.25 * clamp01((i.ndvi - 0.45) / 0.2),
      reason: `The usual harvest time for ${crop(i)} was about ${late} weeks ago, but the field is still green. This can be weeds, or a new crop that is not in Growell yet.`,
    };
  }
  return null;
}

/** 3. Looks healthy, but the red edge does not back it up. Weeds and a
 *  mixed canopy can keep the field green while the crop itself is weak. */
export function signalRedEdgeLow(i: WeedInput): WeedSignal | null {
  if (!has(i.ndre) || i.ndvi < 0.3) return null;
  const looksFine = i.expected ? i.ndvi >= i.expected.low : i.ndvi >= 0.45;
  if (!looksFine) return null;
  const ratio = i.ndre / i.ndvi;
  if (ratio >= RED_EDGE_RATIO_LOW) return null;
  return {
    key: "red_edge_low",
    score: 0.2 + 0.15 * clamp01((RED_EDGE_RATIO_LOW - ratio) / 0.15),
    reason: "The field looks green, but the red-edge reading, which follows the crop's leaf colour, is lower than this greenness usually gives. Weeds mixed with a weaker crop can do this.",
  };
}

/** 4. The field became more uneven while its overall greenness stayed the
 *  same. Growth makes a field greener, not patchier; weed patches can do it. */
export function signalMoreUneven(i: WeedInput): WeedSignal | null {
  const p = i.previous;
  if (!p || !has(p.ndviSd) || !has(i.ndviSd) || p.ndvi <= 0) return null;
  if (p.daysAgo < 5 || p.daysAgo > 40) return null;
  // Near harvest a field dries unevenly on its own.
  if (!i.longLived && has(i.cropDays) && has(i.daysSincePlanting) && i.daysSincePlanting >= i.cropDays * 0.75) return null;
  const meanChange = Math.abs(i.ndvi - p.ndvi) / p.ndvi;
  const rise = i.ndviSd - p.ndviSd;
  if (meanChange >= 0.08 || rise < 0.04 || i.ndviSd < 0.08) return null;
  return {
    key: "more_uneven",
    score: 0.2 + 0.15 * clamp01((rise - 0.04) / 0.06),
    reason: "Since the last clear image the field has become patchier, while its overall greenness stayed the same. Weed patches can do this.",
  };
}

/** 5. Farmers growing the same crop nearby said they found weeds. Only a
 *  count is used, never whose fields they were. Kept light on purpose. */
export function signalNearbyReports(i: WeedInput): WeedSignal | null {
  if (i.nearbyReports <= 0) return null;
  return {
    key: "nearby_reports",
    score: Math.min(0.15, 0.06 * i.nearbyReports),
    reason: `Other farmers growing ${crop(i)} nearby found weeds in the last month.`,
  };
}

export const WEED_SIGNALS = [signalTooGreenEarly, signalGreenWhenBare, signalRedEdgeLow, signalMoreUneven, signalNearbyReports];

/** Readings the check should not judge: too cloudy, too few pixels, or only
 *  a centre square of a small field (land around it mixes in). */
export function weedSkipReason(i: WeedInput): string | null {
  if (i.approximate) return "The reading only covers a small square at the field's centre.";
  if (has(i.cloudPct) && i.cloudPct > 30) return "Too much cloud over the field.";
  if (has(i.clearPixels) && i.clearPixels < 6) return "Too few clear satellite pixels.";
  return null;
}

/**
 * All five signals, combined. Each signal is a chance from 0 to 1; together
 * they are combined as 1 - (1 - a)(1 - b)..., so two weak signs add up but the
 * score never passes 1. Nearby reports alone never raise an advisory: there
 * must be a sign from this field's own image.
 */
export function weedCheck(i: WeedInput): WeedResult {
  const skipped = weedSkipReason(i);
  if (skipped) return { score: 0, level: "none", signals: [], skipped };
  const signals = WEED_SIGNALS.map((f) => f(i)).filter((s): s is WeedSignal => s !== null).sort((a, b) => b.score - a.score);
  const fromField = signals.some((s) => s.key !== "nearby_reports");
  const score = fromField ? 1 - signals.reduce((left, s) => left * (1 - s.score), 1) : 0;
  const rounded = Math.round(score * 100) / 100;
  const level: WeedLevel = rounded >= MEDIUM_FROM ? "medium" : rounded >= ADVISE_FROM ? "low" : "none";
  return { score: rounded, level, signals: fromField ? signals : [], skipped: null };
}

/** The advisory's words, from the strongest sign. Always ends by asking the
 *  farmer to check, because this is a guess from space. */
export function weedAdvisoryText(i: WeedInput, r: WeedResult): { title: string; message: string } {
  const c = crop(i);
  const top = r.signals[0]?.key;
  const field = i.cropName ? `Your ${c} field` : "Your field";
  switch (top) {
    case "too_green_early":
      return {
        title: "Possible weeds",
        message: `${field} looks greener than young ${c} usually does. This can mean weeds. Walk the field to check, and weed early while the weeds are small.`,
      };
    case "green_when_bare":
      return has(i.daysSincePlanting) && i.daysSincePlanting < 0
        ? {
            title: "Possible weeds before planting",
            message: `${field} is already green before the planting date. This is usually weeds or grass. Walk the field to check, and clear it before you plant.`,
          }
        : {
            title: "Field still green after harvest time",
            message: `${field} is still green after the usual harvest time. This can be weeds. If you planted a new crop, update the planting date in Growell. If not, walk the field to check.`,
          };
    default:
      return {
        title: "Possible weeds",
        message: `${field} looks green, but some signs suggest the crop may be weaker than it looks. This can mean weeds. Walk the field to check.`,
      };
  }
}
