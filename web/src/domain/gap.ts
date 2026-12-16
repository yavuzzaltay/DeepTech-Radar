import type { Startup } from "@/domain/schema";
import { cosineSimilarity, gapScore } from "@/domain/math";

export interface LocalMatch {
  startup: Startup | null;
  similarity: number;
  gap: number;
}

export function closestLocal(reference: Startup, locals: Startup[]): LocalMatch {
  let best: Startup | null = null;
  let similarity = 0;
  for (const candidate of locals) {
    const score = cosineSimilarity(reference.embedding, candidate.embedding);
    if (!best || score > similarity) {
      best = candidate;
      similarity = score;
    }
  }
  return { startup: best, similarity, gap: gapScore(best ? similarity : 0) };
}
