import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindView,
  bindWorkspace,
  getClientSession,
  getServerSession,
  patchSession,
  resetAnalystSession,
  subscribeSession,
} from "@/data/analystSession";
import { DatasetValidationError, StartupDatasetRepository } from "@/data/startupDatasetRepository";
import { WORKSPACE_KEY } from "@/domain/analystWorkspace";
import { LocaleProvider, useI18n } from "@/i18n/LocaleContext";

describe("StartupDatasetRepository", () => {
  it("throws DatasetValidationError with formatted issue paths for malformed payloads", () => {
    expect(() => new StartupDatasetRepository(null).load()).toThrow(DatasetValidationError);
    expect(() =>
      new StartupDatasetRepository({
        meta: { generatedAt: "2026-01-01" },
        clusters: [],
        startups: [{ id: "x", role: "INVALID_ROLE" }],
      }).load(),
    ).toThrow(/meta\.|startups\./);
  });

  it("rejects empty embeddings, invalid verticals, and invalid regions", () => {
    const invalid = {
      meta: {
        generatedAt: "2026-01-01T00:00:00Z",
        pipelineVersion: "1.0.0",
        embeddingModel: "mini",
        projection: "umap",
        counts: { total: 1 },
        sources: [],
        methodology: { similarity: "a", composite: "b", overlap: "c", gapScore: "d", founderFit: "e", pii: "f", tracking: "g" },
      },
      clusters: [],
      startups: [
        {
          id: "s1",
          name: "BadRecord",
          role: "TR_CANDIDATE",
          website: "https://example.com",
          domain: "example.com",
          country: "Turkey",
          region: "MARS",
          vertical: "Consumer Gaming",
          tags: [],
          oneLiner: "Test",
          description: "Test description",
          batch: null,
          stage: null,
          teamSize: null,
          sourceName: "Fixture",
          sourceUrl: "https://example.com/src",
          fetchedAt: "2026-01-01T00:00:00Z",
          verifiedAt: "2026-01-01T00:00:00Z",
          httpStatus: 200,
          verificationNote: null,
          signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.5, founderDepth: 0, stageFit: 0.5, grantPrograms: [], github: null },
          coordinates: { x: 10, y: 20 },
          clusterId: "c1",
          embedding: [],
          overlap: null,
          ventureStudio: null,
          displayName: "BadRecord",
          legalName: "BadRecord",
        },
      ],
    };
    expect(() => new StartupDatasetRepository(invalid).load()).toThrow(DatasetValidationError);
  });
});

describe("analystSession", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
  });

  it("hydrates view state from URL query params and falls back cleanly for server defaults", () => {
    expect(getServerSession().view.mode).toBe("deal");
    window.history.replaceState(null, "", "/?mode=studio&vertical=Cybersecurity&region=EU&anchor=yc1,yc2&cluster=c7&q=zero+trust");
    const session = getClientSession();
    expect(session.view).toEqual({
      mode: "studio",
      vertical: "Cybersecurity",
      region: "EU",
      anchorIds: ["yc1", "yc2"],
      cluster: "c7",
      q: "zero trust",
    });
  });

  it("persists workspace to localStorage, syncs view query to history, and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSession(listener);

    bindView("mode")("ecosystem");
    bindView("region")("TR");
    bindWorkspace("shortlist")((current) => [...current, "tr1"]);
    patchSession({ workspace: { notesByStartupId: { tr1: "Corporate pilot note" } } });

    expect(listener).toHaveBeenCalledTimes(4);
    expect(window.location.search).toContain("mode=ecosystem");
    expect(window.location.search).toContain("region=TR");

    const stored = JSON.parse(window.localStorage.getItem(WORKSPACE_KEY) ?? "{}") as { shortlist?: string[]; notesByStartupId?: Record<string, string> };
    expect(stored.shortlist).toEqual(["tr1"]);
    expect(stored.notesByStartupId?.tr1).toBe("Corporate pilot note");

    unsubscribe();
    bindView("q")("battery");
    expect(listener).toHaveBeenCalledTimes(4);
  });
});

describe("LocaleProvider and useI18n", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = "";
  });

  function Probe() {
    const { locale, setLocale, t } = useI18n();
    return (
      <div>
        <span data-testid="loc">{locale}</span>
        <span data-testid="brand">{t.modeDeal}</span>
        <button type="button" onClick={() => setLocale("en")}>ToEN</button>
      </div>
    );
  }

  it("defaults to Turkish, switches to English, persists to localStorage, and updates document lang", () => {
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );

    expect(screen.getByTestId("loc")).toHaveTextContent("tr");
    expect(screen.getByTestId("brand")).toHaveTextContent("[2] Yatırım Radarı");
    expect(document.documentElement.lang).toBe("tr");

    fireEvent.click(screen.getByRole("button", { name: "ToEN" }));
    expect(screen.getByTestId("loc")).toHaveTextContent("en");
    expect(screen.getByTestId("brand")).toHaveTextContent("[2] Deal sourcing");
    expect(window.localStorage.getItem("deeptech-radar.locale")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("throws an explicit error if useI18n is called outside LocaleProvider", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => render(<Probe />)).toThrow("useI18n must be used inside LocaleProvider");
    } finally {
      consoleError.mockRestore();
    }
  });
});
