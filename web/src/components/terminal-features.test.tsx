import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalApp } from "@/components/terminal-app";
import { resetAnalystSession } from "@/data/analystSession";
import { NO_ANCHOR } from "@/domain/dealScoring";
import type { Dataset, Startup } from "@/domain/schema";

function makeStartup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role">): Startup {
  return {
    website: `https://${overrides.id}.example.com`,
    domain: `${overrides.id}.example.com`,
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Industrial zero trust security software",
    description: "Industrial zero trust security software for factories and critical infrastructure.",
    batch: "W25",
    stage: "Seed",
    teamSize: 5,
    sourceName: "Fixture Source",
    sourceUrl: "https://source.example.com/list",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: {
      grantTraction: 0.2,
      githubMomentum: 0.2,
      momentum: 0.45,
      founderDepth: 0.3,
      stageFit: 0.6,
      grantPrograms: [],
      github: null,
    },
    coordinates: { x: 25, y: 35 },
    clusterId: "c1",
    embedding: [1, 0, 0, 0],
    overlap: {
      status: "NEW_THESIS_EXPANSION",
      closestPortfolioName: "M-Based",
      closestPortfolioId: "metu1",
      closestPortfolioScore: 0.15,
      sameVertical: false,
    },
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    ...overrides,
  };
}

function makeStudio(overrides: Partial<NonNullable<Startup["ventureStudio"]>> = {}): NonNullable<Startup["ventureStudio"]> {
  return {
    closestLocalName: "AnatoliaSec",
    closestLocalId: "tr1",
    closestLocalWebsite: "https://tr1.example.com",
    closestLocalSimilarity: 0.2,
    gapScore: 0.8,
    localizationFitScore: 0.7,
    gapReason: "Untapped Opportunity",
    bootstrapViable: true,
    softwareFirst: true,
    fundingFit: "TUBITAK_BIGG",
    estimatedMvpWeeks: 8,
    salesFriction: "Low-Touch SME",
    moatTriggers: ["KVKK / NIS2 / AI Act"],
    wedgeMvp: "Single workflow SaaS pilot.",
    firstTenCustomers: "Ten industrial IT teams.",
    grantEligibility: "TÜBİTAK 1812 BİGG ile uyumlu görünür. Karar değildir.",
    copySource: "heuristic",
    ...overrides,
  };
}

function createFixtureDataset(): Dataset {
  return {
    meta: {
      generatedAt: "2026-01-15T10:00:00+00:00",
      pipelineVersion: "1.0.0",
      embeddingModel: "sentence-transformers/all-MiniLM-L6-v2",
      projection: "umap",
      counts: { total: 7, YC_REF: 4, METU70_PORTFOLIO: 1, TR_CANDIDATE: 1, EU_CANDIDATE: 1 },
      sources: [
        {
          name: "Y Combinator OSS API",
          url: "https://yc-oss.github.io/api/companies/all.json",
          fetchedAt: "2026-01-15T10:00:00+00:00",
          httpStatus: 200,
          recordCount: 4,
        },
      ],
      methodology: {
        similarity: "cosine",
        composite: "weighted sum",
        overlap: "thresholds",
        gapScore: "1 - closest",
        founderFit: "gap + fit",
        pii: "stripped",
        tracking: "none",
      },
    },
    clusters: [
      { id: "c1", label: "Zero Trust", vertical: "Cybersecurity", ycEuCount: 2, trCount: 1, densityGap: 0.3, clusterLabelTr: "Sıfır Güven", clusterLabelEn: "Zero Trust" },
      { id: "c2", label: "Battery Grid", vertical: "Energy & Climate Tech", ycEuCount: 2, trCount: 0, densityGap: 0.9, clusterLabelTr: "Batarya Şebeke", clusterLabelEn: "Battery Grid" },
    ],
    startups: [
      makeStartup({
        id: "yc1",
        name: "AlphaYC",
        role: "YC_REF",
        country: "United States",
        region: "US",
        vertical: "Cybersecurity",
        embedding: [1, 0, 0, 0],
        ventureStudio: makeStudio({ estimatedMvpWeeks: 6, softwareFirst: true, bootstrapViable: true }),
      }),
      makeStartup({
        id: "yc2",
        name: "BetaYC",
        role: "YC_REF",
        country: "United States",
        region: "US",
        vertical: "Cybersecurity",
        embedding: [0, 1, 0, 0],
        ventureStudio: makeStudio({ estimatedMvpWeeks: 10, softwareFirst: true, bootstrapViable: true }),
      }),
      makeStartup({
        id: "yc3",
        name: "GammaYC",
        role: "YC_REF",
        country: "United States",
        region: "US",
        vertical: "Energy & Climate Tech",
        clusterId: "c2",
        embedding: [0, 0, 1, 0],
        ventureStudio: makeStudio({ estimatedMvpWeeks: 12, softwareFirst: false, bootstrapViable: false, salesFriction: "Enterprise / B2G" }),
      }),
      makeStartup({
        id: "yc4",
        name: "DeltaYC",
        role: "YC_REF",
        country: "United States",
        region: "US",
        vertical: "Cybersecurity",
        embedding: [0.5, 0.5, 0, 0],
        ventureStudio: makeStudio({ estimatedMvpWeeks: 8, softwareFirst: true, bootstrapViable: true }),
      }),
      makeStartup({
        id: "metu1",
        name: "M-Based",
        role: "METU70_PORTFOLIO",
        country: "Turkey",
        region: "TR",
        vertical: "Energy & Climate Tech",
        embedding: [0, 0, 1, 0],
      }),
      makeStartup({
        id: "tr1",
        name: "AnatoliaSec",
        role: "TR_CANDIDATE",
        country: "Turkey",
        region: "TR",
        vertical: "Cybersecurity",
        oneLiner: "Zero trust firewall for industrial plants",
        description: "Zero trust firewall for industrial plants and operational technology networks.",
        embedding: [1, 0, 0, 0],
        isNewInSnapshot: true,
        signalDelta: 0.2,
      }),
      makeStartup({
        id: "eu1",
        name: "BerlinGrid",
        role: "EU_CANDIDATE",
        country: "Germany",
        region: "EU",
        vertical: "Energy & Climate Tech",
        clusterId: "c2",
        oneLiner: "Battery storage forecasting for wind farms",
        description: "Battery storage forecasting software for European utility grid operators.",
        embedding: [0, 1, 0, 0],
        signals: {
          grantTraction: 0.9,
          githubMomentum: 0.6,
          momentum: 0.78,
          founderDepth: 0.7,
          stageFit: 0.8,
          grantPrograms: ["EIC Accelerator"],
          github: null,
        },
      }),
    ],
  };
}

describe("TerminalApp dataset fetch states", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
    vi.restoreAllMocks();
  });

  it("shows loading screen then renders fetched dataset", async () => {
    const dataset = createFixtureDataset();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => dataset,
      }),
    );

    try {
      render(<TerminalApp />);
      expect(screen.getByText("VERİ YÜKLENİYOR")).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getAllByRole("button", { name: "AnatoliaSec" }).length).toBeGreaterThan(0);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows rejected screen on HTTP error and on invalid dataset schema", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({}),
      }),
    );

    try {
      const { unmount } = render(<TerminalApp />);
      await waitFor(() => {
        expect(screen.getByText("DATASET REDDEDİLDİ")).toBeInTheDocument();
        expect(screen.getByText(/dataset HTTP 503/)).toBeInTheDocument();
      });
      unmount();

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ meta: {}, startups: "not-an-array" }),
        }),
      );
      render(<TerminalApp />);
      await waitFor(() => {
        expect(screen.getByText("DATASET REDDEDİLDİ")).toBeInTheDocument();
        expect(screen.getByText(/meta\.generatedAt:/)).toBeInTheDocument();
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("TerminalApp deal sourcing features", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
  });

  it("switches to NO_ANCHOR general mode, disables semantic slider, and restores prior weights on return", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    fireEvent.click(screen.getByRole("button", { name: "Ağırlıkları ayarla" }));
    const semanticSlider = screen.getByRole("slider", { name: "Semantik" });
    expect(semanticSlider).not.toBeDisabled();
    expect(semanticSlider).toHaveValue("40");

    fireEvent.change(screen.getByRole("combobox", { name: "Kıyas çapası" }), { target: { value: NO_ANCHOR } });
    expect(screen.getByText(/Genel sinyal taraması aktif/)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Semantik" })).toBeDisabled();
    expect(screen.getByRole("slider", { name: "Semantik" })).toHaveValue("0");
    expect(screen.getAllByText("N/A — Genel Mod").length).toBeGreaterThan(0);

    // Return to an anchor and verify weights restore
    fireEvent.change(screen.getByRole("combobox", { name: "Kıyas çapası" }), { target: { value: "yc1" } });
    expect(screen.queryByText(/Genel sinyal taraması aktif/)).not.toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Semantik" })).not.toBeDisabled();
    expect(screen.getByRole("slider", { name: "Semantik" })).toHaveValue("40");
  });

  it("adds multiple thesis anchors and removes anchor chips", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    fireEvent.change(screen.getByRole("combobox", { name: "+ Teze ekle" }), { target: { value: "yc2" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Teze ekle" }));

    expect(screen.getByRole("button", { name: "AlphaYC ×" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "BetaYC ×" })).toBeInTheDocument();
    expect(screen.getByText("AlphaYC + BetaYC")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "AlphaYC ×" }));
    expect(screen.queryByRole("button", { name: "AlphaYC ×" })).not.toBeInTheDocument();
  });

  it("filters deals by region, vertical, rising-only, and thesis search with empty state", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    // Region filter: EU only
    fireEvent.click(screen.getByRole("button", { name: "AB" }));
    expect(screen.getAllByRole("button", { name: "BerlinGrid" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "AnatoliaSec" })).not.toBeInTheDocument();

    // Back to ALL, then enable rising-only filter (only AnatoliaSec has isNewInSnapshot/signalDelta > 0)
    fireEvent.click(screen.getByRole("button", { name: "Tümü" }));
    fireEvent.click(screen.getByTestId("new-rising"));
    expect(screen.getAllByRole("button", { name: "AnatoliaSec" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "BerlinGrid" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("new-rising"));

    // Vertical filter: Energy & Climate Tech
    fireEvent.change(screen.getByRole("combobox", { name: "Dikey" }), { target: { value: "Energy & Climate Tech" } });
    expect(screen.getAllByRole("button", { name: "BerlinGrid" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "AnatoliaSec" })).not.toBeInTheDocument();

    // Unmatched thesis search renders empty state
    fireEvent.change(screen.getByTestId("thesis-search"), { target: { value: "quantumfusionnonexistent" } });
    expect(screen.getByText("Tez sorgusu sonuç vermedi.")).toBeInTheDocument();
  });
});

describe("TerminalApp drawers, modals, keyboard shortcuts, and workspace I/O", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
  });

  it("adds and removes a custom portfolio company with PII scrubbing and recomputes overlap live", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Portföy" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Şirket adı" }), { target: { value: "Northgrid founder@northgrid.example" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Alan adı" }), { target: { value: "https://www.northgrid.example/about" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Ürün özeti" }), { target: { value: "zero trust firewall industrial plants https://secret.example" } });
    fireEvent.click(screen.getByRole("button", { name: "Şirket ekle" }));

    // Custom entry appears without PII and with normalized domain
    expect(screen.getByText("Northgrid · northgrid.example")).toBeInTheDocument();
    // AnatoliaSec overlap recomputed against Northgrid -> OVERLAP_RISK (ÇAKIŞMA RİSKİ)
    expect(screen.getAllByText("ÇAKIŞMA RİSKİ").length).toBeGreaterThan(0);

    // Removing the custom entry removes it from the list
    fireEvent.click(screen.getByRole("button", { name: "Çıkar" }));
    expect(screen.queryByText("Northgrid · northgrid.example")).not.toBeInTheDocument();
  });

  it("handles keyboard navigation, shortlist pinning, input suppression, and layered Escape closing", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    // '/' focuses thesis search
    const search = screen.getByTestId("thesis-search");
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(search);

    // Mode keys fired while inside an input are ignored
    fireEvent.keyDown(search, { key: "4" });
    expect(screen.queryByText("Kurucu kısıtları")).not.toBeInTheDocument();
    search.blur();

    // 'j' moves active row, 's' pins to shortlist, 'Enter' opens inspector
    fireEvent.keyDown(window, { key: "j" });
    const firstRow = document.querySelector("tbody tr");
    expect(firstRow).toHaveAttribute("data-active", "true");

    fireEvent.keyDown(window, { key: "s" });
    expect(screen.getByRole("button", { name: "Kısa liste (1)" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByTestId("inspector")).toBeInTheDocument();

    // Open Portfolio, Shortlist, and Audit on top of Inspector, then verify layered Escape order
    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Portföy" }));
    fireEvent.click(screen.getByRole("button", { name: "Kısa liste (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Yöntem ve denetim" }));
    expect(screen.getByRole("dialog", { name: "Yöntem ve denetim" })).toBeInTheDocument();

    // 1st Escape closes AuditModal
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Yöntem ve denetim" })).not.toBeInTheDocument();
    expect(screen.getByText("Tedarik özeti")).toBeInTheDocument();

    // 2nd Escape closes ShortlistDrawer
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Tedarik özeti")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Portföyü kapat" })).toBeInTheDocument();

    // 3rd Escape closes PortfolioDrawer
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Portföyü kapat" })).not.toBeInTheDocument();
    expect(screen.getByTestId("inspector")).toBeInTheDocument();

    // 4th Escape closes Inspector
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("inspector")).not.toBeInTheDocument();
  });

  it("imports a valid workspace JSON file and safely ignores corrupted files", async () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    // Invalid JSON file should not crash or alter shortlist
    const badFile = new File(["{not-valid-json"], "bad.json", { type: "application/json" });
    Object.defineProperty(badFile, "text", { value: async () => "{not-valid-json" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Kısa liste (0)" })).toBeInTheDocument();
    });

    // Valid workspace JSON restores shortlist
    const validPayload = JSON.stringify({
      version: 1,
      shortlist: ["tr1", "eu1"],
      compare: [],
      weights: { semantic: 40, grant: 20, momentum: 20, founder: 10, stage: 10 },
      thresholds: { similarity: 45, momentum: 40 },
      triageByStartupId: {},
      notesByStartupId: {},
      checkedQuestionsByStartupId: {},
      customPortfolio: [],
      portfolioCompanyIds: [],
    });
    const goodFile = new File([validPayload], "workspace.json", { type: "application/json" });
    Object.defineProperty(goodFile, "text", { value: async () => validPayload });
    fireEvent.change(fileInput, { target: { files: [goodFile] } });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Kısa liste (2)" })).toBeInTheDocument();
    });
  });

  it("filters Venture Studio ideas by founder constraints, toggles skills, and manages the 3-idea CompareTable", () => {
    const dataset = createFixtureDataset();
    render(<TerminalApp initialDataset={dataset} />);

    fireEvent.click(screen.getByTestId("mode-gap"));
    expect(screen.getByText("Kurucu kısıtları")).toBeInTheDocument();

    // GammaYC has Enterprise / B2G friction (default max is Mid-Market B2B), so 3 software YC ideas match
    expect(screen.getByRole("button", { name: "AlphaYC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "BetaYC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "DeltaYC" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "GammaYC" })).not.toBeInTheDocument();

    // Toggle a founder skill chip -> activates skill factor bucket
    const cyberSkill = screen.getByRole("button", { name: "Siber Güvenlik / Sistem" });
    expect(cyberSkill).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(cyberSkill);
    expect(cyberSkill).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText(/Yetkinlik uyumu \+/).length).toBeGreaterThan(0);

    // Pin 3 ideas into CompareTable, then unpin one
    const compareButtons = screen.getAllByRole("button", { name: "+ Kıyasla" });
    expect(compareButtons.length).toBe(3);
    fireEvent.click(compareButtons[0]!);
    fireEvent.click(compareButtons[1]!);
    fireEvent.click(compareButtons[2]!);

    const compareHeading = screen.getByText("Fikir kıyaslama masası");
    const compareSection = compareHeading.closest("section") as HTMLElement;
    expect(within(compareSection).getAllByRole("row")).toHaveLength(4); // 1 header + 3 pinned

    fireEvent.click(within(compareSection).getByRole("button", { name: "Kapat AlphaYC" }));
    expect(within(compareSection).getAllByRole("row")).toHaveLength(3);

    // Tightening max MVP weeks to 5 filters out all ideas (min is 6) -> empty gap state
    fireEvent.change(screen.getByRole("slider", { name: "Maks. MVP süresi" }), { target: { value: "5" } });
    expect(screen.getByText("Kısıtlara uyan YC fırsatı yok.")).toBeInTheDocument();
  });
});
