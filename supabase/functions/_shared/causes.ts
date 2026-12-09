// Why did crop health drop? Scores every possible cause from the evidence
// collected for the drop, and ranks them. Pure code with no imports, so
// the daily job (Deno), the tests (Node) and the app can all use it.
//
// Every rule is a small named function that returns a score and the
// plain-English reasons behind it. The thresholds are ESTIMATES from
// general crop and remote sensing knowledge, explained in
// docs/cause-rules.md. Part F of the project replaces them with numbers
// learned from farmers' answers in Uganda, and Part G with a model.

export const CAUSE_KEYS = [
  "drought",
  "excess_rainfall",
  "pest_disease",
  "nutrient",
  "weeds",
  "natural_senescence",
  "harvest_or_clearing",
  "data_problem",
  "boundary",
] as const;
export type CauseKey = (typeof CAUSE_KEYS)[number];

/** How each cause reads for a farmer. */
export const CAUSE_NAME: Record<CauseKey, string> = {
  drought: "Not enough water",
  excess_rainfall: "Too much water or flooding",
  pest_disease: "Pests or disease",
  nutrient: "Lacks nutrients (yellowing)",
  weeds: "Weeds competing",
  natural_senescence: "Normal ripening",
  harvest_or_clearing: "Harvested, cut or cleared",
  data_problem: "Cloud, haze or a bad reading",
  boundary: "Boundary includes other land",
};

/** Everything known about one drop. Any part can be missing (null). */
export type DropEvidence = {
  ndvi: number;
  baselineNdvi: number;
  dropPct: number;
  /** Share of the field hidden by cloud or shadow on this image, 0 to 100. */
  cloudPct: number | null;
  /** Clear pixels used for this reading. */
  clearPixels: number | null;
  /** The reading came from a small square at the field's centre. */
  approximate: boolean;
  areaHectares: number | null;
  /** Spread of NDVI across the field's clear pixels. */
  ndviSd: number | null;
  /** Share of the field (0 to 1) more than 20% below its usual level. */
  shareBelow: number | null;
  /** Moisture index (B8A, B11). Low means dry leaves. */
  ndmi: number | null;
  /** Red-edge index (B8A, B05). Falls with yellowing. */
  ndre: number | null;
  rain7: number | null;
  rain14: number | null;
  rain30: number | null;
  /** Usual rain for the same 14 and 30 days of the year at this place. */
  rain14Normal: number | null;
  rain30Normal: number | null;
  /** Days since a day with 5 mm of rain or more. */
  daysSinceRain: number | null;
  /** Hottest day in the last 7 days, degrees C. */
  tmax7: number | null;
  /** Share of the season gone (0 = planting, 1 = expected harvest). Null for trees or no date. */
  stageFraction: number | null;
  perennial: boolean;
  /** Possible-weeds score from weeds.ts (0 to 1), and its reasons. Optional. */
  weedScore?: number | null;
  weedReasons?: string[];
};

export type CauseScore = { cause: CauseKey; score: number; reasons: string[] };
export type RankedCause = { cause: CauseKey; pct: number; rank: number; reasons: string[] };

const r1 = (v: number) => Math.round(v);
const has = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);

/** How the last 14 days of rain compare with normal: below 1 is drier. */
function rainRatio(e: DropEvidence): number | null {
  if (!has(e.rain14) || !has(e.rain14Normal) || e.rain14Normal < 5) return null;
  return e.rain14 / e.rain14Normal;
}

/** The drop covers most of the field, not patches. */
const fieldWide = (e: DropEvidence) => has(e.shareBelow) && e.shareBelow >= 0.6;
/** The drop is in patches: part of the field is clearly worse than the rest. */
const patchy = (e: DropEvidence) =>
  has(e.shareBelow) && e.shareBelow >= 0.1 && e.shareBelow < 0.6 && (!has(e.ndviSd) || e.ndviSd >= 0.06);

// ---- One rule per cause ----------------------------------------------------

export function ruleDataProblem(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.05;
  if (has(e.cloudPct) && e.cloudPct > 30) {
    s += 0.6;
    reasons.push(`About ${r1(e.cloudPct)}% of the field was under cloud or shadow in this image.`);
  } else if (has(e.cloudPct) && e.cloudPct > 15) {
    s += 0.25;
    reasons.push(`Some cloud or haze over the field (${r1(e.cloudPct)}%).`);
  }
  if (has(e.clearPixels) && e.clearPixels < 6) {
    s += 0.35;
    reasons.push("Only a few clear satellite pixels covered the field.");
  }
  if (e.approximate) {
    s += 0.2;
    reasons.push("This reading comes from a small square at the field's centre, not your whole boundary.");
  }
  if (e.dropPct >= 45 && has(e.cloudPct) && e.cloudPct > 10) {
    s += 0.15;
    reasons.push("A very sudden, very large drop is often a bad image rather than the crop.");
  }
  return { cause: "data_problem", score: s, reasons };
}

export function ruleDrought(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.05;
  const ratio = rainRatio(e);
  if (ratio !== null && ratio < 0.4) {
    s += 0.6;
    reasons.push(`Only ${r1(e.rain14!)} mm of rain in 14 days. Usual here is about ${r1(e.rain14Normal!)} mm.`);
  } else if (ratio !== null && ratio < 0.7) {
    s += 0.3;
    reasons.push(`Less rain than usual: ${r1(e.rain14!)} mm in 14 days, usual about ${r1(e.rain14Normal!)} mm.`);
  } else if (ratio === null && has(e.rain14) && e.rain14 < 10) {
    s += 0.35;
    reasons.push(`Only ${r1(e.rain14)} mm of rain in the last 14 days.`);
  }
  if (has(e.daysSinceRain) && e.daysSinceRain >= 10) {
    s += 0.3;
    reasons.push(`No good rain for ${e.daysSinceRain} days.`);
  } else if (has(e.daysSinceRain) && e.daysSinceRain >= 7) {
    s += 0.15;
    reasons.push(`No good rain for ${e.daysSinceRain} days.`);
  }
  if (has(e.ndmi) && e.ndmi < 0.05) {
    s += 0.25;
    reasons.push("The satellite's moisture reading for the leaves is low.");
  }
  if (has(e.tmax7) && e.tmax7 >= 30) {
    s += 0.1;
    reasons.push(`Hot days, up to ${r1(e.tmax7)} °C.`);
  }
  if (s > 0.3 && fieldWide(e)) {
    s += 0.1;
    reasons.push("The drop covers most of the field, as dry weather usually does.");
  }
  return { cause: "drought", score: s, reasons };
}

export function ruleExcessRain(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.03;
  const ratio = rainRatio(e);
  if (has(e.rain7) && e.rain7 >= 60) {
    s += 0.55;
    reasons.push(`Heavy rain: ${r1(e.rain7)} mm in the last 7 days.`);
  } else if (has(e.rain7) && e.rain7 >= 35) {
    s += 0.3;
    reasons.push(`A lot of rain: ${r1(e.rain7)} mm in the last 7 days.`);
  }
  if (ratio !== null && ratio >= 1.8) {
    s += 0.25;
    reasons.push(`Much more rain than usual: ${r1(e.rain14!)} mm in 14 days, usual about ${r1(e.rain14Normal!)} mm.`);
  }
  if (s > 0.2 && patchy(e)) {
    s += 0.15;
    reasons.push("Only part of the field dropped, which fits water standing in low spots.");
  }
  return { cause: "excess_rainfall", score: s, reasons };
}

export function rulePestDisease(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.12;
  if (patchy(e)) {
    s += 0.4;
    reasons.push(`The drop is in patches: about ${r1(e.shareBelow! * 100)}% of the field is clearly worse than the rest.`);
  }
  const ratio = rainRatio(e);
  if (ratio !== null && ratio >= 0.7 && ratio <= 1.5) {
    s += 0.25;
    reasons.push("Rain has been about normal, so the weather does not explain the drop.");
  } else if (ratio === null && has(e.rain14) && e.rain14 >= 10 && (!has(e.rain7) || e.rain7 < 35)) {
    s += 0.15;
    reasons.push("There has been some rain, so dry weather is less likely.");
  }
  return { cause: "pest_disease", score: s, reasons };
}

export function ruleNutrient(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.05;
  // Red-edge falls faster than NDVI when leaves turn yellow (less chlorophyll).
  if (has(e.ndre) && e.ndvi > 0.2 && e.ndre / e.ndvi < 0.45) {
    s += 0.35;
    reasons.push("The red-edge reading is low for this greenness, which often means yellowing leaves.");
  }
  const ratio = rainRatio(e);
  if (fieldWide(e) && e.dropPct < 25 && (ratio === null || (ratio >= 0.7 && ratio <= 1.5))) {
    s += 0.15;
    reasons.push("A gentle drop across the whole field with normal rain can mean the soil is running short of nutrients.");
  }
  if (has(e.stageFraction) && e.stageFraction >= 0.3 && e.stageFraction <= 0.7) {
    s += 0.05;
  }
  return { cause: "nutrient", score: s, reasons };
}

export function ruleWeeds(e: DropEvidence): CauseScore {
  // Weeds rarely cause a drop: they keep a field green rather than browning
  // it. The real signs come from the weed check (weeds.ts, Part D).
  const reasons: string[] = [];
  let s = 0.03;
  if (has(e.stageFraction) && e.stageFraction < 0.35 && has(e.ndviSd) && e.ndviSd >= 0.1 && e.dropPct < 25) {
    s += 0.12;
    reasons.push("Early in the season the field looks uneven, which weeds can cause.");
  }
  if (has(e.weedScore) && e.weedScore > 0) {
    s += 0.5 * e.weedScore;
    reasons.push(...(e.weedReasons ?? []));
  }
  return { cause: "weeds", score: s, reasons };
}

export function ruleRipening(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0;
  if (!e.perennial && has(e.stageFraction)) {
    if (e.stageFraction >= 0.85) {
      s += 0.8;
      reasons.push(`The crop is ${r1(e.stageFraction * 100)}% of the way to harvest, when leaves dry naturally.`);
    } else if (e.stageFraction >= 0.75) {
      s += 0.4;
      reasons.push(`The crop is ${r1(e.stageFraction * 100)}% of the way to harvest, when leaves start to dry.`);
    }
    if (s > 0 && fieldWide(e)) s += 0.1;
  }
  return { cause: "natural_senescence", score: s, reasons };
}

export function ruleHarvest(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.02;
  if (e.dropPct >= 45 && e.ndvi < 0.25) {
    s += 0.55;
    reasons.push(`The field went from green to almost bare (reading ${e.ndvi.toFixed(2)}), like after a harvest or clearing.`);
  }
  if (!e.perennial && has(e.stageFraction) && e.stageFraction >= 0.9 && e.ndvi < 0.3) {
    s += 0.3;
    reasons.push("It is harvest time for this crop.");
  }
  if (s > 0.2 && has(e.shareBelow) && e.shareBelow >= 0.8) s += 0.1;
  return { cause: "harvest_or_clearing", score: s, reasons };
}

export function ruleBoundary(e: DropEvidence): CauseScore {
  const reasons: string[] = [];
  let s = 0.02;
  if (has(e.ndviSd) && e.ndviSd >= 0.18) {
    s += 0.2;
    reasons.push("Parts of the boundary look very different from the rest, as if it includes a path, trees or another field.");
  }
  if (has(e.areaHectares) && e.areaHectares < 0.25) {
    s += 0.08;
    reasons.push("The field is small, so land around it mixes into the reading.");
  }
  return { cause: "boundary", score: s, reasons };
}

export const RULES = [
  ruleDataProblem,
  ruleDrought,
  ruleExcessRain,
  rulePestDisease,
  ruleNutrient,
  ruleWeeds,
  ruleRipening,
  ruleHarvest,
  ruleBoundary,
];

/**
 * Every cause, ranked, as percentages that add up to 100. Returns the top
 * three, plus any other cause above 10%.
 */
export function rankCauses(e: DropEvidence): RankedCause[] {
  return rankShares(causeShares(e));
}

/** Each cause's share of the rules' total score (0 to 1), in rule order, with its reasons. */
export function causeShares(e: DropEvidence): { cause: CauseKey; share: number; reasons: string[] }[] {
  const scored = RULES.map((rule) => rule(e)).map((c) => ({ ...c, score: Math.max(0, c.score) }));
  const total = scored.reduce((sum, c) => sum + c.score, 0) || 1;
  return scored.map((c) => ({ cause: c.cause, share: c.score / total, reasons: c.reasons }));
}

/** Shares (in rule order) to whole percentages, best first: the top three
 *  plus any other cause above 10%. Used by the rules and by the Part G model. */
export function rankShares(shares: { cause: CauseKey; share: number; reasons: string[] }[]): RankedCause[] {
  const withPct = shares
    .map((c) => ({ cause: c.cause, pct: c.share * 100, reasons: c.reasons }))
    .sort((a, b) => b.pct - a.pct);
  // Whole percentages that still add up to 100 (largest remainders get the spare points).
  const floors = withPct.map((c) => Math.floor(c.pct));
  let spare = 100 - floors.reduce((a, b) => a + b, 0);
  const order = withPct.map((c, i) => [c.pct - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (spare <= 0) break;
    floors[i]++;
    spare--;
  }
  return withPct
    .map((c, i) => ({ ...c, pct: floors[i], rank: i + 1 }))
    .filter((c) => c.rank <= 3 || c.pct > 10);
}

/** What to do, for each cause. */
export function adviceFor(cause: CauseKey, e: DropEvidence): string {
  switch (cause) {
    case "drought":
      return "Water the field early in the morning or in the evening if you can, and mulch to keep the soil moist.";
    case "excess_rainfall":
      return "Look for standing water, especially in low spots, and clear drainage channels.";
    case "pest_disease":
      return "Walk the field, especially the weaker patches. Look under the leaves for insects, holes, spots or rot.";
    case "nutrient":
      return "Look for yellow or pale leaves, starting with the older ones. If you see them, the crop may need manure or fertiliser.";
    case "weeds":
      return "Walk the field and look between the rows. Weed early, before the weeds grow tall.";
    case "natural_senescence":
      return "This is likely normal ripening before harvest. If it looks too early or too sudden, walk the field to check.";
    case "harvest_or_clearing":
      return "If you harvested or cleared the field, all is well. If not, go and look as soon as you can.";
    case "data_problem":
      return "This may be a bad satellite image. Growell will check again on the next clear pass. Have a look if you are near the field.";
    case "boundary":
      return "Check that the field's boundary on the map only covers your crop, and redraw it if it does not.";
  }
}

/** Short phrase for messages: "Possible <phrase>". */
export const CAUSE_PHRASE: Record<CauseKey, string> = {
  drought: "dry stress",
  excess_rainfall: "too much water",
  pest_disease: "pest or disease",
  nutrient: "nutrient shortage",
  weeds: "weed pressure",
  natural_senescence: "ripening",
  harvest_or_clearing: "harvest or clearing",
  data_problem: "bad satellite image",
  boundary: "boundary problem",
};
