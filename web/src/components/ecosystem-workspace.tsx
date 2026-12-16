"use client";

import { ExplainableScore } from "@/components/explain/Explainable";
import { MarketMap } from "@/components/market-map";
import type { Dataset, Startup } from "@/domain/schema";
import { explainClusterDensity } from "@/domain/scoreExplain";
import { useI18n } from "@/i18n/LocaleContext";

export function EcosystemWorkspace({
  dataset,
  startups,
  anchorId,
  similarity,
  selectedId,
  onSelect,
  onCandidates,
  onIdeas,
  onMetu,
  onClusterDeals,
  onClusterIdeas,
}: {
  dataset: Dataset;
  startups: Startup[];
  anchorId: string | null;
  similarity: Map<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCandidates: () => void;
  onIdeas: () => void;
  onMetu: () => void;
  onClusterDeals: (clusterId: string) => void;
  onClusterIdeas: (clusterId: string) => void;
}) {
  const { locale, t } = useI18n();
  const cards = [...dataset.clusters].sort((left, right) => (right.gapRatio ?? right.densityGap) - (left.gapRatio ?? left.densityGap));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <button type="button" className="border border-hairline bg-panel p-3 text-left font-sans text-[13px]" onClick={onMetu}>{t.scenarioMetu}</button>
        <button type="button" className="border border-watch bg-panel p-3 text-left font-sans text-[13px]" onClick={onCandidates}>{t.scenarioGap}</button>
        <button type="button" className="border border-hairline bg-panel p-3 text-left font-sans text-[13px]" onClick={onIdeas}>{t.scenarioStudio}</button>
      </div>
      <MarketMap startups={startups} clusters={dataset.clusters} selectedId={selectedId} anchorId={anchorId} similarity={similarity} onSelect={onSelect} onSelectCluster={onClusterIdeas} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {cards.slice(0, 8).map((cluster) => {
          const yc = cluster.ycCount ?? cluster.ycEuCount;
          const eu = cluster.euCount ?? 0;
          const total = Math.max(1, yc + eu + cluster.trCount);
          const ratio = cluster.gapRatio ?? cluster.densityGap;
          const label = locale === "tr" ? cluster.clusterLabelTr || cluster.label : cluster.clusterLabelEn || cluster.label;
          const densityLines = explainClusterDensity(cluster, locale);
          return (
            <article key={cluster.id} className="border border-hairline bg-panel p-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-sans text-[13px] font-medium">{label}</h3>
                <ExplainableScore metricKey="marketMapAxes.clusterDensity" breakdown={densityLines}>
                  <span className={`num border px-1 py-0.5 text-[10px] ${cluster.trCount === 0 && yc + eu >= 2 ? "border-fast text-fast" : ratio > 0.35 ? "border-watch text-watch" : "border-hairline text-muted"}`}>
                    {ratio >= 0 ? "+" : ""}{(ratio * 100).toFixed(0)}%
                  </span>
                </ExplainableScore>
              </div>
              <p className="num mt-2 text-[12px] text-muted">
                <ExplainableScore metricKey="marketMapAxes.clusterDensity" breakdown={densityLines}>
                  YC {yc} · {locale === "tr" ? "AB" : "EU"} {eu} · TR {cluster.trCount}
                </ExplainableScore>
              </p>
              <div className="mt-2 h-1 bg-elevated"><div className="h-1 bg-watch" style={{ width: `${Math.min(100, ((yc + eu) / total) * 100)}%` }} /></div>
              <div className="mt-3 flex gap-2">
                <button type="button" className="h-8 border border-hairline px-2 font-sans text-[12px]" onClick={() => onClusterDeals(cluster.id)}>{t.clusterOpenDeals}</button>
                <button type="button" className="h-8 border border-hairline px-2 font-sans text-[12px]" onClick={() => onClusterIdeas(cluster.id)}>{t.clusterOpenIdeas}</button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
