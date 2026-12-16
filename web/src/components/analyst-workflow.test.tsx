import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TerminalApp } from "@/components/terminal-app";
import { resetAnalystSession } from "@/data/analystSession";
import { WORKSPACE_KEY, serializeWorkspace, emptyWorkspace } from "@/domain/analystWorkspace";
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
    clusterId: "c11",
    embedding: [1, 0, 0, 0],
    overlap: null,
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    screeningQuestions: [{ tr: "Kamuya acik artefakt nerede?", en: "Where is the public artifact?" }],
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
  clusters: [{ id: "c11", label: "Zero Trust", vertical: "Cybersecurity", ycEuCount: 1, trCount: 2, densityGap: 0.2, clusterLabelTr: "Zero Trust ve Kimlik", clusterLabelEn: "Zero Trust and Identity" }],
  startups: [
    startup({ id: "anchor", name: "Anchor YC", role: "YC_REF", region: "US", country: "United States", clusterId: "c0" }),
    startup({ id: "sim", name: "HighSim", role: "TR_CANDIDATE", embedding: [1, 0, 0, 0] }),
    startup({ id: "grant", name: "HighGrant", role: "TR_CANDIDATE", embedding: [0, 1, 0, 0], signals: { grantTraction: 1, githubMomentum: 0, momentum: 0.8, founderDepth: 0, stageFit: 0, grantPrograms: [], github: null } }),
  ],
};

describe("analyst workflow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    resetAnalystSession();
  });

  it("hydrates the shortlist and hides passed rows", () => {
    const workspace = emptyWorkspace();
    workspace.shortlist = ["grant"];
    workspace.triageByStartupId = { sim: { status: "PASSED", passReason: "OFF_THESIS" } };
    window.localStorage.setItem(WORKSPACE_KEY, serializeWorkspace(workspace));
    render(<TerminalApp initialDataset={dataset} />);
    expect(screen.getByRole("button", { name: "Kısa liste (1)" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "HighSim" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("checkbox", { name: "Elenenleri gizle" }));
    expect(screen.queryByRole("button", { name: "HighSim" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "HighGrant" }).length).toBeGreaterThan(0);
  });

  it("shows the localized cluster chip and opens an IC memo dossier", () => {
    window.history.replaceState(null, "", "/?cluster=c11");
    render(<TerminalApp initialDataset={dataset} />);
    expect(screen.getByTestId("cluster-filter")).toHaveTextContent("Zero Trust ve Kimlik ×");
    fireEvent.keyDown(window, { key: "j" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByTestId("inspector")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "d" });
    expect(screen.getByRole("button", { name: /IC memo/i })).toBeInTheDocument();
    expect(screen.getByText(/Yalnızca kurumsal not/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Kamuya acik artefakt nerede?" }));
    expect(screen.getByRole("checkbox", { name: "Kamuya acik artefakt nerede?" })).toBeChecked();
    const notes = screen.getByRole("textbox", { name: "Analist notu" });
    fireEvent.change(notes, { target: { value: "First call\nSecond line with spaces" } });
    expect(notes).toHaveValue("First call\nSecond line with spaces");

    fireEvent.click(screen.getByRole("button", { name: "Portföy" }));
    const filterInput = screen.getByPlaceholderText(/portföye eklenecek şirketi filtrele/i);
    fireEvent.change(filterInput, { target: { value: "HighGrant" } });
    expect(screen.queryByLabelText("HighSim")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/HighGrant/)).toBeInTheDocument();
  });
});
