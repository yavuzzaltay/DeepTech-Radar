import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarketMap } from "@/components/market-map";
import type { Dataset, Startup } from "@/domain/schema";
import { LocaleProvider } from "@/i18n/LocaleContext";

function makeStartup(overrides: Partial<Startup> & Pick<Startup, "id" | "name" | "role">): Startup {
  return {
    website: "https://example.com",
    domain: `${overrides.id}.example.com`,
    country: "Turkey",
    region: "TR",
    vertical: "Cybersecurity",
    tags: ["cybersecurity"],
    oneLiner: "Industrial security platform",
    description: "Industrial security platform with public documentation and telemetry.",
    batch: null,
    stage: "Early",
    teamSize: 4,
    sourceName: "Fixture",
    sourceUrl: "https://example.com/source",
    fetchedAt: "2026-01-01T00:00:00+00:00",
    verifiedAt: "2026-01-01T00:00:00+00:00",
    httpStatus: 200,
    verificationNote: null,
    signals: { grantTraction: 0, githubMomentum: 0, momentum: 0.4, founderDepth: 0.3, stageFit: 0.6, grantPrograms: [], github: null },
    coordinates: { x: 40, y: 60 },
    clusterId: "c1",
    embedding: [1, 0, 0, 0],
    overlap: null,
    ventureStudio: null,
    displayName: overrides.name,
    legalName: overrides.name,
    ...overrides,
  };
}

const startups: Startup[] = [
  makeStartup({ id: "yc-1", name: "AnchorYC", role: "YC_REF", country: "United States", region: "US", coordinates: { x: 20, y: 80 } }),
  makeStartup({ id: "metu-1", name: "M-Based", role: "METU70_PORTFOLIO", country: "Turkey", region: "TR", vertical: "Energy & Climate Tech", coordinates: { x: 50, y: 50 } }),
  makeStartup({ id: "tr-1", name: "AnatoliaSec", role: "TR_CANDIDATE", country: "Turkey", region: "TR", coordinates: { x: 70, y: 30 } }),
];

const clusters: Dataset["clusters"] = [
  { id: "c1", label: "Zero Trust", vertical: "Cybersecurity", ycEuCount: 3, trCount: 0, densityGap: 0.9, clusterLabelTr: "Sıfır Güven", clusterLabelEn: "Zero Trust" },
  { id: "c2", label: "Zero Trust", vertical: "Cybersecurity", ycEuCount: 2, trCount: 0, densityGap: 0.8, clusterLabelTr: "Sıfır Güven", clusterLabelEn: "Zero Trust" },
  { id: "c3", label: "Grid AI", vertical: "Energy & Climate Tech", ycEuCount: 4, trCount: 0, densityGap: 0.7, clusterLabelTr: "Şebeke Yapay Zekâ", clusterLabelEn: "Grid AI" },
  { id: "c4", label: "Crowded", vertical: "Industrial AI", ycEuCount: 2, trCount: 2, densityGap: 0.0, clusterLabelTr: "Dolu Küme", clusterLabelEn: "Crowded" },
];

describe("MarketMap", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("supports zoom buttons, ctrl+wheel zoom, pointer drag pan, and 1:1 reset", () => {
    const onSelect = vi.fn();
    const { container } = render(
      <LocaleProvider>
        <MarketMap
          startups={startups}
          clusters={clusters}
          selectedId={null}
          anchorId="yc-1"
          similarity={new Map([["tr-1", 0.742]])}
          onSelect={onSelect}
        />
      </LocaleProvider>,
    );

    const svg = screen.getByRole("img", { name: "Teknoloji haritası" });
    const transformGroup = container.querySelector("svg > g") as SVGGElement;
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(1)");

    // Zoom in and out via buttons
    const zoomIn = screen.getByRole("button", { name: "+" });
    const zoomOut = screen.getByRole("button", { name: "-" });
    const reset = screen.getByRole("button", { name: "1:1" });

    fireEvent.click(zoomIn);
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(1.25)");

    // Clamp lower bound at 1
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(1)");

    // Clamp upper bound at 3
    for (let i = 0; i < 12; i += 1) fireEvent.click(zoomIn);
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(3)");

    // Ctrl+wheel zoom out changes scale; plain wheel without ctrl/meta is ignored
    fireEvent.wheel(svg, { deltaY: 100, ctrlKey: false });
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(3)");
    fireEvent.wheel(svg, { deltaY: 100, ctrlKey: true });
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(2.85)");

    // Pointer drag pans the map
    fireEvent.pointerDown(svg, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { clientX: 124, clientY: 116 });
    fireEvent.pointerUp(svg);
    expect(transformGroup).toHaveAttribute("transform", "translate(3 2) scale(2.85)");

    // 1:1 resets both zoom and pan
    fireEvent.click(reset);
    expect(transformGroup).toHaveAttribute("transform", "translate(0 0) scale(1)");
  });

  it("shows similarity tooltip on hover and invokes onSelect on click", () => {
    const onSelect = vi.fn();
    const { container } = render(
      <LocaleProvider>
        <MarketMap
          startups={startups}
          clusters={clusters}
          selectedId="tr-1"
          anchorId="yc-1"
          similarity={new Map([["tr-1", 0.742], ["yc-1", 1], ["metu-1", 0.31]])}
          onSelect={onSelect}
        />
      </LocaleProvider>,
    );

    // METU70_PORTFOLIO is rendered as a diamond polygon on top
    const polygon = container.querySelector("polygon");
    expect(polygon).toBeTruthy();
    const metuGroup = polygon?.parentElement as Element;
    fireEvent.mouseEnter(metuGroup);
    expect(screen.getByText("M-Based")).toBeInTheDocument();
    expect(screen.getByText(/31\.0%/)).toBeInTheDocument();

    fireEvent.click(metuGroup);
    expect(onSelect).toHaveBeenCalledWith("metu-1");

    fireEvent.mouseLeave(metuGroup);
    expect(screen.queryByText("M-Based")).not.toBeInTheDocument();
  });

  it("deduplicates white-space gap clusters, invokes onSelectCluster, and shows empty state when none exist", () => {
    const onSelectCluster = vi.fn();
    const { rerender } = render(
      <LocaleProvider>
        <MarketMap
          startups={startups}
          clusters={clusters}
          selectedId={null}
          anchorId={null}
          similarity={new Map()}
          onSelect={vi.fn()}
          onSelectCluster={onSelectCluster}
        />
      </LocaleProvider>,
    );

    // Duplicate label "Zero Trust" is deduplicated; "Crowded" (trCount=2) is excluded
    const gapButtons = screen.getAllByRole("button", { name: /Yerel karşılık yok/ });
    expect(gapButtons).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Sıfır Güven/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Şebeke Yapay Zekâ/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Şebeke Yapay Zekâ/ }));
    expect(onSelectCluster).toHaveBeenCalledWith("c3");

    // When no clusters satisfy the white-space gap rule
    rerender(
      <LocaleProvider>
        <MarketMap
          startups={startups}
          clusters={[clusters[3]!]}
          selectedId={null}
          anchorId={null}
          similarity={new Map()}
          onSelect={vi.fn()}
        />
      </LocaleProvider>,
    );
    expect(screen.getByText(/TR tarafı boş kalan küme yok/)).toBeInTheDocument();
  });
});
