import { describe, expect, it } from "vitest";
import {
  WORKSPACE_KEY,
  WORKSPACE_VERSION,
  parseViewQuery,
  parseWorkspace,
  readWorkspace,
  serializeViewQuery,
} from "@/domain/analystWorkspace";
import {
  classifyQuadrant,
  computeThesisCentroid,
  inferredStageFit,
  redistributeWeights,
} from "@/domain/dealScoring";
import { FounderFitScoringStrategy, passesFounderConstraints, type FounderConstraints } from "@/domain/founderFit";
import { cosineSimilarity, gapScore } from "@/domain/math";
import { normalizeDomain } from "@/domain/portfolioOverlap";
import { escapeMarkdown, sanitizeExternalUrl } from "@/domain/sanitize";
import type { Startup, VentureStudio } from "@/domain/schema";
import { ThesisSearchStrategy, tokenize } from "@/domain/thesisSearch";

function makeStartup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role">): Startup {
  return {
    website: "https://example.com",
    domain: `${overrides.id}.example.com`,
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Industrial security platform",
    description: "Industrial security platform for manufacturing environments.",
    batch: null,
    stage: null,
    teamSize: null,
    sourceName: "Fixture",
    sourceUrl: "https://example.com/source",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: {
      grantTraction: 0,
      githubMomentum: 0,
      momentum: 0.4,
      founderDepth: 0.2,
      stageFit: 0.3,
      grantPrograms: [],
      github: null,
    },
    coordinates: { x: 10, y: 20 },
    clusterId: "c1",
    embedding: [1, 0, 0, 0],
    overlap: null,
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    ...overrides,
  };
}

describe("dealScoring edge cases", () => {
  it("classifies all four priority quadrants including exact threshold boundaries", () => {
    const thresholds = { similarity: 50, momentum: 40 };
    expect(classifyQuadrant(50, 40, thresholds)).toBe("FAST-TRACK");
    expect(classifyQuadrant(50, 39.9, thresholds)).toBe("WATCHLIST");
    expect(classifyQuadrant(49.9, 40, thresholds)).toBe("OUTLIER");
    expect(classifyQuadrant(20, 10, thresholds)).toBe("PASS");
  });

  it("infers stageFit from team size and grant signals when explicit stage is absent", () => {
    const explicit = makeStartup({ id: "s1", name: "Explicit", role: "TR_CANDIDATE", stage: "Series A" });
    expect(inferredStageFit(explicit)).toBe(0.3);

    const smallWithGrant = makeStartup({
      id: "s2",
      name: "SmallGrant",
      role: "TR_CANDIDATE",
      teamSize: 8,
      signals: { grantTraction: 0.5, githubMomentum: 0, momentum: 0.3, founderDepth: 0, stageFit: 0.2, grantPrograms: ["TUBITAK"], github: null },
    });
    expect(inferredStageFit(smallWithGrant)).toBe(0.72);

    const smallOnly = makeStartup({ id: "s3", name: "SmallOnly", role: "TR_CANDIDATE", teamSize: 12 });
    expect(inferredStageFit(smallOnly)).toBe(0.55);

    const largeTeam = makeStartup({ id: "s4", name: "LargeTeam", role: "TR_CANDIDATE", teamSize: 60 });
    expect(inferredStageFit(largeTeam)).toBe(0.3);
  });

  it("redistributes evenly when all other weights are zero and clamps out-of-range inputs", () => {
    const fromSingle = redistributeWeights({ semantic: 100, grant: 0, momentum: 0, founder: 0, stage: 0 }, "semantic", 20);
    expect(fromSingle.semantic).toBe(20);
    expect(fromSingle.grant).toBe(20);
    expect(fromSingle.momentum).toBe(20);
    expect(fromSingle.founder).toBe(20);
    expect(fromSingle.stage).toBe(20);

    const clampedHigh = redistributeWeights({ semantic: 40, grant: 20, momentum: 20, founder: 10, stage: 10 }, "grant", 150);
    expect(clampedHigh.grant).toBe(100);
    expect(clampedHigh.semantic + clampedHigh.momentum + clampedHigh.founder + clampedHigh.stage).toBe(0);

    const clampedLow = redistributeWeights({ semantic: 40, grant: 20, momentum: 20, founder: 10, stage: 10 }, "grant", -25);
    expect(clampedLow.grant).toBe(0);
    expect(Object.values(clampedLow).reduce((sum, v) => sum + v, 0)).toBe(100);
  });

  it("handles empty, zero-vector, and >5 anchor arrays in computeThesisCentroid", () => {
    expect(computeThesisCentroid([])).toBeNull();
    expect(computeThesisCentroid([makeStartup({ id: "z", name: "Zero", role: "YC_REF", embedding: [0, 0] })])).toBeNull();

    const anchors = [
      makeStartup({ id: "a1", name: "A1", role: "YC_REF", embedding: [1, 0] }),
      makeStartup({ id: "a2", name: "A2", role: "YC_REF", embedding: [1, 0] }),
      makeStartup({ id: "a3", name: "A3", role: "YC_REF", embedding: [1, 0] }),
      makeStartup({ id: "a4", name: "A4", role: "YC_REF", embedding: [1, 0] }),
      makeStartup({ id: "a5", name: "A5", role: "YC_REF", embedding: [1, 0] }),
      // 6th anchor must be ignored by the 5-anchor cap
      makeStartup({ id: "a6", name: "A6", role: "YC_REF", embedding: [0, 1] }),
    ];
    const centroid = computeThesisCentroid(anchors);
    expect(centroid).toEqual([1, 0]);
  });
});

describe("founderFit constraint and skill branches", () => {
  const baseStudio: VentureStudio = {
    closestLocalName: null,
    closestLocalId: null,
    closestLocalWebsite: null,
    closestLocalSimilarity: 0.3,
    gapScore: 0.7,
    localizationFitScore: 0.6,
    gapReason: "High CapEx Hardware",
    bootstrapViable: false,
    softwareFirst: false,
    fundingFit: "PRE_SEED_VC",
    estimatedMvpWeeks: 14,
    salesFriction: "Enterprise / B2G",
    moatTriggers: [],
    wedgeMvp: "Field prototype",
    firstTenCustomers: "Defense prime",
    grantEligibility: "Hardware R&D",
    copySource: "heuristic",
  };

  it("enforces bootstrap, softwareOnly, mvpWeeks, and salesFriction constraints", () => {
    const constraints: FounderConstraints = {
      capitalMode: "preseed",
      maxMvpWeeks: 16,
      maxSalesFriction: "Enterprise / B2G",
      gtm: "tr-to-global",
      softwareOnly: false,
    };
    expect(passesFounderConstraints(baseStudio, constraints)).toBe(true);
    expect(passesFounderConstraints(baseStudio, { ...constraints, capitalMode: "bootstrap" })).toBe(false);
    expect(passesFounderConstraints(baseStudio, { ...constraints, softwareOnly: true })).toBe(false);
    expect(passesFounderConstraints(baseStudio, { ...constraints, maxMvpWeeks: 12 })).toBe(false);
    expect(passesFounderConstraints(baseStudio, { ...constraints, maxSalesFriction: "Mid-Market B2B" })).toBe(false);
  });

  it("awards hardware-embedded skill bonus for hardware profiles and evaluates tr-to-global GTM", () => {
    const hardwareYc = makeStartup({
      id: "hw1",
      name: "DroneSensor",
      role: "YC_REF",
      vertical: "Cybersecurity",
      embedding: [1, 0],
      ventureStudio: baseStudio,
    });
    const farLocal = makeStartup({ id: "l1", name: "Local", role: "TR_CANDIDATE", embedding: [0, 1] });
    const constraints: FounderConstraints = {
      capitalMode: "preseed",
      maxMvpWeeks: 16,
      maxSalesFriction: "Enterprise / B2G",
      gtm: "tr-to-global",
      softwareOnly: false,
      skills: ["hardware-embedded"],
    };

    const fit = FounderFitScoringStrategy(hardwareYc, [farLocal], constraints);
    expect(fit).not.toBeNull();
    expect(fit!.factors.find((f) => f.id === "skill")?.points).toBeGreaterThan(0);
    expect(fit!.factors.find((f) => f.id === "gtm")?.points).toBeGreaterThan(0);

    // On tr-first with Enterprise / B2G friction, GTM points drop to 0
    const trFirst = FounderFitScoringStrategy(hardwareYc, [farLocal], { ...constraints, gtm: "tr-first" });
    expect(trFirst!.factors.find((f) => f.id === "gtm")?.points).toBe(0);
  });
});

describe("sanitize, math, workspace parsing, and thesisSearch", () => {
  it("blocks private IPv4/IPv6 ranges, credential URLs, and non-http schemes while stripping control chars", () => {
    expect(sanitizeExternalUrl("http://172.16.0.1/internal")).toBeNull();
    expect(sanitizeExternalUrl("http://172.31.255.254/")).toBeNull();
    expect(sanitizeExternalUrl("http://192.168.1.1/")).toBeNull();
    expect(sanitizeExternalUrl("http://169.254.169.254/latest/meta-data")).toBeNull();
    expect(sanitizeExternalUrl("http://[::1]/secret")).toBeNull();
    expect(sanitizeExternalUrl("http://service.internal/api")).toBeNull();
    expect(sanitizeExternalUrl("http://printer.local/")).toBeNull();
    expect(sanitizeExternalUrl("https://admin:secret@example.com/")).toBeNull();
    expect(sanitizeExternalUrl("ftp://example.com/file")).toBeNull();
    expect(sanitizeExternalUrl("https://172.15.0.1/public")).toBe("https://172.15.0.1/public");

    expect(escapeMarkdown("A\u0000B\u0007C <tag> & \"q\"")).toBe('ABC &lt;tag&gt; &amp; "q"');
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(0);
    expect(gapScore(1.5)).toBe(0);
    expect(gapScore(-0.5)).toBe(1);
    expect(normalizeDomain("founder@acme.com")).toBe("");
    expect(normalizeDomain("https://www.Acme.IO/docs")).toBe("acme.io");
  });

  it("validates workspace version, clamps values, strips non-PASSED passReason, and round-trips view query", () => {
    expect(parseWorkspace(null)).toBeNull();
    expect(parseWorkspace({ version: 99 })).toBeNull();

    const parsed = parseWorkspace({
      version: WORKSPACE_VERSION,
      shortlist: ["a", "", 123],
      compare: ["1", "2", "3", "4", "5"],
      weights: { semantic: 250, grant: -10, momentum: Number.NaN, founder: 15, stage: 10 },
      thresholds: { similarity: 120, momentum: -5 },
      triageByStartupId: {
        a: { status: "SHORTLIST", passReason: "OVERLAP" },
        b: { status: "PASSED", passReason: "STAGE" },
        c: { status: "UNKNOWN", passReason: "STAGE" },
      },
      notesByStartupId: {},
      checkedQuestionsByStartupId: {},
      customPortfolio: Array.from({ length: 45 }, (_, i) => ({
        id: `id-${i}`,
        name: `Company ${i}`,
        domain: `c${i}.example.com`,
        vertical: "Cybersecurity",
        productSummary: "Security tool",
      })),
      portfolioCompanyIds: ["p1"],
    });

    expect(parsed).not.toBeNull();
    expect(parsed!.shortlist).toEqual(["a"]);
    expect(parsed!.compare).toHaveLength(3);
    expect(parsed!.weights.semantic).toBe(100);
    expect(parsed!.weights.grant).toBe(0);
    expect(parsed!.thresholds).toEqual({ similarity: 100, momentum: 0 });
    expect(parsed!.triageByStartupId.a).toEqual({ status: "SHORTLIST", passReason: null });
    expect(parsed!.triageByStartupId.b).toEqual({ status: "PASSED", passReason: "STAGE" });
    expect(parsed!.triageByStartupId.c).toBeUndefined();
    expect(parsed!.customPortfolio).toHaveLength(40);

    // Corrupt localStorage returns null
    expect(readWorkspace({ getItem: (k) => (k === WORKSPACE_KEY ? "{broken" : null) })).toBeNull();

    // Round-trip serializeViewQuery -> parseViewQuery
    const view = {
      mode: "dossier" as const,
      vertical: "Energy & Climate Tech" as const,
      region: "TR" as const,
      anchorIds: ["yc1", "yc2"],
      cluster: "c9",
      q: "grid storage",
    };
    const serialized = serializeViewQuery(view);
    expect(parseViewQuery(new URLSearchParams(serialized))).toEqual(view);
  });

  it("folds Turkish dotted/dotless I and expands bilingual domain synonyms in ThesisSearchStrategy", () => {
    expect(tokenize("İHA ve SİBER Güvenlik")).toEqual(["iha", "ve", "siber", "güvenlik"]);

    const drone = makeStartup({
      id: "d1",
      name: "SkyDrone",
      role: "TR_CANDIDATE",
      vertical: "Defense/Dual-Use",
      oneLiner: "Autonomous UAV reconnaissance platform",
      description: "Autonomous UAV reconnaissance drone for border patrol.",
      tags: ["uav", "autonomous"],
      embedding: [1, 0],
    });
    const grid = makeStartup({
      id: "g1",
      name: "VoltGrid",
      role: "TR_CANDIDATE",
      vertical: "Energy & Climate Tech",
      oneLiner: "Battery storage management for solar microgrids",
      description: "Battery storage management software for utility energy grids.",
      tags: ["battery", "grid"],
      embedding: [0, 1],
    });

    const index = ThesisSearchStrategy([drone, grid]);
    // Turkish query "iha" matches English "UAV / drone"
    expect(index.score("iha", drone)).toBeGreaterThan(index.score("iha", grid));
    // Turkish query "batarya şebeke" matches English "battery / grid"
    expect(index.score("batarya sebeke", grid)).toBeGreaterThan(index.score("batarya sebeke", drone));
  });
});
