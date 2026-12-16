import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TerminalApp } from "@/components/terminal-app";
import { resetAnalystSession } from "@/data/analystSession";
import { METRIC_GLOSSARY, walkGlossary, type GlossaryEntry } from "@/i18n/metricGlossary";
import type { Dataset, Startup } from "@/domain/schema";

const fields: Array<keyof GlossaryEntry> = ["title", "whatItMeasures", "howItsCalculated", "howToInterpret"];
const turkishLetters = /[çğıöşüÇĞİÖŞÜıİ]/u;

function startup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role">): Startup {
  return {
    website: "https://example.com",
    domain: "example.com",
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Public product line",
    description: "Public product description long enough for the terminal fixture and the scoring tests.",
    batch: "W25",
    stage: "Early",
    teamSize: 3,
    sourceName: "Fixture",
    sourceUrl: "https://example.com/source",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: { grantTraction: 0.2, githubMomentum: 0.3, momentum: 0.4, founderDepth: 0.2, stageFit: 0.5, grantPrograms: [], github: null },
    coordinates: { x: 20, y: 30 },
    clusterId: "c0",
    embedding: [1, 0, 0, 0],
    overlap: {
      status: "NEW_THESIS_EXPANSION",
      closestPortfolioName: "M-Based",
      closestPortfolioId: "m-based",
      closestPortfolioScore: 0.2,
      sameVertical: false,
    },
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    ...overrides,
  };
}

const dataset: Dataset = {
  meta: {
    generatedAt: "2026-01-01T00:00:00+00:00",
    pipelineVersion: "1.0.0",
    embeddingModel: "test",
    projection: "umap",
    counts: { total: 3 },
    sources: [{ name: "Fixture", url: "https://example.com/source", fetchedAt: "2026-01-01T00:00:00+00:00", httpStatus: 200, recordCount: 1 }],
    methodology: { similarity: "cosine", composite: "sum", overlap: "rules", gapScore: "1-s", founderFit: "gap", pii: "stripped", tracking: "none" },
  },
  clusters: [{ id: "c0", label: "Cybersecurity", vertical: "Cybersecurity", ycEuCount: 1, trCount: 1, densityGap: 0.2, ycCount: 1, euCount: 0, gapRatio: 0.2, clusterLabelTr: "Siber", clusterLabelEn: "Cyber" }],
  startups: [
    startup({
      id: "anchor",
      name: "Anchor YC",
      role: "YC_REF",
      region: "US",
      country: "United States",
      ventureStudio: {
        closestLocalName: "Local Co",
        closestLocalId: "local",
        closestLocalWebsite: "https://local.example",
        closestLocalSimilarity: 0.3,
        gapScore: 0.7,
        localizationFitScore: 0.5,
        gapReason: "Untapped Opportunity",
        bootstrapViable: true,
        estimatedMvpWeeks: 8,
        salesFriction: "Low-Touch SME",
        moatTriggers: [],
        wedgeMvp: "One module pilot.",
        firstTenCustomers: "Ten plant managers.",
        grantEligibility: "Program uyumlu görünür. Karar değildir.",
        copySource: "heuristic",
      },
    }),
    startup({ id: "local", name: "Local Co", role: "TR_CANDIDATE", embedding: [0, 1, 0, 0] }),
  ],
};

describe("metric glossary", () => {
  it("fills every explanation field in both locales", () => {
    for (const locale of ["tr", "en"] as const) {
      const seen: GlossaryEntry[] = [];
      walkGlossary(METRIC_GLOSSARY[locale], (item) => seen.push(item));
      expect(seen.length).toBeGreaterThan(20);
      for (const item of seen) {
        for (const field of fields) expect(item[field].trim().length).toBeGreaterThan(0);
        if (locale === "en") expect(turkishLetters.test(Object.values(item).join(" "))).toBe(false);
      }
    }
  });

  it("explains every header and score in each workspace", () => {
    render(<TerminalApp initialDataset={dataset} />);
    const assertSurface = () => {
      for (const header of document.querySelectorAll("th")) {
        expect(header.querySelector("[data-explain-key]")).toBeTruthy();
      }
      for (const score of document.querySelectorAll("[data-explain-score]")) {
        expect(score.getAttribute("data-explain-key")?.length).toBeGreaterThan(0);
      }
    };
    assertSurface();
    const score = document.querySelector("[data-explain-score]");
    expect(score).toBeTruthy();
    fireEvent.click(score as Element);
    expect(screen.getByRole("dialog").textContent?.length).toBeGreaterThan(20);
    for (const key of ["1", "3", "4"]) {
      fireEvent.keyDown(window, { key });
      assertSurface();
    }
  });

  it("renders structured metric guide cards, live studio point strips, and YC dossier fit breakdowns", () => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
    render(<TerminalApp initialDataset={dataset} />);

    fireEvent.click(screen.getByRole("button", { name: /\? Metrikleri açıkla/i }));
    expect(screen.getByTestId("metric-guide").textContent).toContain("Bileşik skor");

    fireEvent.keyDown(window, { key: "4" });
    const studioGuide = screen.getByTestId("metric-guide").textContent ?? "";
    expect(studioGuide).toContain("Yerelleştirme uyumu");
    expect(studioGuide).toContain("Kısıt uyumu");
    expect(screen.getByText(/Bölgesel boşluk \+50\.0\/50/)).toBeInTheDocument();
    const fitScores = document.querySelectorAll('[data-explain-key="constraintFit"][data-explain-score="true"]');
    expect(fitScores.length).toBeGreaterThan(0);
    fireEvent.click(fitScores[0] as Element);
    const dialogText = screen.getByRole("dialog").textContent ?? "";
    expect(dialogText).toContain("1. Bölgesel boşluk (maks 50)");
    expect(dialogText).toContain("2. Yerelleştirme uyumu (maks 30)");

    fireEvent.click(screen.getByRole("button", { name: "Anchor YC" }));
    fireEvent.keyDown(window, { key: "3" });
    expect(screen.getAllByText("85.0 / 100").length).toBeGreaterThan(0);
  });
});
