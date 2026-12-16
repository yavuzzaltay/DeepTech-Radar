import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TerminalApp } from "@/components/terminal-app";
import { resetAnalystSession } from "@/data/analystSession";
import type { Dataset, Startup } from "@/domain/schema";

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
    signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.2, founderDepth: 0, stageFit: 0.5, grantPrograms: [], github: null },
    coordinates: { x: 20, y: 30 },
    clusterId: "c0",
    embedding: [1, 0, 0, 0],
    overlap: {
      status: "NEW_THESIS_EXPANSION",
      closestPortfolioName: "M-Based",
      closestPortfolioId: "m-based-com",
      closestPortfolioScore: 0.1,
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
    embeddingModel: "sentence-transformers/all-MiniLM-L6-v2",
    projection: "umap",
    counts: { total: 3, YC_REF: 1, METU70_PORTFOLIO: 0, TR_CANDIDATE: 2, EU_CANDIDATE: 0 },
    sources: [
      {
        name: "Y Combinator OSS API",
        url: "https://yc-oss.github.io/api/companies/all.json",
        fetchedAt: "2026-01-01T00:00:00+00:00",
        httpStatus: 200,
        recordCount: 1,
      },
    ],
    methodology: {
      similarity: "cosine",
      composite: "weighted sum",
      overlap: "thresholds",
      gapScore: "1 - closest",
      founderFit: "gap and fit",
      pii: "stripped",
      tracking: "none",
    },
  },
  clusters: [{ id: "c0", label: "Cybersecurity", vertical: "Cybersecurity", ycEuCount: 1, trCount: 2, densityGap: 0 }],
  startups: [
    startup({ id: "anchor", name: "Anchor YC", role: "YC_REF", region: "US", country: "United States", ventureStudio: {
      closestLocalName: "HighSim",
      closestLocalId: "sim",
      closestLocalWebsite: "https://sim.example",
      closestLocalSimilarity: 0.2,
      gapScore: 0.8,
      localizationFitScore: 0.6,
      gapReason: "Untapped Opportunity",
      bootstrapViable: true,
      estimatedMvpWeeks: 8,
      salesFriction: "Low-Touch SME",
      moatTriggers: ["Local Infra Integration"],
      wedgeMvp: "Dar kapsamlı pilot tek iş akışından oluşur.",
      firstTenCustomers: "Teknokent içinden on operasyon ekibi.",
      grantEligibility: "Yazılım ağırlıklı programla uyumlu görünür. Karar değildir.",
      copySource: "heuristic",
    } }),
    startup({
      id: "sim",
      name: "HighSim",
      role: "TR_CANDIDATE",
      embedding: [1, 0, 0, 0],
      signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.2, founderDepth: 0, stageFit: 0, grantPrograms: [], github: null },
    }),
    startup({
      id: "grant",
      name: "HighGrant",
      role: "TR_CANDIDATE",
      embedding: [0, 1, 0, 0],
      signals: { grantTraction: 1, githubMomentum: 0, momentum: 0.8, founderDepth: 0, stageFit: 0, grantPrograms: [], github: null },
    }),
  ],
};

describe("terminal modes", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
  });

  it("switches between deal sourcing and white space", () => {
    render(<TerminalApp initialDataset={dataset} />);
    expect(screen.getByTestId("mode-deal")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "HighSim" }).length).toBeGreaterThan(0);
    fireEvent.keyDown(window, { key: "1" });
    expect(screen.getByText(/Her nokta bir şirket/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "2" });
    fireEvent.keyDown(window, { key: "4" });
    expect(screen.getByRole("button", { name: "Anchor YC" })).toBeInTheDocument();
    expect(screen.getByText("Neden Boş?")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "2" });
    expect(screen.getAllByRole("button", { name: "HighGrant" }).length).toBeGreaterThan(0);
  });

  it("re-ranks the table when the semantic weight is cleared", () => {
    render(<TerminalApp initialDataset={dataset} />);
    const table = document.querySelector("tbody");
    expect(table?.textContent?.indexOf("HighSim")).toBeLessThan(table?.textContent?.indexOf("HighGrant") ?? -1);
    fireEvent.click(screen.getByRole("button", { name: "Ağırlıkları ayarla" }));
    fireEvent.change(screen.getByRole("slider", { name: "Semantik" }), { target: { value: "0" } });
    const next = document.querySelector("tbody");
    expect(next?.textContent?.indexOf("HighGrant")).toBeLessThan(next?.textContent?.indexOf("HighSim") ?? -1);
  });

  it("switches the visible chrome between Turkish and English", () => {
    render(<TerminalApp initialDataset={dataset} />);
    const language = screen.getByRole("group", { name: "Dil" });
    expect(screen.getAllByText("Siber Güvenlik").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Cybersecurity")).toHaveLength(0);
    fireEvent.click(within(language).getByRole("button", { name: "EN" }));
    fireEvent.keyDown(window, { key: "4" });
    expect(screen.getByText("Why is it open?")).toBeInTheDocument();
    expect(screen.queryByText("Neden Boş?")).not.toBeInTheDocument();
    expect(screen.getAllByText("Cybersecurity").length).toBeGreaterThan(0);
    fireEvent.click(within(screen.getByRole("group", { name: "Language" })).getByRole("button", { name: "TR" }));
    expect(screen.getByText("Neden Boş?")).toBeInTheDocument();
    expect(screen.queryByText("Why is it open?")).not.toBeInTheDocument();
  });
});
