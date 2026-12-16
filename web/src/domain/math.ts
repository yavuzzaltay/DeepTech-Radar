export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  const value = dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
  return Math.max(0, Math.min(1, value));
}

export function classifyOverlap(
  score: number,
  sameVertical: boolean,
): "OVERLAP_RISK" | "TECH_OR_CUSTOMER_SYNERGY" | "NEW_THESIS_EXPANSION" {
  if (score >= 0.8) return "OVERLAP_RISK";
  if (score >= 0.4 && sameVertical) return "TECH_OR_CUSTOMER_SYNERGY";
  return "NEW_THESIS_EXPANSION";
}

export function gapScore(closestLocalSimilarity: number): number {
  const clamped = Math.min(1, Math.max(0, closestLocalSimilarity));
  return 1 - clamped;
}

export function roundPoints(value: number): number {
  return Math.round(value * 100) / 100;
}
