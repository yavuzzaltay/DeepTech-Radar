import { classifyOverlap, cosineSimilarity } from "@/domain/math";
import type { Startup, Vertical } from "@/domain/schema";

export interface CustomPortfolioEntry {
  id: string;
  name: string;
  domain: string;
  vertical: Vertical;
  productSummary: string;
}

export interface PortfolioOverlap {
  status: "OVERLAP_RISK" | "TECH_OR_CUSTOMER_SYNERGY" | "NEW_THESIS_EXPANSION";
  closestPortfolioName: string | null;
  closestPortfolioId: string | null;
  closestPortfolioScore: number | null;
  sameVertical: boolean;
}

const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const urlPattern = /\b(?:https?:\/\/|www\.)\S+/gi;
const phonePattern = /(?:\+?\d[\d\s().-]{6,}\d)/g;

function stripContactData(value: string): string {
  return value.replace(emailPattern, " ").replace(urlPattern, " ").replace(phonePattern, " ");
}

/** Collapse whitespace for names and short catalog fields. */
export function scrubCorporateText(value: string): string {
  return stripContactData(value).replace(/\s+/g, " ").trim();
}

/** Strip contact data while a note is being typed. Spaces and newlines stay so the caret can move. */
export function scrubCorporateNoteLive(value: string): string {
  return stripContactData(value);
}

/** Trim only when a note is serialized into an export or memo. */
export function scrubCorporateNoteExport(value: string): string {
  return scrubCorporateNoteLive(value).trim();
}

export function normalizeDomain(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || emailPattern.test(trimmed)) return "";
  emailPattern.lastIndex = 0;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(candidate).hostname.replace(/^www\./i, "").toLowerCase();
    if (host.includes(".")) return host;
  } catch {
    return "";
  }
  return "";
}

function tokens(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 2),
  );
}

export function lexicalSimilarity(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/** Coverage of the short custom summary inside a long description, plus vertical and concept weight. */
export function customSummarySimilarity(summary: string, candidateText: string, sameVertical: boolean, concepts: string[] = []): number {
  const query = tokens(summary);
  const document = tokens(`${candidateText} ${concepts.join(" ")}`);
  if (query.size === 0 || document.size === 0) return 0;
  let shared = 0;
  for (const token of query) if (document.has(token)) shared += 1;
  const coverage = shared / query.size;
  const union = query.size + document.size - shared;
  const jaccard = union === 0 ? 0 : shared / union;
  const conceptTokens = tokens(concepts.join(" "));
  let conceptHits = 0;
  for (const token of query) if (conceptTokens.has(token)) conceptHits += 1;
  const conceptBoost = Math.min(0.2, (conceptHits / query.size) * 0.2);
  const verticalBoost = sameVertical ? 0.15 : 0;
  return Math.max(0, Math.min(1, 0.7 * coverage + 0.1 * jaccard + verticalBoost + conceptBoost));
}

export function portfolioExplanation(
  status: PortfolioOverlap["status"],
  name: string | null,
  score: number | null,
): { explanationTr: string; explanationEn: string } {
  const company = name && name.trim() ? name.trim() : "—";
  const pct = Math.round((score ?? 0) * 100);
  if (status === "OVERLAP_RISK") {
    return {
      explanationTr: `${company} ile ürün metni %${pct} örtüşüyor. Bu bir çakışma riskidir.`,
      explanationEn: `${company} overlaps this product text at ${pct}%. This is an overlap risk.`,
    };
  }
  if (status === "TECH_OR_CUSTOMER_SYNERGY") {
    return {
      explanationTr: `${company} ile aynı dikeyde %${pct} benzerlik var. Bu bir teknoloji veya müşteri sinerjisidir.`,
      explanationEn: `${company} is ${pct}% similar in the same vertical. This is a technology or customer synergy.`,
    };
  }
  return {
    explanationTr: `${company} kaydına göre benzerlik %${pct}. Bu yeni bir tez genişlemesidir.`,
    explanationEn: `Similarity versus ${company} is ${pct}%. This is a new thesis expansion.`,
  };
}

export function evaluatePortfolioOverlap(
  candidate: Startup,
  disclosed: Startup[],
  custom: CustomPortfolioEntry[],
): PortfolioOverlap | null {
  const companies = disclosed.filter((startup) => startup.id !== candidate.id);
  if (companies.length === 0 && custom.length === 0) return null;
  let bestScore = -1;
  let best: PortfolioOverlap | null = null;
  for (const company of companies) {
    const score = cosineSimilarity(candidate.embedding, company.embedding);
    if (score <= bestScore) continue;
    bestScore = score;
    const sameVertical = company.vertical === candidate.vertical;
    best = {
      status: classifyOverlap(score, sameVertical),
      closestPortfolioName: company.displayName,
      closestPortfolioId: company.id,
      closestPortfolioScore: score,
      sameVertical,
    };
  }
  const candidateText = `${candidate.displayName} ${candidate.oneLiner} ${candidate.description}`;
  for (const entry of custom) {
    const sameVertical = entry.vertical === candidate.vertical;
    const score = customSummarySimilarity(entry.productSummary, candidateText, sameVertical, candidate.concepts ?? []);
    if (score <= bestScore) continue;
    bestScore = score;
    best = {
      status: classifyOverlap(score, sameVertical),
      closestPortfolioName: entry.name,
      closestPortfolioId: entry.id,
      closestPortfolioScore: score,
      sameVertical,
    };
  }
  return best;
}
