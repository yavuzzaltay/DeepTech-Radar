"use client";

import { useEffect, useRef, useState } from "react";
import type { Dataset, Startup } from "@/domain/schema";
import { ExplainableLabel, ExplainableScore } from "@/components/explain/Explainable";
import { useI18n } from "@/i18n/LocaleContext";
import { translateClusterLabel, translateCountry, translateRole, translateVertical } from "@/i18n/mappers";

const roleColor: Record<Startup["role"], string> = {
  YC_REF: "#38BDF8",
  METU70_PORTFOLIO: "#10B981",
  TR_CANDIDATE: "#F59E0B",
  EU_CANDIDATE: "#A1A1AA",
};

function plot(value: number): number {
  return 10 + value * 0.8;
}

export function MarketMap({
  startups,
  clusters,
  selectedId,
  anchorId,
  similarity,
  onSelect,
  onSelectCluster,
}: {
  startups: Startup[];
  clusters: Dataset["clusters"];
  selectedId: string | null;
  anchorId: string | null;
  similarity: Map<string, number>;
  onSelect: (id: string) => void;
  onSelectCluster?: (clusterId: string) => void;
}) {
  const { t, locale } = useI18n();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<Startup | null>(null);
  const gaps = [...new Map(clusters.filter((cluster) => cluster.trCount === 0 && cluster.ycEuCount >= 2).map((cluster) => [cluster.label, cluster])).values()];
  const ordered = [...startups.filter((startup) => startup.role !== "METU70_PORTFOLIO"), ...startups.filter((startup) => startup.role === "METU70_PORTFOLIO")];

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => Math.min(3, Math.max(1, current + (event.deltaY < 0 ? 0.15 : -0.15))));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <section className="flex flex-col border border-hairline bg-panel p-4">
      <div className="mb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-medium">{t.mapTitle}</h2>
            <p className="font-sans text-[12px] text-muted">{t.mapSubtitle}</p>
          </div>
          <div className="flex max-w-[420px] flex-wrap justify-end gap-x-3 gap-y-1 text-[11px] text-muted">
            {(Object.keys(roleColor) as Startup["role"][]).map((role) => (
              <span key={role} className="inline-flex items-center gap-1">
                <i className={`inline-block ${role === "METU70_PORTFOLIO" ? "h-1.5 w-1.5 rotate-45" : "h-2 w-2"}`} style={{ background: roleColor[role] }} />
                {translateRole(locale, role)}
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <i className="inline-block h-2.5 w-2.5 rounded-full border border-select" />
              {t.mapAnchorMark}
            </span>
          </div>
        </div>
        <p className="mt-2 font-sans text-[12px] leading-5 text-muted">{t.mapGuide} {t.mapAxes}</p>
        <p className="mt-1 flex flex-wrap gap-3 text-[12px] text-muted">
          <ExplainableLabel metricKey="marketMapAxes.umapX" />
          <ExplainableLabel metricKey="marketMapAxes.umapY" />
        </p>
        <p className="font-sans text-[12px] leading-5 text-muted">{t.mapMarks}</p>
      </div>
      <div className="relative mx-auto h-[380px] w-full max-w-[760px]">
        <div className="absolute right-2 top-2 z-10 flex gap-1">
          <button type="button" className="num h-6 w-6 border border-hairline bg-panel" onClick={() => setZoom((current) => Math.min(3, current + 0.25))}>+</button>
          <button type="button" className="num h-6 w-6 border border-hairline bg-panel" onClick={() => setZoom((current) => Math.max(1, current - 0.25))}>-</button>
          <button type="button" className="num h-6 border border-hairline bg-panel px-1" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>1:1</button>
        </div>
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          preserveAspectRatio="xMidYMid meet"
          className="h-[380px] w-full bg-canvas"
          role="img"
          aria-label={t.mapTitle}
          onPointerDown={(event) => { drag.current = { x: event.clientX, y: event.clientY }; }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            setPan((current) => ({ x: current.x + event.clientX - drag.current!.x, y: current.y + event.clientY - drag.current!.y }));
            drag.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerUp={() => { drag.current = null; }}
        >
          <g transform={`translate(${pan.x / 8} ${pan.y / 8}) scale(${zoom})`}>
          {[25, 50, 75].map((line) => (
            <g key={line}>
              <line x1={8} x2={92} y1={line} y2={line} stroke="#1F1F24" strokeDasharray="1.2 1.2" strokeWidth={0.25} />
              <line y1={8} y2={92} x1={line} x2={line} stroke="#1F1F24" strokeDasharray="1.2 1.2" strokeWidth={0.25} />
            </g>
          ))}
          {ordered.map((startup) => {
            const active = startup.id === selectedId || startup.id === anchorId;
            const cx = plot(startup.coordinates.x);
            const cy = plot(100 - startup.coordinates.y);
            const portfolio = startup.role === "METU70_PORTFOLIO";
            return (
              <g key={startup.id} onMouseEnter={() => setHover(startup)} onMouseLeave={() => setHover(null)} onClick={() => onSelect(startup.id)}>
                {startup.id === anchorId ? <circle cx={cx} cy={cy} r={3.6} fill="none" stroke="#38BDF8" strokeWidth={0.5} /> : null}
                {portfolio ? <circle cx={cx} cy={cy} r={3.2} fill="none" stroke="#10B981" strokeWidth={0.55} /> : null}
                {portfolio ? (
                  <polygon points={`${cx},${cy - 1.8} ${cx + 1.8},${cy} ${cx},${cy + 1.8} ${cx - 1.8},${cy}`} fill="#10B981" stroke="#09090B" strokeWidth={0.25} />
                ) : (
                  <circle cx={cx} cy={cy} r={active ? 1.9 : 1.35} fill={roleColor[startup.role]} stroke="#09090B" strokeWidth={0.3} />
                )}
              </g>
            );
          })}
          </g>
        </svg>
        {hover ? (
          <div className="pointer-events-none absolute left-3 top-3 border border-hairline bg-elevated px-2 py-1 text-[12px]">
            <div className="font-medium">{hover.displayName}</div>
            <div className="text-muted">{translateCountry(locale, hover.country)} · {translateVertical(locale, hover.vertical)}</div>
            <ExplainableScore metricKey="similarity" breakdown={[{ label: hover.displayName, detail: `${((similarity.get(hover.id) ?? 0) * 100).toFixed(1)}%` }]}>
              {t.mapSimilarity(`${((similarity.get(hover.id) ?? 0) * 100).toFixed(1)}%`)}
            </ExplainableScore>
          </div>
        ) : null}
      </div>
      <div className="mt-3 border-t border-hairline pt-3">
        <p className="font-sans text-[12px] leading-5 text-muted">{t.mapGapRule}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {gaps.length === 0 ? <span className="text-[12px] text-muted">{t.mapEmpty}</span> : null}
          {gaps.slice(0, 3).map((cluster) => {
            const label = locale === "tr" ? cluster.clusterLabelTr || translateClusterLabel(locale, cluster.label) : cluster.clusterLabelEn || translateClusterLabel(locale, cluster.label);
            return onSelectCluster ? (
              <button key={cluster.id} type="button" onClick={() => onSelectCluster(cluster.id)} className="border border-watch px-2 py-1 text-[11px] text-watch hover:bg-elevated">
                {t.whiteSpace(label)}
              </button>
            ) : (
              <span key={cluster.id} className="border border-watch px-2 py-1 text-[11px] text-watch">
                {t.whiteSpace(label)}
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}
