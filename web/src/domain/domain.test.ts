import { describe, expect, it } from "vitest";
import { buildSourcingBrief } from "@/domain/brief";
import { buildIcMemo, csvCell, dealsToCsv, nearestNeighbors, parseViewQuery, parseWorkspace, WORKSPACE_VERSION } from "@/domain/analystWorkspace";
import { DealScoringStrategy, computeThesisCentroid, defaultWeights, generalSignalWeights, NO_ANCHOR, rankGeneralSignals, redistributeWeights, technicalGrantReadiness, technicalMaturity } from "@/domain/dealScoring";
import { evaluatePortfolioOverlap, portfolioExplanation, scrubCorporateNoteLive, scrubCorporateText } from "@/domain/portfolioOverlap";
import { fitBuckets, FounderFitScoringStrategy } from "@/domain/founderFit";
import { classifyOverlap, gapScore } from "@/domain/math";
import {
  explainClusterDensity,
  explainCompositeDeal,
  explainDealFactor,
  explainFounderFit,
  explainLocalizationFit,
  explainMomentum,
  explainMvpWeeks,
  explainTechnicalMaturity,
  explainWhiteSpaceGap,
  factorMaxPoints,
} from "@/domain/scoreExplain";
import type { Startup } from "@/domain/schema";
import { sanitizeExternalUrl } from "@/domain/sanitize";
import { ThesisSearchStrategy } from "@/domain/thesisSearch";
import { translateEvidenceLabel } from "@/i18n/mappers";
import { conceptPhrase, studioProse } from "@/i18n/studioCopy";
import { METRIC_GLOSSARY } from "@/i18n/metricGlossary";

function startup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role" | "embedding">): Startup {
  return {
    website: "https://example.com",
    domain: "example.com",
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Industrial battery inspection platform for factories",
    description: "Industrial battery inspection platform for factories with a documented software workflow and sensor model.",
    batch: null,
    stage: "Early",
    teamSize: 4,
    sourceName: "Fixture",
    sourceUrl: "https://example.com/source",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: {
      grantTraction: 0,
      githubMomentum: 0,
      momentum: 0.2,
      founderDepth: 0,
      stageFit: 0.5,
      grantPrograms: [],
      github: null,
    },
    coordinates: { x: 10, y: 10 },
    clusterId: "c0",
    overlap: null,
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    ...overrides,
  };
}

describe("deal scoring", () => {
  const anchor = startup({ id: "anchor", name: "Anchor", role: "YC_REF", embedding: [1, 0, 0, 0] });
  const highSim = startup({
    id: "sim",
    name: "HighSim",
    role: "TR_CANDIDATE",
    embedding: [1, 0, 0, 0],
    signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.2, founderDepth: 0, stageFit: 0, grantPrograms: [], github: null },
  });
  const highGrant = startup({
    id: "grant",
    name: "HighGrant",
    role: "EU_CANDIDATE",
    embedding: [0, 1, 0, 0],
    signals: { grantTraction: 1, githubMomentum: 0, momentum: 0.2, founderDepth: 0, stageFit: 0, grantPrograms: ["EIC Accelerator"], github: null },
  });

  it("re-ranks when semantic weight moves to grant", () => {
    const semanticFirst = [highSim, highGrant]
      .map((item) => DealScoringStrategy(item, anchor, { semantic: 100, grant: 0, momentum: 0, founder: 0, stage: 0 }, { similarity: 55, momentum: 40 }))
      .sort((a, b) => b.total - a.total);
    expect(semanticFirst[0]?.startup.name).toBe("HighSim");
    expect(semanticFirst[0]?.factors.find((factor) => factor.id === "semantic")?.points).toBe(100);
    const grantFirst = [highSim, highGrant]
      .map((item) => DealScoringStrategy(item, anchor, { semantic: 0, grant: 100, momentum: 0, founder: 0, stage: 0 }, { similarity: 55, momentum: 40 }))
      .sort((a, b) => b.total - a.total);
    expect(grantFirst[0]?.startup.name).toBe("HighGrant");
    expect(grantFirst[0]?.quadrant).toBe("PASS");
    expect(semanticFirst[0]?.quadrant).toBe("WATCHLIST");
  });

  it("keeps slider weights at 100", () => {
    const next = redistributeWeights({ semantic: 30, grant: 15, momentum: 20, founder: 20, stage: 15 }, "semantic", 50);
    expect(Object.values(next).reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it("ranks with no anchor on normalized non-semantic weights", () => {
    expect(NO_ANCHOR).toBe("NONE");
    const weights = generalSignalWeights(defaultWeights);
    const sum = Object.values(weights).reduce((total, value) => total + value, 0);
    expect(weights.semantic).toBe(0);
    expect(sum).toBe(100);
    expect(Object.values(weights).every((value) => Number.isFinite(value))).toBe(true);
    const grantShare = defaultWeights.grant / (100 - defaultWeights.semantic);
    const momentumShare = defaultWeights.momentum / (100 - defaultWeights.semantic);
    expect(weights.grant / 100).toBeCloseTo(grantShare, 1);
    expect(weights.momentum / 100).toBeCloseTo(momentumShare, 1);
    const ranked = [highGrant, highSim].map((item) => rankGeneralSignals(item, defaultWeights, { similarity: 45, momentum: 40 }));
    for (const row of ranked) {
      expect(Number.isFinite(row.total)).toBe(true);
      expect(row.factors.every((factor) => Number.isFinite(factor.points) && Number.isFinite(factor.weight))).toBe(true);
      const weightSum = row.factors.reduce((total, factor) => total + factor.weight, 0);
      expect(weightSum).toBeCloseTo(1, 5);
    }
    expect(ranked[0]?.total).toBeGreaterThan(ranked[1]?.total ?? 0);
  });
});

describe("founder fit and gap", () => {
  it("filters long MVP timelines and scores the remainder", () => {
    const fast = startup({
      id: "fast",
      name: "FastGap",
      role: "YC_REF",
      region: "US",
      embedding: [1, 0],
      ventureStudio: {
        closestLocalName: null,
        closestLocalId: null,
        closestLocalWebsite: null,
        closestLocalSimilarity: 0.2,
        gapScore: 0.8,
        localizationFitScore: 0.7,
        gapReason: "Untapped Opportunity",
        bootstrapViable: true,
        estimatedMvpWeeks: 8,
        salesFriction: "Low-Touch SME",
        moatTriggers: ["KVKK / NIS2 / AI Act"],
        wedgeMvp: "Dar kapsamlı TR pilotu için tek iş akışı.",
        firstTenCustomers: "Teknokent KOBİ operasyon ekiplerine on hesaplık pilot.",
        grantEligibility: "TÜBİTAK 1812 BİGG ön elemesi ile uyumlu görünür. Karar değildir.",
        copySource: "heuristic",
      },
    });
    const slow = {
      ...fast,
      id: "slow",
      name: "SlowGap",
      ventureStudio: { ...fast.ventureStudio!, estimatedMvpWeeks: 22 },
    };
    const local = startup({ id: "local", name: "Local", role: "TR_CANDIDATE", embedding: [0, 1] });
    const constraints = { capitalMode: "grant" as const, maxMvpWeeks: 12, maxSalesFriction: "Mid-Market B2B" as const, gtm: "tr-first" as const, softwareOnly: false };
    expect(FounderFitScoringStrategy(slow, [local], constraints)).toBeNull();
    const scored = FounderFitScoringStrategy(fast, [local], constraints);
    expect(scored).not.toBeNull();
    expect(scored!.total).toBeGreaterThan(0);
    expect(scored!.factors.map((factor) => factor.id)).toContain("gap");
    expect(gapScore(0.2)).toBeCloseTo(0.8);
    expect(classifyOverlap(0.8, false)).toBe("OVERLAP_RISK");
    const withSkill = FounderFitScoringStrategy(fast, [local], { ...constraints, skills: ["cyber-systems"] });
    expect(withSkill).not.toBeNull();
    const buckets = fitBuckets(withSkill!);
    const shown = buckets.gap + buckets.localization + buckets.budget + (buckets.skill ?? 0);
    expect(buckets.localization).toBeGreaterThan(0);
    expect(buckets.skill).toBeGreaterThan(0);
    expect(shown).toBe(buckets.total);
  });
});

describe("technical and studio copy", () => {
  it("averages grant traction with technical maturity", () => {
    const row = startup({
      id: "ready",
      name: "Ready",
      role: "TR_CANDIDATE",
      embedding: [1, 0],
      hasTechnicalDocs: true,
      signals: { grantTraction: 1, githubMomentum: 0, momentum: 0.2, founderDepth: 0, stageFit: 0.5, grantPrograms: ["TUBITAK"], github: null },
    });
    expect(technicalMaturity(row)).toBeCloseTo(0.22);
    expect(technicalGrantReadiness(row)).toBeCloseTo(0.61);
    expect(technicalGrantReadiness(row)).toBeGreaterThan(0.5);
    const formula = METRIC_GLOSSARY.en.technicalSignal.howItsCalculated;
    expect(formula.toLowerCase()).toContain("technical maturity");
    expect(formula).not.toMatch(/[çğıöşüÇĞİÖŞÜıİ]/u);
    expect(METRIC_GLOSSARY.tr.technicalSignal.howItsCalculated).toContain("teknik olgunlu");
  });

  it("renders concept phrases and delivery models without slugs", () => {
    const base = startup({
      id: "studio",
      name: "Vibe",
      role: "TR_CANDIDATE",
      vertical: "Industrial AI",
      embedding: [1, 0],
      concepts: ["ot-ics"],
      ventureStudio: {
        closestLocalName: "Invicta",
        closestLocalId: "invicta",
        closestLocalWebsite: "https://invicta.example",
        closestLocalSimilarity: 0.62,
        gapScore: 0.38,
        localizationFitScore: 0.5,
        gapReason: "Data/Integration Barrier",
        bootstrapViable: true,
        estimatedMvpWeeks: 8,
        salesFriction: "Low-Touch SME",
        moatTriggers: [],
        wedgeMvp: "Kavram: ot-ics",
        firstTenCustomers: "Kavram: urun-cekirdegi",
        grantEligibility: "Program uyumlu görünür. Karar değildir.",
        copySource: "heuristic",
        softwareFirst: true,
      },
    });
    const turkish = studioProse("tr", base);
    const english = studioProse("en", base);
    expect(turkish).not.toBeNull();
    expect(`${turkish!.angle} ${turkish!.wedge} ${turkish!.customers}`).not.toMatch(/ot-ics|urun-cekirdegi/);
    expect(turkish!.angle).toContain("operasyonel teknoloji");
    expect(english!.wedge).toContain("SaaS workflow");
    expect(english!.angle).not.toMatch(/[çğıöşüÇĞİÖŞÜıİ]/u);
    const api = studioProse("en", { ...base, concepts: ["ai-infrastructure"] });
    const hardware = studioProse("en", { ...base, concepts: ["robotics"], ventureStudio: { ...base.ventureStudio!, softwareFirst: false } });
    expect(api!.wedge).toContain("API or SDK");
    expect(hardware!.wedge).toContain("field device");
    expect(hardware!.customers).not.toBe(api!.customers);
    const liveOverride = studioProse("tr", base, { rivalName: "Skytech Robotik", similarity: 0.35 });
    expect(liveOverride!.angle).toContain("Skytech Robotik");
    expect(liveOverride!.angle).toContain("%35");
    expect(liveOverride!.angle).not.toContain("Invicta");
    expect(conceptPhrase("cryptography", "tr")).toBe("kriptografi");
    expect(conceptPhrase("solar-hydrogen", "en")).toBe("solar, wind, and hydrogen");
    expect(translateEvidenceLabel("tr", "Technical docs")).toBe("Teknik doküman / API");
    expect(translateEvidenceLabel("en", "TÜBİTAK 1812 BİGG")).toBe("TUBITAK 1812 BIGG");
  });
});

describe("thesis search and brief", () => {
  it("matches a custom thesis against real fields", () => {
    const battery = startup({
      id: "bat",
      name: "CellWatch",
      role: "TR_CANDIDATE",
      vertical: "Energy & Climate Tech",
      embedding: [1],
      description: "Battery inspection software for grid storage sites and climate operators across factories.",
      oneLiner: "Battery inspection for storage sites",
      tags: ["battery"],
    });
    const social = startup({
      id: "soc",
      name: "Chat",
      role: "EU_CANDIDATE",
      embedding: [0],
      description: "Consumer social network for campus clubs and event photos.",
      oneLiner: "Campus social network",
      tags: ["social"],
      vertical: "Industrial AI",
    });
    const index = ThesisSearchStrategy([battery, social]);
    expect(index.score("battery inspection", battery)).toBeGreaterThan(index.score("battery inspection", social));
    expect(index.score("", battery)).toBe(1);
  });

  it("escapes html in the sourcing brief and adds three questions", () => {
    const row = startup({
      id: "x",
      name: "<script>alert(1)</script>",
      role: "TR_CANDIDATE",
      embedding: [1, 0],
      website: "javascript:alert(1)",
    });
    const anchor = startup({ id: "a", name: "Anchor", role: "YC_REF", embedding: [1, 0] });
    const ranked = DealScoringStrategy(row, anchor, { semantic: 100, grant: 0, momentum: 0, founder: 0, stage: 0 }, { similarity: 55, momentum: 40 });
    const brief = buildSourcingBrief([ranked], anchor);
    expect(brief).not.toContain("<script>");
    expect(brief).toContain("&lt;script&gt;");
    expect(brief).toContain("bağlantı reddedildi");
    expect(brief.match(/Teknik sorular/g)).toHaveLength(1);
    expect(brief.split("\n").filter((line) => line.startsWith("- ")).length).toBeGreaterThan(3);
  });

  it("allowlists external urls", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("https://example.com/path")).toBe("https://example.com/path");
    expect(sanitizeExternalUrl("http://127.0.0.1/secret")).toBeNull();
  });
});

describe("analyst workspace", () => {
  it("ranks a candidate against the normalized multi-anchor centroid", () => {
    const left = startup({ id: "left", name: "Left", role: "YC_REF", embedding: [1, 0] });
    const right = startup({ id: "right", name: "Right", role: "YC_REF", embedding: [0, 1] });
    const centroid = computeThesisCentroid([left, right]);
    expect(centroid).not.toBeNull();
    const norm = Math.hypot(...(centroid ?? []));
    expect(norm).toBeCloseTo(1);
    expect(centroid?.[0]).toBeCloseTo(Math.SQRT1_2);
    const diagonal = startup({ id: "diag", name: "Diag", role: "TR_CANDIDATE", embedding: [1, 1] });
    const axis = startup({ id: "axis", name: "Axis", role: "TR_CANDIDATE", embedding: [1, 0] });
    const weights = { semantic: 100, grant: 0, momentum: 0, founder: 0, stage: 0 };
    const thresholds = { similarity: 45, momentum: 40 };
    const diagonalScore = DealScoringStrategy(diagonal, left, weights, thresholds, centroid);
    const axisScore = DealScoringStrategy(axis, left, weights, thresholds, centroid);
    expect(diagonalScore.similarity).toBeGreaterThan(axisScore.similarity);
    expect(diagonalScore.total).toBeGreaterThan(axisScore.total);
  });

  it("recomputes overlap against disclosed and custom portfolio companies", () => {
    const portfolio = startup({ id: "m", name: "M-Based", role: "METU70_PORTFOLIO", vertical: "Energy & Climate Tech", embedding: [1, 0] });
    const clash = startup({ id: "clash", name: "Clash", role: "TR_CANDIDATE", vertical: "Energy & Climate Tech", embedding: [1, 0], description: "Different public sentence." });
    const fresh = startup({ id: "fresh", name: "Fresh", role: "TR_CANDIDATE", vertical: "Cybersecurity", embedding: [0, 1], oneLiner: "zero trust inspection", description: "zero trust inspection" });
    expect(evaluatePortfolioOverlap(clash, [portfolio], [])?.status).toBe("OVERLAP_RISK");
    expect(evaluatePortfolioOverlap(fresh, [portfolio], [])?.status).toBe("NEW_THESIS_EXPANSION");
    const summary = scrubCorporateText("Contact founder@northgrid.example about zero trust inspection. https://secret.example");
    expect(summary).not.toContain("@");
    expect(summary).not.toContain("http");
    const custom = evaluatePortfolioOverlap(fresh, [], [{
      id: "custom-1",
      name: "Northgrid",
      domain: "northgrid.example",
      vertical: "Cybersecurity",
      productSummary: summary,
    }]);
    expect(custom?.status).toBe("TECH_OR_CUSTOMER_SYNERGY");
    expect(custom?.closestPortfolioName).toBe("Northgrid");
    const workspace = parseWorkspace({
      version: WORKSPACE_VERSION,
      shortlist: ["clash"],
      compare: [],
      weights: defaultWeights,
      thresholds: { similarity: 45, momentum: 40 },
      triageByStartupId: { clash: { status: "PASSED", passReason: "OVERLAP" } },
      notesByStartupId: { clash: "mail me at analyst@example.com" },
      checkedQuestionsByStartupId: {},
      customPortfolio: [{ id: "c1", name: "Northgrid", domain: "https://northgrid.example/path", vertical: "Cybersecurity", productSummary: "zero trust inspection" }],
      portfolioCompanyIds: ["m"],
    });
    expect(workspace?.notesByStartupId.clash).not.toContain("@");
    expect(workspace?.customPortfolio[0]?.domain).toBe("northgrid.example");
    expect(workspace?.triageByStartupId.clash?.status).toBe("PASSED");
    const long = `${Array.from({ length: 100 }, (_, index) => `token${index}`).join(" ")} zero trust inspection`;
    const obvious = startup({
      id: "obvious",
      name: "Obvious",
      role: "TR_CANDIDATE",
      vertical: "Cybersecurity",
      embedding: [0, 1],
      oneLiner: "zero trust inspection",
      description: long,
      concepts: ["zero-trust"],
      overlap: {
        status: "NEW_THESIS_EXPANSION",
        closestPortfolioName: "M-Based",
        closestPortfolioId: "m-based",
        closestPortfolioScore: 0.1,
        sameVertical: false,
        explanationTr: "M-Based ile eski aciklama",
        explanationEn: "Stale note about M-Based",
      },
    });
    const matched = evaluatePortfolioOverlap(obvious, [portfolio], [{
      id: "custom-obvious",
      name: "Northgrid",
      domain: "northgrid.example",
      vertical: "Cybersecurity",
      productSummary: "zero trust inspection",
    }]);
    expect(matched?.closestPortfolioName).toBe("Northgrid");
    expect(matched?.closestPortfolioScore ?? 0).toBeGreaterThanOrEqual(0.8);
    expect(matched?.status).toBe("OVERLAP_RISK");
    const freshCopy = portfolioExplanation(matched?.status ?? "NEW_THESIS_EXPANSION", matched?.closestPortfolioName ?? null, matched?.closestPortfolioScore ?? null);
    expect(freshCopy.explanationEn).toContain("Northgrid");
    expect(freshCopy.explanationEn).not.toContain("M-Based");
    expect(freshCopy.explanationEn).not.toMatch(/[çğıöşüÇĞİÖŞÜıİ]/u);
    expect(freshCopy.explanationTr).toContain("Northgrid");
    expect(scrubCorporateNoteLive("First call\nSecond line with spaces ")).toBe("First call\nSecond line with spaces ");
  });

  it("neutralizes spreadsheet formulas in csv cells and memos", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("-10")).toBe("'-10");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    const risky = startup({ id: "risk", name: "=cmd", role: "TR_CANDIDATE", embedding: [1, 0], sourceUrl: "https://example.com/source" });
    const ranked = DealScoringStrategy(risky, null, { semantic: 0, grant: 0, momentum: 0, founder: 0, stage: 0 }, { similarity: 45, momentum: 40 });
    const csv = dealsToCsv([ranked], { risk: { status: "PASSED", passReason: "WEAK_TECH" } });
    expect(csv.split("\n")[1]).toContain("'=cmd");
    expect(csv).toContain("WEAK_TECH");
    const memo = buildIcMemo(risky, ranked.factors, ranked.total, nearestNeighbors(risky, [risky, startup({ id: "near", name: "Near", role: "EU_CANDIDATE", embedding: [1, 0] })]), "<private>", {
      scores: "Scores",
      neighbors: "Neighbors",
      evidence: "Evidence",
      flags: "Flags",
      questions: "Questions",
      notes: "Notes",
      kvkk: "Corporate notes only. No personal data.",
      overlap: "Overlap",
      source: "Source",
      none: "none",
    });
    expect(memo).toContain("&lt;");
    expect(memo).not.toContain("<script>");
    expect(memo).toContain("Near");
    const bilingual = startup({
      id: "memo",
      name: "Memo Co",
      role: "TR_CANDIDATE",
      embedding: [1, 0],
      redFlags: [{ tr: "TR bayrak", en: "EN flag" }],
      screeningQuestions: [{ tr: "TR soru", en: "EN question" }],
    });
    const turkishMemo = buildIcMemo(bilingual, [], 0, [], "First call\nSecond line", {
      scores: "Skor",
      neighbors: "Komsu",
      evidence: "Kanit",
      flags: "Bayrak",
      questions: "Soru",
      notes: "Not",
      kvkk: "Kurumsal not.",
      overlap: "Ortusme",
      source: "Kaynak",
      none: "yok",
    }, "tr", ["EN question"]);
    expect(turkishMemo).toContain("- [x] TR soru");
    expect(turkishMemo).toContain("TR bayrak");
    expect(turkishMemo).not.toContain("EN flag");
    expect(turkishMemo).toContain("First call\nSecond line");
    const localizedMemo = buildIcMemo(
      bilingual,
      [{ id: "momentum", points: 14.2 }],
      14.2,
      [],
      "",
      {
        scores: "Skor",
        neighbors: "Komsu",
        evidence: "Kanit",
        flags: "Bayrak",
        questions: "Soru",
        notes: "Not",
        kvkk: "Kurumsal not.",
        overlap: "Ortusme",
        source: "Kaynak",
        none: "yok",
        factorLabel: (id) => (id === "momentum" ? "Teknik olgunluk" : id),
      },
      "tr",
    );
    expect(localizedMemo).toContain("- Teknik olgunluk: 14.2");
    expect(parseViewQuery(new URLSearchParams("mode=dossier&anchor=NONE&cluster=c11&q=grid&vertical=Cybersecurity&region=TR")).mode).toBe("dossier");
  });
});

describe("scoreExplain live arithmetic breakdowns", () => {
  const turkishChars = /[çğıöşüÇĞİÖŞÜıİ]/u;

  it("explains constraint fit, skill bonus, and 100-point ceiling scaling in tr and en", () => {
    const candidate = startup({
      id: "yc-idea",
      name: "IdeaYC",
      role: "YC_REF",
      region: "US",
      vertical: "Cybersecurity",
      embedding: [1, 0],
      ventureStudio: {
        closestLocalName: "LocalSec",
        closestLocalId: "localsec",
        closestLocalWebsite: "https://localsec.example",
        closestLocalSimilarity: 0.1,
        gapScore: 0.9,
        localizationFitScore: 0.9,
        gapReason: "Untapped Opportunity",
        bootstrapViable: true,
        softwareFirst: true,
        fundingFit: "TUBITAK_BIGG",
        estimatedMvpWeeks: 6,
        salesFriction: "Low-Touch SME",
        moatTriggers: [],
        wedgeMvp: "Dar kapsamlı yazılım pilotu.",
        firstTenCustomers: "İlk 10 KOBİ müşterisi.",
        grantEligibility: "TÜBİTAK 1812 BİGG ön elemesi ile uyumlu görünür. Karar değildir.",
        copySource: "heuristic",
        topLocalRivals: [
          { id: "localsec", displayName: "LocalSec", country: "Turkey", website: "https://localsec.example", similarity: 0.1 },
          { id: "eusec", displayName: "EuSec", country: "Germany", website: "https://eusec.example", similarity: 0.08 },
        ],
      },
    });
    const local = startup({ id: "localsec", name: "LocalSec", role: "TR_CANDIDATE", embedding: [0.1, 0.995] });
    const constraints = {
      capitalMode: "grant" as const,
      maxMvpWeeks: 16,
      maxSalesFriction: "Mid-Market B2B" as const,
      gtm: "tr-first" as const,
      softwareOnly: true,
      skills: ["cyber-systems" as const],
    };
    const fit = FounderFitScoringStrategy(candidate, [local], constraints);
    expect(fit).not.toBeNull();
    expect(fit!.total).toBe(100);

    const trLines = explainFounderFit(candidate, fit!, constraints, "tr");
    const enLines = explainFounderFit(candidate, fit!, constraints, "en");
    expect(trLines.some((line) => line.label.includes("100 tavan ölçeklemesi"))).toBe(true);
    expect(enLines.some((line) => line.label.includes("100-pt cap scaling"))).toBe(true);
    expect(trLines.some((line) => line.label.includes("Yetkinlik uyumu"))).toBe(true);
    expect(enLines.some((line) => line.label.includes("Skill overlap"))).toBe(true);
    for (const line of enLines) {
      expect(turkishChars.test(`${line.label} ${line.detail}`)).toBe(false);
    }

    const gapEn = explainWhiteSpaceGap(candidate, fit!.live, "en");
    expect(gapEn.some((line) => line.detail.includes("100% -"))).toBe(true);
    expect(gapEn.some((line) => line.label === "Top 3 local neighbors")).toBe(true);
    for (const line of gapEn) {
      expect(turkishChars.test(`${line.label} ${line.detail}`)).toBe(false);
    }

    const locEn = explainLocalizationFit(candidate, "en");
    expect(locEn.some((line) => line.detail.includes("+0.14 software-first"))).toBe(true);
    for (const line of locEn) {
      expect(turkishChars.test(`${line.label} ${line.detail}`)).toBe(false);
    }

    const mvpEn = explainMvpWeeks(candidate, "en");
    expect(mvpEn[0]?.detail).toContain("6 weeks");
    for (const line of mvpEn) {
      expect(turkishChars.test(`${line.label} ${line.detail}`)).toBe(false);
    }

    for (const factor of fit!.factors) {
      expect(factorMaxPoints(factor, false)).toBeGreaterThan(0);
    }
  });

  it("explains deal factors, technical maturity, momentum band, and cluster density without Turkish leaks in English", () => {
    const anchor = startup({ id: "a", name: "AnchorYC", role: "YC_REF", embedding: [1, 0] });
    const target = startup({
      id: "t",
      name: "TargetTR",
      role: "TR_CANDIDATE",
      embedding: [0.8, 0.6],
      hasTechnicalDocs: true,
      hasPricingOrSelfServe: true,
      hasHiringSignal: true,
      concepts: ["zero-trust", "ot-ics"],
      complianceAndGrantBadges: ["ISO 27001"],
      signals: {
        grantTraction: 0.75,
        githubMomentum: 0.5,
        momentum: 0.64,
        founderDepth: 0.6,
        stageFit: 0.92,
        grantPrograms: ["TUBITAK 1501"],
        github: {
          org: "target-tr",
          profileUrl: "https://github.com/target-tr",
          publicRepoCount: 4,
          totalStars: 40,
          lastPushAt: "2026-01-01T00:00:00Z",
          metricsStatus: "ok",
        },
      },
    });
    const ranked = DealScoringStrategy(target, anchor, defaultWeights, { similarity: 45, momentum: 40 });
    const compositeEn = explainCompositeDeal(ranked, "en", "AnchorYC");
    const techFactorEn = explainDealFactor(ranked, "momentum", "en", "AnchorYC");
    const maturityEn = explainTechnicalMaturity(target, "en");
    const momentumEn = explainMomentum(target, "en");
    const clusterEn = explainClusterDensity(
      { id: "c1", label: "Cyber", vertical: "Cybersecurity", ycEuCount: 4, ycCount: 3, euCount: 1, trCount: 1, densityGap: 0.6, gapRatio: 0.6 },
      "en",
    );

    expect(compositeEn.at(-1)?.detail).toContain(`${ranked.total.toFixed(1)} / 100`);
    expect(techFactorEn.length).toBeGreaterThan(3);
    expect(maturityEn.some((line) => line.detail.includes("/docs or /api"))).toBe(true);
    expect(momentumEn[0]?.detail).toContain("12 + 84 x");
    expect(clusterEn[1]?.detail).toContain("(3 + 1 - 1) / 5");

    for (const group of [compositeEn, techFactorEn, maturityEn, momentumEn, clusterEn]) {
      for (const line of group) {
        expect(turkishChars.test(`${line.label} ${line.detail}`)).toBe(false);
      }
    }
  });
});
