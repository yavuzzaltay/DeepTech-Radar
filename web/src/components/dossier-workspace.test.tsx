import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Dossier, TriageControls } from "@/components/dossier-workspace";
import { DealScoringStrategy, defaultWeights } from "@/domain/dealScoring";
import { defaultFounderConstraints, FounderFitScoringStrategy } from "@/domain/founderFit";
import type { Startup } from "@/domain/schema";
import { LocaleProvider } from "@/i18n/LocaleContext";

function makeStartup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role">): Startup {
  return {
    website: "https://secure.example.com",
    domain: "secure.example.com",
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Runtime OT security telemetry",
    description: "Runtime OT security telemetry for industrial control systems across factories.",
    batch: "W25",
    stage: "Seed",
    teamSize: 6,
    sourceName: "ODTU Teknokent",
    sourceUrl: "https://teknokent.example.com/record",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: {
      grantTraction: 0.7,
      githubMomentum: 0.4,
      momentum: 0.6,
      founderDepth: 0.5,
      stageFit: 0.8,
      grantPrograms: ["TUBITAK 1501"],
      github: {
        org: "ot-sec",
        profileUrl: "https://github.com/ot-sec",
        publicRepoCount: 3,
        totalStars: 25,
        lastPushAt: "2026-01-01T00:00:00Z",
        metricsStatus: "ok",
      },
    },
    coordinates: { x: 20, y: 30 },
    clusterId: "c1",
    embedding: [1, 0, 0, 0],
    overlap: {
      status: "TECH_OR_CUSTOMER_SYNERGY",
      closestPortfolioName: "M-Based",
      closestPortfolioId: "m-based",
      closestPortfolioScore: 0.52,
      sameVertical: true,
      explanationTr: "M-Based ile aynı dikeyde %52 benzerlik var.",
      explanationEn: "M-Based is 52% similar in the same vertical.",
    },
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    isNewInSnapshot: true,
    signalDelta: 0.15,
    deltaNote: { tr: "Yeni teknik doküman", en: "New technical docs" },
    hasTechnicalDocs: true,
    concepts: ["ot-ics", "zero-trust"],
    complianceAndGrantBadges: ["ISO 27001"],
    redFlags: [{ tr: "Müşteri kanıtı doğrulanmalı.", en: "Customer proof must be verified." }],
    screeningQuestions: [
      { tr: "İlk pilot kaç haftada kapandı?", en: "How many weeks did the first pilot take?" },
    ],
    evidenceSignals: [
      { category: "docs", label: "Technical docs", sourceUrl: "https://secure.example.com/docs" },
      { category: "unsafe", label: "Blocked item", sourceUrl: "javascript:alert(1)" },
    ],
    ...overrides,
  };
}

describe("TriageControls", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("reveals passReason dropdown only when status is PASSED and emits status/reason updates", () => {
    const onTriage = vi.fn();
    const { rerender } = render(
      <LocaleProvider>
        <TriageControls triage={{ status: "INBOX", passReason: null }} onTriage={onTriage} />
      </LocaleProvider>,
    );

    expect(screen.queryByRole("combobox", { name: "Eleme nedeni" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Ön eleme" }), { target: { value: "PASSED" } });
    expect(onTriage).toHaveBeenCalledWith("PASSED", null);

    rerender(
      <LocaleProvider>
        <TriageControls triage={{ status: "PASSED", passReason: null }} onTriage={onTriage} />
      </LocaleProvider>,
    );

    const reasonSelect = screen.getByRole("combobox", { name: "Eleme nedeni" });
    expect(reasonSelect).toBeInTheDocument();
    fireEvent.change(reasonSelect, { target: { value: "OFF_THESIS" } });
    expect(onTriage).toHaveBeenCalledWith("PASSED", "OFF_THESIS");
  });
});

describe("Dossier", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders empty state when no startup is selected and invokes onBack", () => {
    const onBack = vi.fn();
    render(
      <LocaleProvider>
        <Dossier
          startup={null}
          anchor={null}
          ranked={null}
          neighbors={[]}
          notes=""
          checked={[]}
          triage={{ status: "INBOX", passReason: null }}
          locale="tr"
          onBack={onBack}
          onNotes={vi.fn()}
          onToggleQuestion={vi.fn()}
          onTriage={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.getByText(/Radardan bir TR veya AB adayı seç/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "[2] Yatırım Radarı" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("renders deal signals, sanitized evidence links, questions, notes, and triggers IC memo download", () => {
    const anchor = makeStartup({ id: "a1", name: "AnchorYC", role: "YC_REF", country: "United States", region: "US" });
    const candidate = makeStartup({ id: "c1", name: "AnatoliaOT", role: "TR_CANDIDATE" });
    const ranked = DealScoringStrategy(candidate, anchor, defaultWeights, { similarity: 45, momentum: 40 });
    const onNotes = vi.fn();
    const onToggleQuestion = vi.fn();

    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:ic-memo-test");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      render(
        <LocaleProvider>
          <Dossier
            startup={candidate}
            anchor={anchor}
            anchorLabel="AnchorYC"
            ranked={ranked}
            neighbors={[{ id: "n1", displayName: "NeighborEU", role: "EU_CANDIDATE", similarity: 0.84 }]}
            notes="Initial technical review"
            checked={["How many weeks did the first pilot take?"]}
            triage={{ status: "SHORTLIST", passReason: null }}
            locale="tr"
            onBack={vi.fn()}
            onNotes={onNotes}
            onToggleQuestion={onToggleQuestion}
            onTriage={vi.fn()}
          />
        </LocaleProvider>,
      );

      expect(screen.getByRole("heading", { name: "AnatoliaOT" })).toBeInTheDocument();
      expect(screen.getByText("NEW")).toBeInTheDocument();
      expect(screen.getByText("+DELTA")).toBeInTheDocument();
      expect(screen.getByText("Doküman")).toBeInTheDocument();
      expect(screen.getByText("GitHub")).toBeInTheDocument();
      expect(screen.getByText("ISO 27001")).toBeInTheDocument();
      expect(screen.getByText("Müşteri kanıtı doğrulanmalı.")).toBeInTheDocument();
      expect(screen.getByText("NeighborEU")).toBeInTheDocument();
      expect(screen.getByText("84.0%")).toBeInTheDocument();
      expect(screen.getByText("M-Based ile aynı dikeyde %52 benzerlik var.")).toBeInTheDocument();

      // Safe evidence renders as a link; unsafe javascript: evidence falls back to a span
      expect(screen.getByRole("link", { name: "Teknik doküman / API" })).toHaveAttribute("href", "https://secure.example.com/docs");
      expect(screen.queryByRole("link", { name: "Blocked item" })).not.toBeInTheDocument();
      expect(screen.getByText("Blocked item").tagName).toBe("SPAN");

      // Screening checkbox toggling
      const checkbox = screen.getByRole("checkbox", { name: "İlk pilot kaç haftada kapandı?" });
      expect(checkbox).toBeChecked();
      fireEvent.click(checkbox);
      expect(onToggleQuestion).toHaveBeenCalledWith("How many weeks did the first pilot take?");

      // Notes callback
      fireEvent.change(screen.getByRole("textbox", { name: "Analist notu" }), { target: { value: "Updated note" } });
      expect(onNotes).toHaveBeenCalledWith("Updated note");

      // Download memo button triggers Blob download and revokes URL
      fireEvent.click(screen.getByRole("button", { name: /IC memo indir/i }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:ic-memo-test");
    } finally {
      createObjectURL.mockRestore();
      revokeObjectURL.mockRestore();
      clickSpy.mockRestore();
    }
  });

  it("renders FounderFit breakdown when viewing a YC studio startup without a RankedDeal", () => {
    window.localStorage.setItem("deeptech-radar.locale", "en");
    const yc = makeStartup({
      id: "yc-fit",
      name: "StudioIdea",
      role: "YC_REF",
      country: "United States",
      region: "US",
      ventureStudio: {
        closestLocalName: "LocalSec",
        closestLocalId: "l1",
        closestLocalWebsite: "https://local.example.com",
        closestLocalSimilarity: 0.2,
        gapScore: 0.8,
        localizationFitScore: 0.7,
        gapReason: "Untapped Opportunity",
        bootstrapViable: true,
        softwareFirst: true,
        fundingFit: "TUBITAK_BIGG",
        estimatedMvpWeeks: 8,
        salesFriction: "Low-Touch SME",
        moatTriggers: [],
        wedgeMvp: "Single workflow pilot",
        firstTenCustomers: "Ten SMEs",
        grantEligibility: "Aligned with BIGG.",
        copySource: "heuristic",
      },
    });
    const local = makeStartup({ id: "l1", name: "LocalSec", role: "TR_CANDIDATE", embedding: [0.2, 0.98, 0, 0] });
    const constraints = { ...defaultFounderConstraints, skills: ["cyber-systems" as const] };
    const gapFit = FounderFitScoringStrategy(yc, [local], constraints);
    expect(gapFit).not.toBeNull();

    render(
      <LocaleProvider>
        <Dossier
          startup={yc}
          anchor={null}
          ranked={null}
          gapFit={gapFit}
          constraints={constraints}
          neighbors={[]}
          notes=""
          checked={[]}
          triage={{ status: "INBOX", passReason: null }}
          locale="en"
          onBack={vi.fn()}
          onNotes={vi.fn()}
          onToggleQuestion={vi.fn()}
          onTriage={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.getByText(`${gapFit!.total.toFixed(1)} / 100`)).toBeInTheDocument();
    expect(screen.getByText("Skill overlap")).toBeInTheDocument();
    expect(screen.getByText("M-Based is 52% similar in the same vertical.")).toBeInTheDocument();
  });
});
