// Part G: the learned cause model, used on top of the rules.
//
// The model is trained in Colab (ml/notebooks/04_train_model.ipynb) and
// saved to cause_model.json next to this file. It is only saved there when
// it beat the rules on farmers' own answers in a held-out test, so until
// then the file says "no model" and Growell keeps using the rules alone.
//
// How the two are combined (the same as ml/growell_ml/model.py, blend()):
// the model only re-shares the rules' confidence among the causes it has
// learned. A cause it never saw (pests, say, before farmers have reported
// enough of them) keeps exactly the rules' share. The reasons shown to the
// farmer always come from the rules.
import { CAUSE_KEYS, causeShares, rankShares, type CauseKey, type DropEvidence, type RankedCause } from "./causes.ts";
import saved from "./cause_model.json" with { type: "json" };

export const MODEL_FORMAT = 1;

export type CauseModel = {
  format: number;
  version: string;
  trained_on: string;
  demo: boolean;
  weight: number;
  features: string[];
  medians: number[];
  means: number[];
  stds: number[];
  classes: CauseKey[];
  coef: number[][];
  intercept: number[];
};

/** Each model input, read from the evidence. Booleans count as 1 or 0. */
const INPUT: Record<string, (e: DropEvidence) => number | boolean | null | undefined> = {
  ndvi: (e) => e.ndvi,
  baseline_ndvi: (e) => e.baselineNdvi,
  drop_pct: (e) => e.dropPct,
  cloud_pct: (e) => e.cloudPct,
  clear_pixels: (e) => e.clearPixels,
  approximate: (e) => e.approximate,
  area_ha: (e) => e.areaHectares,
  ndvi_sd: (e) => e.ndviSd,
  share_below: (e) => e.shareBelow,
  ndmi: (e) => e.ndmi,
  ndre: (e) => e.ndre,
  rain_7: (e) => e.rain7,
  rain_14: (e) => e.rain14,
  rain_30: (e) => e.rain30,
  rain_14_normal: (e) => e.rain14Normal,
  rain_30_normal: (e) => e.rain30Normal,
  days_since_rain: (e) => e.daysSinceRain,
  tmax_7: (e) => e.tmax7,
  stage_fraction: (e) => e.stageFraction,
  perennial: (e) => e.perennial,
  weed_score: (e) => e.weedScore,
};

const isNums = (x: unknown, n: number) => Array.isArray(x) && x.length === n && x.every((v) => typeof v === "number" && Number.isFinite(v));

/** The model in the file, or null if there is none or it is not safe to use. */
export function checkModel(raw: unknown): CauseModel | null {
  const m = raw as Partial<CauseModel> | null;
  if (!m || typeof m !== "object" || m.format !== MODEL_FORMAT || m.demo !== false) return null;
  if (typeof m.weight !== "number" || !(m.weight > 0 && m.weight <= 1)) return null;
  const f = m.features;
  if (!Array.isArray(f) || f.length === 0 || !f.every((k) => k in INPUT)) return null;
  const c = m.classes;
  if (!Array.isArray(c) || c.length < 2 || !c.every((k) => (CAUSE_KEYS as readonly string[]).includes(k))) return null;
  if (!isNums(m.medians, f.length) || !isNums(m.means, f.length) || !isNums(m.stds, f.length)) return null;
  if (!isNums(m.intercept, c.length) || !Array.isArray(m.coef) || m.coef.length !== c.length) return null;
  if (!m.coef.every((row) => isNums(row, f.length * 2))) return null;
  return m as CauseModel;
}

/** Model probabilities over model.classes. */
export function modelProba(m: CauseModel, e: DropEvidence): number[] {
  const x: number[] = [];
  const missing: number[] = [];
  m.features.forEach((name, i) => {
    const v = INPUT[name](e);
    const num = typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "number" && Number.isFinite(v) ? v : null;
    missing.push(num === null ? 1 : 0);
    x.push(((num ?? m.medians[i]) - m.means[i]) / m.stds[i]);
  });
  const row = [...x, ...missing];
  const z = m.coef.map((w, k) => w.reduce((s, wi, i) => s + wi * row[i], m.intercept[k]));
  const top = Math.max(...z);
  const ex = z.map((v) => Math.exp(v - top));
  const sum = ex.reduce((a, b) => a + b, 0);
  return ex.map((v) => v / sum);
}

/** Final shares in rule order: the rules' shares, re-split by the model among the causes it learned. */
export function blendShares(m: CauseModel, e: DropEvidence) {
  const rules = causeShares(e);
  const p = modelProba(m, e);
  const mass = m.classes.reduce((s, k) => s + (rules.find((r) => r.cause === k)?.share ?? 0), 0);
  return rules.map((r) => {
    const k = m.classes.indexOf(r.cause);
    return k < 0 ? r : { ...r, share: (1 - m.weight) * r.share + m.weight * p[k] * mass };
  });
}

let cached: CauseModel | null | undefined;
/** The saved model, checked once. */
export function savedModel(): CauseModel | null {
  if (cached === undefined) cached = checkModel(saved);
  return cached;
}

/** Ranked causes, by the model if a usable one is saved, else by the rules. */
export function rankCausesBest(e: DropEvidence, model: CauseModel | null = savedModel()): {
  ranked: RankedCause[];
  source: "rules" | "model";
  modelVersion: string | null;
} {
  if (!model) return { ranked: rankShares(causeShares(e)), source: "rules", modelVersion: null };
  try {
    return { ranked: rankShares(blendShares(model, e)), source: "model", modelVersion: model.version };
  } catch (err) {
    console.warn(`cause model failed, using the rules: ${(err as Error).message}`);
    return { ranked: rankShares(causeShares(e)), source: "rules", modelVersion: null };
  }
}
