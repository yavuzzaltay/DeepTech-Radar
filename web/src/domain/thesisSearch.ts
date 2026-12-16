import type { Startup } from "@/domain/schema";
import { cosineSimilarity } from "@/domain/math";

const expansions: Record<string, string[]> = {
  cyber: ["cybersecurity", "siber", "guvenlik"],
  siber: ["cybersecurity", "cyber", "guvenlik"],
  security: ["cybersecurity", "siber"],
  defense: ["savunma", "dual", "aerospace"],
  savunma: ["defense", "dual", "aerospace"],
  energy: ["enerji", "climate", "iklim", "battery", "grid"],
  enerji: ["energy", "climate", "iklim", "battery"],
  climate: ["iklim", "energy", "enerji"],
  industrial: ["endustri", "robotics", "robot", "manufacturing"],
  robot: ["robotics", "industrial", "automation"],
  robotik: ["robotics", "robot", "industrial"],
  ai: ["yapay", "intelligence", "mlops"],
  yapay: ["ai", "intelligence", "robot"],
  quantum: ["kuantum", "photonics"],
  kuantum: ["quantum", "photonics"],
  drone: ["iha", "uav", "autonomous"],
  iha: ["drone", "uav"],
  uav: ["drone", "iha"],
  grid: ["sebeke", "energy"],
  sebeke: ["grid", "energy"],
  battery: ["batarya", "storage"],
  batarya: ["battery", "storage"],
  vision: ["goruntu", "inspection"],
  radar: ["lidar", "sensing"],
  semiconductor: ["yariiletken", "chip"],
};

function fold(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/i̇/g, "i");
}

export function tokenize(value: string): string[] {
  return fold(value)
    .split(/[^a-z0-9çğıöşü]+/i)
    .filter((token) => token.length > 1);
}

function corpus(startup: Startup): string {
  return [startup.name, startup.oneLiner, startup.description, startup.vertical, startup.tags.join(" ")].join(" ");
}

export interface ThesisIndex {
  score(query: string, startup: Startup): number;
}

export function ThesisSearchStrategy(startups: Startup[]): ThesisIndex {
  const documents = startups.map((startup) => tokenize(corpus(startup)));
  const documentFrequency = new Map<string, number>();
  for (const document of documents) {
    for (const token of new Set(document)) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    }
  }
  const total = Math.max(1, documents.length);
  const idf = (token: string) => Math.log((total + 1) / ((documentFrequency.get(token) ?? 0) + 1)) + 1;

  return {
    score(query: string, startup: Startup): number {
      const queryTokens = tokenize(query);
      if (queryTokens.length === 0) return 1;
      const documentTokens = tokenize(corpus(startup));
      const lexical = tokenCosine(queryTokens, documentTokens, idf);
      const expanded = new Set(queryTokens);
      for (const token of queryTokens) {
        for (const extra of expansions[token] ?? []) expanded.add(fold(extra));
      }
      const documentSet = new Set(documentTokens);
      let hits = 0;
      for (const token of expanded) {
        if (documentSet.has(token)) hits += 1;
      }
      const semantic = expanded.size === 0 ? 0 : hits / expanded.size;
      const lexicalScore = 0.7 * lexical + 0.3 * semantic;
      const centroid = lexicalCentroid(startups, documents, queryTokens, idf);
      if (!centroid || startup.embedding.length === 0) return lexicalScore;
      const neighbor = cosineSimilarity(centroid, startup.embedding);
      return 0.55 * lexicalScore + 0.45 * neighbor;
    },
  };
}

function lexicalCentroid(
  startups: Startup[],
  documents: string[][],
  queryTokens: string[],
  idf: (token: string) => number,
): number[] | null {
  const ranked = startups
    .map((startup, index) => ({ startup, score: tokenCosine(queryTokens, documents[index] ?? [], idf) }))
    .filter((item) => item.score > 0 && item.startup.embedding.length > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 5);
  if (ranked.length === 0) return null;
  const width = ranked[0]?.startup.embedding.length ?? 0;
  const centroid = new Array<number>(width).fill(0);
  for (const item of ranked) {
    item.startup.embedding.forEach((value, index) => {
      centroid[index] = (centroid[index] ?? 0) + value;
    });
  }
  return centroid;
}

function tokenCosine(query: string[], document: string[], idf: (token: string) => number): number {
  const queryWeights = weights(query, idf);
  const documentWeights = weights(document, idf);
  let dot = 0;
  let queryNorm = 0;
  let documentNorm = 0;
  for (const [token, weight] of queryWeights) {
    queryNorm += weight * weight;
    dot += weight * (documentWeights.get(token) ?? 0);
  }
  for (const weight of documentWeights.values()) documentNorm += weight * weight;
  if (queryNorm === 0 || documentNorm === 0) return 0;
  return dot / (Math.sqrt(queryNorm) * Math.sqrt(documentNorm));
}

function weights(tokens: string[], idf: (token: string) => number): Map<string, number> {
  const map = new Map<string, number>();
  for (const token of tokens) map.set(token, (map.get(token) ?? 0) + idf(token));
  return map;
}
