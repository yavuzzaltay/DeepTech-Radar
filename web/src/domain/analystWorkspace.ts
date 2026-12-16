import type { DealWeights, RankedDeal, Thresholds } from "@/domain/dealScoring";
import { defaultWeights } from "@/domain/dealScoring";
import { cosineSimilarity } from "@/domain/math";
import type { CustomPortfolioEntry } from "@/domain/portfolioOverlap";
import { normalizeDomain, scrubCorporateNoteExport, scrubCorporateNoteLive, scrubCorporateText } from "@/domain/portfolioOverlap";
import { escapeMarkdown } from "@/domain/sanitize";
import type { Startup, Vertical } from "@/domain/schema";
import { verticals } from "@/domain/schema";

export const WORKSPACE_VERSION = 1;
export const WORKSPACE_KEY = "deeptech-radar.workspace";

export const triageStatuses = ["INBOX", "SHORTLIST", "FIRST_CALL", "IC_MEMO", "PASSED"] as const;
export const passReasons = ["STAGE", "OFF_THESIS", "OVERLAP", "WEAK_TECH"] as const;
export type TriageStatus = (typeof triageStatuses)[number];
export type PassReason = (typeof passReasons)[number];
export type AppMode = "ecosystem" | "deal" | "dossier" | "studio";

export interface TriageRecord {
  status: TriageStatus;
  passReason: PassReason | null;
}

export interface AnalystWorkspace {
  version: 1;
  shortlist: string[];
  compare: string[];
  weights: DealWeights;
  thresholds: Thresholds;
  triageByStartupId: Record<string, TriageRecord>;
  notesByStartupId: Record<string, string>;
  checkedQuestionsByStartupId: Record<string, string[]>;
  customPortfolio: CustomPortfolioEntry[];
  portfolioCompanyIds: string[];
}

export interface ViewState {
  mode: AppMode;
  vertical: "ALL" | Vertical;
  region: "ALL" | "TR" | "EU";
  anchorIds: string[];
  cluster: string;
  q: string;
}

const modes: AppMode[] = ["ecosystem", "deal", "dossier", "studio"];
const regions = ["ALL", "TR", "EU"] as const;

export function emptyWorkspace(): AnalystWorkspace {
  return {
    version: 1,
    shortlist: [],
    compare: [],
    weights: { ...defaultWeights },
    thresholds: { similarity: 45, momentum: 40 },
    triageByStartupId: {},
    notesByStartupId: {},
    checkedQuestionsByStartupId: {},
    customPortfolio: [],
    portfolioCompanyIds: [],
  };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0).slice(0, 500);
}

function numberIn(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseTriage(value: unknown): Record<string, TriageRecord> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, TriageRecord> = {};
  for (const [id, record] of Object.entries(value)) {
    if (!record || typeof record !== "object") continue;
    const status = (record as { status?: unknown }).status;
    const reason = (record as { passReason?: unknown }).passReason;
    if (typeof status !== "string" || !triageStatuses.includes(status as TriageStatus)) continue;
    const passReason = typeof reason === "string" && passReasons.includes(reason as PassReason) ? (reason as PassReason) : null;
    next[id] = { status: status as TriageStatus, passReason: status === "PASSED" ? passReason : null };
  }
  return next;
}

function parseNotes(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, string> = {};
  for (const [id, note] of Object.entries(value)) {
    if (typeof note !== "string") continue;
    next[id] = scrubCorporateNoteLive(note).slice(0, 4000);
  }
  return next;
}

function parseChecks(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, string[]> = {};
  for (const [id, checks] of Object.entries(value)) next[id] = stringList(checks).slice(0, 20);
  return next;
}

function parsePortfolio(value: unknown): CustomPortfolioEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: CustomPortfolioEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const name = scrubCorporateText(typeof record.name === "string" ? record.name : "");
    const vertical = record.vertical;
    if (!name || typeof vertical !== "string" || !verticals.includes(vertical as Vertical)) continue;
    const id = typeof record.id === "string" && record.id.length > 0 ? record.id.slice(0, 80) : `custom-${entries.length + 1}`;
    entries.push({
      id,
      name: name.slice(0, 160),
      domain: normalizeDomain(typeof record.domain === "string" ? record.domain : "").slice(0, 160),
      vertical: vertical as Vertical,
      productSummary: scrubCorporateText(typeof record.productSummary === "string" ? record.productSummary : "").slice(0, 700),
    });
    if (entries.length >= 40) break;
  }
  return entries;
}

export function parseWorkspace(raw: unknown): AnalystWorkspace | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== WORKSPACE_VERSION) return null;
  const weightsRecord = record.weights && typeof record.weights === "object" ? (record.weights as Record<string, unknown>) : {};
  const thresholdRecord = record.thresholds && typeof record.thresholds === "object" ? (record.thresholds as Record<string, unknown>) : {};
  return {
    version: 1,
    shortlist: stringList(record.shortlist),
    compare: stringList(record.compare).slice(0, 3),
    weights: {
      semantic: numberIn(weightsRecord.semantic, defaultWeights.semantic, 0, 100),
      grant: numberIn(weightsRecord.grant, defaultWeights.grant, 0, 100),
      momentum: numberIn(weightsRecord.momentum, defaultWeights.momentum, 0, 100),
      founder: numberIn(weightsRecord.founder, defaultWeights.founder, 0, 100),
      stage: numberIn(weightsRecord.stage, defaultWeights.stage, 0, 100),
    },
    thresholds: {
      similarity: numberIn(thresholdRecord.similarity, 45, 0, 100),
      momentum: numberIn(thresholdRecord.momentum, 40, 0, 100),
    },
    triageByStartupId: parseTriage(record.triageByStartupId),
    notesByStartupId: parseNotes(record.notesByStartupId),
    checkedQuestionsByStartupId: parseChecks(record.checkedQuestionsByStartupId),
    customPortfolio: parsePortfolio(record.customPortfolio),
    portfolioCompanyIds: stringList(record.portfolioCompanyIds).slice(0, 40),
  };
}

export function serializeWorkspace(workspace: AnalystWorkspace): string {
  return JSON.stringify({ ...workspace, version: WORKSPACE_VERSION });
}

export function readWorkspace(storage: { getItem(key: string): string | null }): AnalystWorkspace | null {
  const raw = storage.getItem(WORKSPACE_KEY);
  if (!raw) return null;
  try {
    return parseWorkspace(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function parseViewQuery(params: URLSearchParams): Partial<ViewState> {
  const next: Partial<ViewState> = {};
  const mode = params.get("mode");
  if (mode && modes.includes(mode as AppMode)) next.mode = mode as AppMode;
  const vertical = params.get("vertical");
  if (vertical === "ALL" || (vertical && verticals.includes(vertical as Vertical))) next.vertical = vertical as ViewState["vertical"];
  const region = params.get("region");
  if (region && regions.includes(region as (typeof regions)[number])) next.region = region as ViewState["region"];
  const anchor = params.get("anchor");
  if (anchor) next.anchorIds = anchor.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 5);
  const cluster = params.get("cluster");
  if (cluster) next.cluster = cluster.slice(0, 80);
  const q = params.get("q");
  if (q !== null) next.q = q.slice(0, 200);
  return next;
}

export function serializeViewQuery(view: ViewState): string {
  const params = new URLSearchParams();
  params.set("mode", view.mode);
  if (view.vertical !== "ALL") params.set("vertical", view.vertical);
  if (view.region !== "ALL") params.set("region", view.region);
  if (view.anchorIds.length > 0) params.set("anchor", view.anchorIds.join(","));
  if (view.cluster) params.set("cluster", view.cluster);
  if (view.q.trim()) params.set("q", view.q.trim());
  return params.toString();
}

export function neutralizeSpreadsheet(value: string): string {
  const text = value.replace(/[\t\r]/g, " ");
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

export function csvCell(value: string | number): string {
  const text = neutralizeSpreadsheet(String(value));
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function dealsToCsv(rows: RankedDeal[], triage: Record<string, TriageRecord>): string {
  const header = ["displayName", "domain", "website", "country", "vertical", "composite", "semantic", "grant", "momentum", "founder", "stage", "triage", "passReason", "portfolioOverlap", "provenanceUrl"];
  const lines = [header.join(",")];
  for (const row of rows) {
    const factor = (id: string) => row.factors.find((item) => item.id === id)?.points ?? 0;
    const record = triage[row.startup.id];
    lines.push(
      [
        row.startup.displayName,
        row.startup.domain,
        row.startup.website,
        row.startup.country,
        row.startup.vertical,
        row.total,
        factor("semantic"),
        factor("grant"),
        factor("momentum"),
        factor("founder"),
        factor("stage"),
        record?.status ?? "INBOX",
        record?.passReason ?? "",
        row.startup.overlap?.status ?? "",
        row.startup.sourceUrl,
      ]
        .map((value) => csvCell(value))
        .join(","),
    );
  }
  return lines.join("\n");
}

export interface NeighborMatch {
  id: string;
  displayName: string;
  role: Startup["role"];
  similarity: number;
}

export function nearestNeighbors(startup: Startup, all: Startup[], limit = 3): NeighborMatch[] {
  return all
    .filter((item) => item.id !== startup.id && item.embedding.length > 0)
    .map((item) => ({
      id: item.id,
      displayName: item.displayName,
      role: item.role,
      similarity: cosineSimilarity(startup.embedding, item.embedding),
    }))
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, limit);
}

export interface MemoCopy {
  scores: string;
  neighbors: string;
  evidence: string;
  flags: string;
  questions: string;
  notes: string;
  kvkk: string;
  overlap: string;
  source: string;
  none: string;
  factorLabel?: (id: string) => string;
  roleLabel?: (role: Startup["role"]) => string;
  verticalLabel?: (vertical: string) => string;
  countryLabel?: (country: string) => string;
  portfolioLabel?: (status: string) => string;
  evidenceLabel?: (label: string) => string;
}

export function buildIcMemo(
  startup: Startup,
  factors: Array<{ id: string; points: number }>,
  total: number,
  neighbors: NeighborMatch[],
  notes: string,
  copy: MemoCopy,
  locale: "tr" | "en" = "en",
  checked: string[] = [],
): string {
  const factorLines = factors.map((factor) => `- ${escapeMarkdown(copy.factorLabel ? copy.factorLabel(factor.id) : factor.id)}: ${factor.points.toFixed(1)}`);
  const neighborLines = neighbors.map((item) => `- ${escapeMarkdown(item.displayName)} (${escapeMarkdown(copy.roleLabel ? copy.roleLabel(item.role) : item.role)}) ${(item.similarity * 100).toFixed(1)}%`);
  const evidence = (startup.evidenceSignals ?? []).map((item) => `- ${escapeMarkdown(copy.evidenceLabel ? copy.evidenceLabel(item.label) : item.label)}: ${escapeMarkdown(item.sourceUrl)}`);
  const flags = (startup.redFlags ?? []).map((flag) => `- ${escapeMarkdown(flag[locale])}`);
  const questions = (startup.screeningQuestions ?? []).map((question) => {
    const mark = checked.includes(question.en) ? "x" : " ";
    return `- [${mark}] ${escapeMarkdown(question[locale])}`;
  });
  const verticalText = copy.verticalLabel ? copy.verticalLabel(startup.vertical) : startup.vertical;
  const countryText = copy.countryLabel ? copy.countryLabel(startup.country) : startup.country;
  const overlapStatus = startup.overlap
    ? copy.portfolioLabel
      ? copy.portfolioLabel(startup.overlap.status)
      : startup.overlap.status
    : "";
  return [
    `# ${escapeMarkdown(startup.displayName)}`,
    "",
    `${escapeMarkdown(verticalText)} · ${escapeMarkdown(countryText)} · ${escapeMarkdown(startup.domain)}`,
    "",
    `## ${copy.scores}`,
    `${total.toFixed(1)}`,
    ...factorLines,
    "",
    `## ${copy.overlap}`,
    startup.overlap
      ? `${escapeMarkdown(overlapStatus)} · ${escapeMarkdown(startup.overlap.closestPortfolioName ?? copy.none)} · ${((startup.overlap.closestPortfolioScore ?? 0) * 100).toFixed(1)}%`
      : copy.none,
    "",
    `## ${copy.neighbors}`,
    ...(neighborLines.length > 0 ? neighborLines : [`- ${copy.none}`]),
    "",
    `## ${copy.evidence}`,
    ...(evidence.length > 0 ? evidence : [`- ${copy.none}`]),
    "",
    `## ${copy.flags}`,
    ...(flags.length > 0 ? flags : [`- ${copy.none}`]),
    "",
    `## ${copy.questions}`,
    ...(questions.length > 0 ? questions : [`- ${copy.none}`]),
    "",
    `## ${copy.notes}`,
    escapeMarkdown(scrubCorporateNoteExport(notes)) || copy.none,
    "",
    copy.kvkk,
    "",
    `## ${copy.source}`,
    escapeMarkdown(startup.sourceUrl),
    "",
  ].join("\n");
}
