import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EcosystemWorkspace } from "@/components/ecosystem-workspace";
import type { Dataset, Startup } from "@/domain/schema";
import { LocaleProvider } from "@/i18n/LocaleContext";

function makeStartup(id: string, name: string, role: Startup["role"]): Startup {
  return {
    id,
    name,
    role,
    website: "https://example.com",
    domain: `${id}.example.com`,
    country: role === "YC_REF" ? "United States" : "Turkey",
    region: role === "YC_REF" ? "US" : "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Public security product",
    description: "Public security product description long enough for schema fixtures.",
    batch: null,
    stage: "Early",
    teamSize: 5,
    sourceName: "Fixture",
    sourceUrl: "https://example.com/source",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.4, founderDepth: 0.3, stageFit: 0.5, grantPrograms: [], github: null },
    coordinates: { x: 30, y: 40 },
    clusterId: "c1",
    embedding: [1, 0, 0, 0],
    overlap: null,
    ventureStudio: null,
    displayName: name,
    legalName: name,
  };
}

function makeDataset(): Dataset {
  const clusters: Dataset["clusters"] = Array.from({ length: 10 }, (_, index) => ({
    id: `c${index}`,
    label: `Cluster ${index}`,
    vertical: "Cybersecurity" as const,
    ycEuCount: 2 + index,
    ycCount: 1 + index,
    euCount: 1,
    trCount: index % 2 === 0 ? 0 : 1,
    densityGap: index / 10,
    gapRatio: index / 10,
    clusterLabelTr: `Küme TR ${index}`,
    clusterLabelEn: `Cluster EN ${index}`,
  }));

  return {
    meta: {
      generatedAt: "2026-01-01T00:00:00+00:00",
      pipelineVersion: "1.0.0",
      embeddingModel: "test",
      projection: "umap",
      counts: { total: 2 },
      sources: [{ name: "Fixture", url: "https://example.com", fetchedAt: "2026-01-01T00:00:00+00:00", httpStatus: 200, recordCount: 2 }],
      methodology: { similarity: "c", composite: "s", overlap: "o", gapScore: "g", founderFit: "f", pii: "p", tracking: "t" },
    },
    clusters,
    startups: [makeStartup("yc1", "AnchorYC", "YC_REF"), makeStartup("tr1", "LocalTR", "TR_CANDIDATE")],
  };
}

describe("EcosystemWorkspace", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("triggers scenario callbacks and sorts cluster cards by gapRatio descending (capped at 8)", () => {
    const dataset = makeDataset();
    const onMetu = vi.fn();
    const onCandidates = vi.fn();
    const onIdeas = vi.fn();
    const onClusterDeals = vi.fn();
    const onClusterIdeas = vi.fn();

    render(
      <LocaleProvider>
        <EcosystemWorkspace
          dataset={dataset}
          startups={dataset.startups}
          anchorId="yc1"
          similarity={new Map([["tr1", 0.5]])}
          selectedId={null}
          onSelect={vi.fn()}
          onMetu={onMetu}
          onCandidates={onCandidates}
          onIdeas={onIdeas}
          onClusterDeals={onClusterDeals}
          onClusterIdeas={onClusterIdeas}
        />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /METU70 için en güçlü 5/ }));
    expect(onMetu).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Avrupa–Türkiye boşluğunun/ }));
    expect(onCandidates).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /6 haftada kurulabilecek/ }));
    expect(onIdeas).toHaveBeenCalledTimes(1);

    // Highest 8 clusters by gapRatio: c9 down to c2 (c1 and c0 excluded)
    const articles = screen.getAllByRole("article");
    expect(articles).toHaveLength(8);
    expect(articles[0]).toHaveTextContent("Küme TR 9");
    expect(articles[0]).toHaveTextContent("YC 10 · AB 1 · TR 1");
    expect(articles[0]).toHaveTextContent("+90%");
    expect(screen.queryByText("Küme TR 0")).not.toBeInTheDocument();
    expect(screen.queryByText("Küme TR 1")).not.toBeInTheDocument();

    // Clicking cluster action buttons forwards the sorted cluster id ("c9")
    const openDealButtons = screen.getAllByRole("button", { name: "Adayları aç" });
    const openIdeaButtons = screen.getAllByRole("button", { name: "YC fikirlerini aç" });
    fireEvent.click(openDealButtons[0]!);
    fireEvent.click(openIdeaButtons[0]!);
    expect(onClusterDeals).toHaveBeenCalledWith("c9");
    expect(onClusterIdeas).toHaveBeenCalledWith("c9");
  });

  it("renders English cluster labels and EU abbreviation in English locale", () => {
    window.localStorage.setItem("deeptech-radar.locale", "en");
    const dataset = makeDataset();

    render(
      <LocaleProvider>
        <EcosystemWorkspace
          dataset={dataset}
          startups={dataset.startups}
          anchorId="yc1"
          similarity={new Map()}
          selectedId={null}
          onSelect={vi.fn()}
          onMetu={vi.fn()}
          onCandidates={vi.fn()}
          onIdeas={vi.fn()}
          onClusterDeals={vi.fn()}
          onClusterIdeas={vi.fn()}
        />
      </LocaleProvider>,
    );

    const articles = screen.getAllByRole("article");
    expect(articles[0]).toHaveTextContent("Cluster EN 9");
    expect(articles[0]).toHaveTextContent("YC 10 · EU 1 · TR 1");
  });
});
