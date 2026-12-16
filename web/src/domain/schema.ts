import { z } from "zod";

export const verticals = [
  "Cybersecurity",
  "Defense/Dual-Use",
  "Energy & Climate Tech",
  "Industrial AI",
] as const;

export const roles = ["YC_REF", "METU70_PORTFOLIO", "TR_CANDIDATE", "EU_CANDIDATE"] as const;

const GithubSchema = z.object({
  org: z.string(),
  profileUrl: z.string(),
  publicRepoCount: z.number().nullable(),
  totalStars: z.number().nullable(),
  lastPushAt: z.string().nullable(),
  metricsStatus: z.enum(["ok", "rate_limited", "not_found", "link_only", "error"]),
});

const SignalsSchema = z.object({
  grantTraction: z.number(),
  githubMomentum: z.number(),
  momentum: z.number(),
  founderDepth: z.number(),
  stageFit: z.number(),
  grantPrograms: z.array(z.string()),
  github: GithubSchema.nullable(),
});

const BilingualSchema = z.object({ tr: z.string(), en: z.string() });

const OverlapSchema = z.object({
  status: z.enum([
    "OVERLAP_RISK",
    "TECH_OR_CUSTOMER_SYNERGY",
    "NEW_THESIS_EXPANSION",
    "ECOSYSTEM_SYNERGY",
    "NEUTRAL",
  ]),
  closestPortfolioName: z.string().nullable(),
  closestPortfolioId: z.string().nullable(),
  closestPortfolioScore: z.number().nullable(),
  sameVertical: z.boolean(),
  sharedConcepts: z.array(z.string()).optional(),
  explanationTr: z.string().optional(),
  explanationEn: z.string().optional(),
});

const VentureSchema = z.object({
  closestLocalName: z.string().nullable(),
  closestLocalId: z.string().nullable(),
  closestLocalWebsite: z.string().nullable(),
  closestLocalCountry: z.string().nullable().optional(),
  closestLocalSimilarity: z.number(),
  gapScore: z.number(),
  localizationFitScore: z.number(),
  gapReason: z.enum([
    "Untapped Opportunity",
    "Heavy B2G/Enterprise Cycle",
    "Data/Integration Barrier",
    "High CapEx Hardware",
  ]),
  bootstrapViable: z.boolean(),
  estimatedMvpWeeks: z.number(),
  salesFriction: z.enum(["Low-Touch SME", "Mid-Market B2B", "Enterprise / B2G"]),
  moatTriggers: z.array(z.string()),
  problemSummary: z.string().optional(),
  localizationAngle: z.string().optional(),
  wedgeMvp: z.string(),
  firstTenCustomers: z.string(),
  softwareFirst: z.boolean().optional(),
  grantEligibility: z.string(),
  copySource: z.enum(["heuristic", "llm"]),
  topLocalRivals: z
    .array(
      z.object({
        id: z.string(),
        displayName: z.string(),
        country: z.string(),
        website: z.string(),
        similarity: z.number(),
        sharedConcepts: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  whyGapExists: z.string().optional(),
  whyGapRationale: BilingualSchema.optional(),
  localizationMoats: z.array(BilingualSchema).optional(),
  wedgeMvpScope: BilingualSchema.optional(),
  cutFromV1: BilingualSchema.optional(),
  suggestedLeanStack: z.string().optional(),
  estimatedMonthlyInfraUsd: z.number().optional(),
  firstTenCustomersPlaybook: BilingualSchema.optional(),
  fundingFit: z.string().optional(),
});

export const StartupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  displayName: z.string().min(1),
  legalName: z.string().min(1),
  role: z.enum(roles),
  website: z.string(),
  domain: z.string(),
  country: z.string(),
  region: z.enum(["TR", "EU", "US", "OTHER"]),
  vertical: z.enum(verticals),
  tags: z.array(z.string()),
  oneLiner: z.string(),
  description: z.string(),
  batch: z.string().nullable(),
  stage: z.string().nullable(),
  teamSize: z.number().nullable(),
  sourceName: z.string(),
  sourceUrl: z.string(),
  fetchedAt: z.string(),
  verifiedAt: z.string(),
  httpStatus: z.number(),
  verificationNote: z.string().nullable(),
  signals: SignalsSchema,
  coordinates: z.object({ x: z.number(), y: z.number() }),
  clusterId: z.string(),
  concepts: z.array(z.string()).optional(),
  evidenceSignals: z.array(z.object({ label: z.string(), sourceUrl: z.string(), category: z.string() })).optional(),
  hasTechnicalDocs: z.boolean().optional(),
  hasPricingOrSelfServe: z.boolean().optional(),
  hasHiringSignal: z.boolean().optional(),
  complianceAndGrantBadges: z.array(z.string()).optional(),
  redFlags: z.array(BilingualSchema).optional(),
  screeningQuestions: z.array(BilingualSchema).optional(),
  embedding: z.array(z.number()).min(1),
  overlap: OverlapSchema.nullable(),
  ventureStudio: VentureSchema.nullable(),
  isNewInSnapshot: z.boolean().optional(),
  signalDelta: z.number().optional(),
  deltaNote: BilingualSchema.nullable().optional(),
});

export const DatasetSchema = z.object({
  meta: z.object({
    generatedAt: z.string(),
    pipelineVersion: z.string(),
    embeddingModel: z.string(),
    projection: z.string(),
    counts: z.record(z.string(), z.number()),
    sources: z.array(
      z.object({
        name: z.string(),
        url: z.string(),
        fetchedAt: z.string(),
        httpStatus: z.number(),
        recordCount: z.number(),
      }),
    ),
    methodology: z.object({
      similarity: z.string(),
      composite: z.string(),
      overlap: z.string(),
      gapScore: z.string(),
      founderFit: z.string(),
      pii: z.string(),
      tracking: z.string(),
    }),
  }),
  clusters: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      vertical: z.enum(verticals),
      ycEuCount: z.number(),
      trCount: z.number(),
      densityGap: z.number(),
      clusterLabelTr: z.string().optional(),
      clusterLabelEn: z.string().optional(),
      ycCount: z.number().optional(),
      euCount: z.number().optional(),
      gapRatio: z.number().optional(),
    }),
  ),
  startups: z.array(StartupSchema),
});

export type Startup = z.infer<typeof StartupSchema>;
export type Dataset = z.infer<typeof DatasetSchema>;
export type Vertical = (typeof verticals)[number];
export type VentureStudio = NonNullable<Startup["ventureStudio"]>;
export type ScoreFactor = {
  id: string;
  label: string;
  raw: number;
  weight: number;
  points: number;
};
