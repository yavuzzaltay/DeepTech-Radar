import type { ScoreFactor, Startup } from "@/domain/schema";
import { cosineSimilarity, roundPoints } from "@/domain/math";

export interface DealWeights {
  semantic: number;
  grant: number;
  momentum: number;
  founder: number;
  stage: number;
}

export interface Thresholds {
  similarity: number;
  momentum: number;
}

export type Quadrant = "FAST-TRACK" | "WATCHLIST" | "OUTLIER" | "PASS";

export interface RankedDeal {
  startup: Startup;
  similarity: number;
  momentum: number;
  total: number;
  factors: ScoreFactor[];
  quadrant: Quadrant;
}

export const defaultWeights: DealWeights = {
  semantic: 40,
  grant: 20,
  momentum: 20,
  founder: 10,
  stage: 10,
};

export const NO_ANCHOR = "NONE";

export function generalSignalWeights(weights: DealWeights = defaultWeights): DealWeights {
  return redistributeWeights(weights, "semantic", 0);
}

export function technicalMaturity(startup: Startup): number {
  const github = startup.signals.githubMomentum;
  const docs = startup.hasTechnicalDocs ? 0.22 : 0;
  const pricing = startup.hasPricingOrSelfServe ? 0.08 : 0;
  const concepts = Math.min(0.18, (startup.concepts?.length ?? 0) * 0.04);
  const badges = Math.min(0.16, (startup.complianceAndGrantBadges?.length ?? 0) * 0.05);
  const value = github * 0.36 + docs + pricing + concepts + badges;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function inferredStageFit(startup: Startup): number {
  if (startup.stage) return startup.signals.stageFit;
  const smallTeam = startup.teamSize != null && startup.teamSize <= 20;
  const grant = startup.signals.grantTraction > 0 || (startup.signals.grantPrograms?.length ?? 0) > 0;
  if (smallTeam && grant) return Math.max(startup.signals.stageFit, 0.72);
  if (smallTeam) return Math.max(startup.signals.stageFit, 0.55);
  return startup.signals.stageFit;
}

export function technicalGrantReadiness(startup: Startup): number {
  const grant = startup.signals.grantTraction;
  const technical = technicalMaturity(startup);
  const value = (grant + technical) / 2;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function rankGeneralSignals(startup: Startup, weights: DealWeights, thresholds: Thresholds): RankedDeal {
  const next = generalSignalWeights(weights);
  const ranked = DealScoringStrategy(startup, null, next, thresholds);
  const readiness = technicalGrantReadiness(startup);
  return {
    ...ranked,
    quadrant: classifyQuadrant(readiness * 100, ranked.momentum * 100, thresholds),
  };
}

const weightKeys: (keyof DealWeights)[] = ["semantic", "grant", "momentum", "founder", "stage"];

export function redistributeWeights(weights: DealWeights, key: keyof DealWeights, next: number): DealWeights {
  const clamped = Math.max(0, Math.min(100, Math.round(next)));
  const others = weightKeys.filter((item) => item !== key);
  const rest = 100 - clamped;
  const previous = others.reduce((sum, item) => sum + weights[item], 0);
  const updated: DealWeights = { ...weights, [key]: clamped };
  if (previous <= 0) {
    const base = Math.floor(rest / others.length);
    let leftover = rest - base * others.length;
    for (const item of others) {
      updated[item] = base + (leftover > 0 ? 1 : 0);
      if (leftover > 0) leftover -= 1;
    }
    return updated;
  }
  const raw = others.map((item) => (weights[item] / previous) * rest);
  const floored = raw.map((value) => Math.floor(value));
  let leftover = rest - floored.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - (floored[index] ?? 0) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const item of order) {
    if (leftover <= 0) break;
    floored[item.index] = (floored[item.index] ?? 0) + 1;
    leftover -= 1;
  }
  others.forEach((item, index) => {
    updated[item] = floored[index] ?? 0;
  });
  return updated;
}

export function classifyQuadrant(similarityPct: number, momentumPct: number, thresholds: Thresholds): Quadrant {
  const similar = similarityPct >= thresholds.similarity;
  const moving = momentumPct >= thresholds.momentum;
  if (similar && moving) return "FAST-TRACK";
  if (similar && !moving) return "WATCHLIST";
  if (!similar && moving) return "OUTLIER";
  return "PASS";
}

/** Mean of up to five anchor embeddings, then L2-normalized. One anchor stays equivalent under cosine. */
export function computeThesisCentroid(anchors: Startup[]): number[] | null {
  const vectors = anchors.slice(0, 5).map((startup) => startup.embedding).filter((vector) => vector.length > 0);
  if (vectors.length === 0) return null;
  const length = vectors.reduce((max, vector) => Math.max(max, vector.length), 0);
  const sum = new Array<number>(length).fill(0);
  for (const vector of vectors) {
    for (let index = 0; index < length; index += 1) sum[index] = (sum[index] ?? 0) + (vector[index] ?? 0);
  }
  let norm = 0;
  for (let index = 0; index < length; index += 1) {
    sum[index] = (sum[index] ?? 0) / vectors.length;
    norm += (sum[index] ?? 0) * (sum[index] ?? 0);
  }
  if (norm === 0) return null;
  const scale = Math.sqrt(norm);
  return sum.map((value) => value / scale);
}

export function DealScoringStrategy(
  startup: Startup,
  anchor: Startup | null,
  weights: DealWeights,
  thresholds: Thresholds,
  referenceEmbedding?: number[] | null,
): RankedDeal {
  const weightTotal = weightKeys.reduce((sum, key) => sum + weights[key], 0) || 1;
  const normalized = {
    semantic: weights.semantic / weightTotal,
    grant: weights.grant / weightTotal,
    momentum: weights.momentum / weightTotal,
    founder: weights.founder / weightTotal,
    stage: weights.stage / weightTotal,
  };
  const reference = referenceEmbedding && referenceEmbedding.length > 0 ? referenceEmbedding : anchor?.embedding;
  const similarity = reference ? cosineSimilarity(reference, startup.embedding) : 0;
  const tech = technicalMaturity(startup);
  const momentum = startup.signals.momentum;
  const rows: Array<Omit<ScoreFactor, "points">> = [
    { id: "semantic", label: "Semantik benzerlik", raw: similarity, weight: normalized.semantic },
    { id: "grant", label: "Hibe", raw: startup.signals.grantTraction, weight: normalized.grant },
    { id: "momentum", label: "Teknik / GitHub", raw: tech, weight: normalized.momentum },
    { id: "founder", label: "Ekip", raw: startup.signals.founderDepth, weight: normalized.founder },
    { id: "stage", label: "Aşama", raw: inferredStageFit(startup), weight: normalized.stage },
  ];
  const factors = rows.map((factor) => ({ ...factor, points: roundPoints(factor.raw * factor.weight * 100) }));
  const total = roundPoints(factors.reduce((sum, factor) => sum + factor.points, 0));
  return {
    startup,
    similarity,
    momentum,
    total,
    factors,
    quadrant: classifyQuadrant(similarity * 100, momentum * 100, thresholds),
  };
}
