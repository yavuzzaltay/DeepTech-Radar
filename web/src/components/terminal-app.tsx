"use client";

import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { Bookmark, ExternalLink as ExternalIcon, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dossier, TriageControls } from "@/components/dossier-workspace";
import { ExplainableLabel, ExplainableScore, type ScoreEvidence } from "@/components/explain/Explainable";
import { EcosystemWorkspace } from "@/components/ecosystem-workspace";
import { ExternalLink } from "@/components/external-link";
import { bindView, bindWorkspace, getClientSession, getServerSession, patchSession, subscribeSession } from "@/data/analystSession";
import { StartupDatasetRepository } from "@/data/startupDatasetRepository";
import { buildSourcingBrief } from "@/domain/brief";
import { LocaleProvider, useI18n } from "@/i18n/LocaleContext";
import {
  dictionaryFor,
  toBriefCopy,
  translateCapitalMode,
  translateCountry,
  translateEvidenceLabel,
  translateFactor,
  translateGapReason,
  translateGtmMode,
  translatePortfolioStatus,
  translateQuadrant,
  translateRole,
  translateSalesFriction,
  translateVertical,
} from "@/i18n/mappers";
import { conceptPhrase, grantAligned, studioProse, type LiveRivalOverride } from "@/i18n/studioCopy";
import { glossaryEntry, type MetricKey } from "@/i18n/metricGlossary";
import type { Locale } from "@/i18n/types";
import {
  dealsToCsv,
  nearestNeighbors,
  parseWorkspace,
  serializeWorkspace,
  triageStatuses,
  type AppMode,
  type PassReason,
  type TriageRecord,
  type TriageStatus,
} from "@/domain/analystWorkspace";
import {
  DealScoringStrategy,
  NO_ANCHOR,
  computeThesisCentroid,
  generalSignalWeights,
  rankGeneralSignals,
  redistributeWeights,
  technicalGrantReadiness,
  type DealWeights,
  type RankedDeal,
  type Thresholds,
} from "@/domain/dealScoring";
import { evaluatePortfolioOverlap, normalizeDomain, portfolioExplanation, scrubCorporateNoteLive, scrubCorporateText, type CustomPortfolioEntry } from "@/domain/portfolioOverlap";
import {
  FounderFitScoringStrategy,
  defaultFounderConstraints,
  fitBuckets,
  founderSkills,
  type FounderConstraints,
  type FounderFit,
  type FounderSkill,
} from "@/domain/founderFit";
import type { Dataset, Startup, Vertical } from "@/domain/schema";
import { verticals } from "@/domain/schema";
import { cosineSimilarity } from "@/domain/math";
import {
  explainCompositeDeal,
  explainDealFactor,
  explainFounderFit,
  explainLocalizationFit,
  explainMomentum,
  explainMvpWeeks,
  explainWhiteSpaceGap,
  factorMaxPoints,
} from "@/domain/scoreExplain";
import { ThesisSearchStrategy } from "@/domain/thesisSearch";

type Mode = AppMode;
const icon = { size: 13, strokeWidth: 1.5 } as const;

export function TerminalApp({ initialDataset }: { initialDataset?: Dataset }) {
  return (
    <LocaleProvider>
      <TerminalShell initialDataset={initialDataset} />
    </LocaleProvider>
  );
}

function TerminalShell({ initialDataset }: { initialDataset?: Dataset }) {
  const { locale, setLocale, t } = useI18n();
  const session = useSyncExternalStore(subscribeSession, getClientSession, getServerSession);
  const { mode, vertical, region, anchorIds, q: query } = session.view;
  const clusterId = session.view.cluster || null;
  const {
    weights,
    thresholds,
    shortlist,
    compare,
    triageByStartupId,
    notesByStartupId,
    checkedQuestionsByStartupId,
    customPortfolio,
    portfolioCompanyIds,
  } = session.workspace;
  const setMode = bindView("mode");
  const setVertical = bindView("vertical");
  const setRegion = bindView("region");
  const setQuery = bindView("q");
  const setAnchorIds = (next: string[] | ((current: string[]) => string[])) => {
    const current = getClientSession().view.anchorIds;
    patchSession({ view: { anchorIds: typeof next === "function" ? next(current) : next } });
  };
  const setWeights = bindWorkspace("weights");
  const setThresholds = bindWorkspace("thresholds");
  const setShortlist = bindWorkspace("shortlist");
  const setCompare = bindWorkspace("compare");
  const setTriageByStartupId = bindWorkspace("triageByStartupId");
  const setNotesByStartupId = bindWorkspace("notesByStartupId");
  const setCheckedQuestionsByStartupId = bindWorkspace("checkedQuestionsByStartupId");
  const setCustomPortfolio = bindWorkspace("customPortfolio");
  const setPortfolioCompanyIds = bindWorkspace("portfolioCompanyIds");
  const setClusterId = (next: string | null) => patchSession({ view: { cluster: next ?? "" } });
  const [dataset, setDataset] = useState<Dataset | null>(initialDataset ?? null);
  const [error, setError] = useState<string | null>(null);
  const weightsBeforeNone = useRef<DealWeights | null>(null);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [constraints, setConstraints] = useState<FounderConstraints>(defaultFounderConstraints);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [shortlistOpen, setShortlistOpen] = useState(false);
  const [hidePassed, setHidePassed] = useState(false);
  const [risingOnly, setRisingOnly] = useState(false);
  const [triageFilter, setTriageFilter] = useState<"ALL" | TriageStatus>("ALL");
  const [extraAnchorId, setExtraAnchorId] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialDataset) return;
    let cancelled = false;
    fetch("/data/dataset.json")
      .then(async (response) => {
        if (!response.ok) throw new Error(`dataset HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((payload) => {
        if (!cancelled) setDataset(new StartupDatasetRepository(payload).load());
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "READ_FAILED");
      });
    return () => {
      cancelled = true;
    };
  }, [initialDataset]);

  const thesis = useMemo(() => ThesisSearchStrategy(dataset?.startups ?? []), [dataset]);
  const anchors = useMemo(
    () =>
      (dataset?.startups ?? []).filter(
        (startup) =>
          (startup.role === "YC_REF" || startup.role === "METU70_PORTFOLIO") &&
          (vertical === "ALL" || startup.vertical === vertical),
      ),
    [dataset, vertical],
  );
  const generalMode = anchorIds[0] === NO_ANCHOR;
  const anchorKey = anchorIds.filter((id) => id !== NO_ANCHOR).slice(0, 5).join(",");
  const resolvedAnchors = useMemo(() => {
    if (generalMode) return [];
    const chosen = anchorKey
      .split(",")
      .filter(Boolean)
      .map((id) => (dataset?.startups ?? []).find((startup) => startup.id === id))
      .filter((startup): startup is Startup => Boolean(startup));
    if (chosen.length === 0 && anchors[0]) return [anchors[0]];
    return chosen;
  }, [anchorKey, anchors, dataset, generalMode]);
  const anchor = resolvedAnchors[0] ?? null;
  const anchorLabel = useMemo(
    () => (generalMode ? t.noAnchor : resolvedAnchors.map((item) => item.displayName).join(" + ") || anchor?.displayName || t.noAnchor),
    [anchor, generalMode, resolvedAnchors, t.noAnchor],
  );
  const centroid = useMemo(() => (generalMode ? null : computeThesisCentroid(resolvedAnchors)), [generalMode, resolvedAnchors]);
  const portfolioCompanies = useMemo(
    () => (dataset?.startups ?? []).filter((startup) => startup.role === "METU70_PORTFOLIO" || portfolioCompanyIds.includes(startup.id)),
    [dataset, portfolioCompanyIds],
  );
  const withPortfolio = useCallback((startup: Startup): Startup => {
    const overlap = evaluatePortfolioOverlap(startup, portfolioCompanies, customPortfolio);
    if (!overlap) return startup;
    const explanation = portfolioExplanation(overlap.status, overlap.closestPortfolioName, overlap.closestPortfolioScore);
    return {
      ...startup,
      overlap: {
        sharedConcepts: startup.overlap?.sharedConcepts,
        status: overlap.status,
        closestPortfolioName: overlap.closestPortfolioName,
        closestPortfolioId: overlap.closestPortfolioId,
        closestPortfolioScore: overlap.closestPortfolioScore,
        sameVertical: overlap.sameVertical,
        explanationTr: explanation.explanationTr,
        explanationEn: explanation.explanationEn,
      },
    };
  }, [customPortfolio, portfolioCompanies]);
  const candidates = useMemo(
    () =>
      (dataset?.startups ?? []).filter(
        (startup) =>
          (startup.role === "TR_CANDIDATE" || startup.role === "EU_CANDIDATE") &&
          (vertical === "ALL" || startup.vertical === vertical) &&
          (region === "ALL" || startup.region === region) &&
          (!clusterId || startup.clusterId === clusterId) &&
          thesis.score(query, startup) > (query.trim() ? 0.02 : 0),
      ),
    [clusterId, dataset, query, region, thesis, vertical],
  );
  const ranked = useMemo(
    () =>
      candidates
        .map((startup) => withPortfolio(startup))
        .map((startup) => (generalMode ? rankGeneralSignals(startup, weights, thresholds) : DealScoringStrategy(startup, anchor, weights, thresholds, centroid)))
        .sort((left, right) => right.total - left.total),
    [anchor, candidates, centroid, generalMode, thresholds, weights, withPortfolio],
  );
  const visible = ranked.filter((row) => {
    const status = triageByStartupId[row.startup.id]?.status ?? "INBOX";
    if (hidePassed && status === "PASSED") return false;
    if (triageFilter !== "ALL" && status !== triageFilter) return false;
    if (risingOnly && !row.startup.isNewInSnapshot && (row.startup.signalDelta ?? 0) <= 0) return false;
    return true;
  });
  const gapRows = useMemo(() => {
    const references = (dataset?.startups ?? []).filter(
      (startup) =>
        startup.role === "YC_REF" &&
        startup.ventureStudio &&
        (vertical === "ALL" || startup.vertical === vertical) &&
        (!clusterId || startup.clusterId === clusterId) &&
        thesis.score(query, startup) > (query.trim() ? 0.02 : 0),
    );
    return references
      .map((startup) => {
        const fit = FounderFitScoringStrategy(startup, candidates, constraints);
        return fit ? { startup, fit } : null;
      })
      .filter((row): row is { startup: Startup; fit: FounderFit } => row !== null)
      .sort((left, right) => right.fit.total - left.fit.total);
  }, [candidates, clusterId, constraints, dataset, query, thesis, vertical]);
  const similarity = useMemo(() => {
    const map = new Map<string, number>();
    const reference = centroid ?? anchor?.embedding;
    if (!reference) return map;
    for (const startup of dataset?.startups ?? []) map.set(startup.id, cosineSimilarity(reference, startup.embedding));
    return map;
  }, [anchor, centroid, dataset]);
  const selectedBase = dataset?.startups.find((startup) => startup.id === selectedId) ?? null;
  const selected = selectedBase ? withPortfolio(selectedBase) : null;
  const mapStartups = useMemo(() => {
    const ids = new Set([...candidates.map((startup) => startup.id), ...anchors.map((startup) => startup.id)]);
    return (dataset?.startups ?? []).filter((startup) => ids.has(startup.id));
  }, [anchors, candidates, dataset]);

  const applyTriage = (id: string, status: TriageStatus, reason: PassReason | null) => {
    setTriageByStartupId((current) => ({ ...current, [id]: { status, passReason: status === "PASSED" ? reason : null } }));
    setShortlist((current) => {
      const keep = status === "SHORTLIST" || status === "FIRST_CALL" || status === "IC_MEMO";
      if (keep) return current.includes(id) ? current : [...current, id];
      return current.filter((item) => item !== id);
    });
  };
  const pinVisible = useCallback((id: string) => {
    const current = getClientSession().workspace;
    const removing = current.shortlist.includes(id);
    const prev = current.triageByStartupId[id]?.status ?? "INBOX";
    const shortlistNext = removing ? current.shortlist.filter((item) => item !== id) : [...current.shortlist, id];
    const triageNext = { ...current.triageByStartupId };
    if (removing && prev === "SHORTLIST") triageNext[id] = { status: "INBOX", passReason: null };
    if (!removing && prev === "INBOX") triageNext[id] = { status: "SHORTLIST", passReason: null };
    patchSession({ workspace: { shortlist: shortlistNext, triageByStartupId: triageNext } });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "Escape") {
        if (auditOpen) setAuditOpen(false);
        else if (shortlistOpen) setShortlistOpen(false);
        else if (portfolioOpen) setPortfolioOpen(false);
        else setSelectedId(null);
        return;
      }
      if (typing) return;
      if (event.key === "1") patchSession({ view: { mode: "ecosystem" } });
      if (event.key === "2") patchSession({ view: { mode: "deal" } });
      if (event.key === "3") patchSession({ view: { mode: "dossier" } });
      if (event.key === "4") patchSession({ view: { mode: "studio" } });
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      const ids = visible.map((row) => row.startup.id);
      const currentIndex = activeId ? ids.indexOf(activeId) : -1;
      const move = (delta: number) => {
        if (ids.length === 0) return;
        const nextIndex = currentIndex === -1 ? (delta > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, currentIndex + delta));
        const next = ids[nextIndex];
        if (next) setActiveId(next);
      };
      if (event.key === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        move(1);
      }
      if (event.key === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        move(-1);
      }
      if (event.key === "Enter") {
        const id = activeId && ids.includes(activeId) ? activeId : ids[0];
        if (id) setSelectedId(id);
      }
      if (event.key === "d") {
        const id = activeId && ids.includes(activeId) ? activeId : selectedId ?? ids[0];
        if (id) setSelectedId(id);
        patchSession({ view: { mode: "dossier" } });
      }
      if (event.key === "s") {
        const id = activeId && ids.includes(activeId) ? activeId : ids[0];
        if (id) pinVisible(id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, auditOpen, pinVisible, portfolioOpen, selectedId, shortlist, shortlistOpen, triageByStartupId, visible]);

  if (error) return <StatusScreen title={t.rejectedTitle}><pre className="num whitespace-pre-wrap text-risk">{error === "READ_FAILED" ? t.datasetReadFailed : error}</pre></StatusScreen>;
  if (!dataset) return <StatusScreen title={t.loadingTitle}>{t.loadingBody}</StatusScreen>;

  const refreshed = new Date(dataset.meta.generatedAt);
  const refreshedLabel = Number.isNaN(refreshed.getTime())
    ? dataset.meta.generatedAt.slice(0, 10)
    : refreshed.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-GB", { month: "short", day: "numeric" });
  const chooseAnchor = (next: string) => {
    if (next === NO_ANCHOR) {
      if (!generalMode) weightsBeforeNone.current = weights;
      setAnchorIds([NO_ANCHOR]);
      setWeights((current) => generalSignalWeights(current));
      return;
    }
    setAnchorIds([next]);
    if (generalMode && weightsBeforeNone.current) {
      setWeights(weightsBeforeNone.current);
      weightsBeforeNone.current = null;
    }
  };
  const addAnchor = (id: string) => {
    if (!id || id === NO_ANCHOR) return;
    setAnchorIds((current) => {
      const base = current[0] === NO_ANCHOR ? [] : current.length > 0 ? current : anchor ? [anchor.id] : [];
      if (base.includes(id) || base.length >= 5) return base;
      return [...base, id];
    });
    if (generalMode && weightsBeforeNone.current) {
      setWeights(weightsBeforeNone.current);
      weightsBeforeNone.current = null;
    }
  };
  const pinDeal = (id: string) => pinVisible(id);
  const cluster = dataset.clusters.find((item) => item.id === clusterId);
  const clusterText = cluster ? `${locale === "tr" ? cluster.clusterLabelTr || cluster.label : cluster.clusterLabelEn || cluster.label} ×` : "";
  const importWorkspace = async (file: File) => {
    try {
      const parsed = parseWorkspace(JSON.parse(await file.text()) as unknown);
      if (!parsed) return;
      setShortlist(parsed.shortlist);
      setCompare(parsed.compare);
      setWeights(parsed.weights);
      setThresholds(parsed.thresholds);
      setTriageByStartupId(parsed.triageByStartupId);
      setNotesByStartupId(parsed.notesByStartupId);
      setCheckedQuestionsByStartupId(parsed.checkedQuestionsByStartupId);
      setCustomPortfolio(parsed.customPortfolio);
      setPortfolioCompanyIds(parsed.portfolioCompanyIds);
    } catch {
      /* invalid workspace files stay off the terminal */
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas px-5 py-4 text-ink">
      <header className="sticky top-0 z-10 mb-4 flex h-[52px] items-center gap-4 border border-hairline bg-panel px-4">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold tracking-wide">{t.brand}</span>
          <span className="border border-hairline px-1.5 py-0.5 text-[10px] text-muted">{t.productBadge}</span>
        </div>
        <nav className="mx-auto flex border border-hairline" aria-label={t.modeNav}>
          <ModeButton active={mode === "ecosystem"} testId="mode-ecosystem" onClick={() => setMode("ecosystem")}>{t.modeEcosystem}</ModeButton>
          <ModeButton active={mode === "deal"} testId="mode-deal" onClick={() => setMode("deal")}>{t.modeDeal}</ModeButton>
          <ModeButton active={mode === "dossier"} testId="mode-dossier" onClick={() => setMode("dossier")}>{t.modeDossier}</ModeButton>
          <ModeButton active={mode === "studio"} testId="mode-gap" onClick={() => setMode("studio")}>{t.modeGap}</ModeButton>
        </nav>
        <div className="flex items-center gap-2">
          <LocaleSwitch locale={locale} label={t.language} onChange={setLocale} />
          <button type="button" data-testid="export-workspace" className="h-8 border border-hairline px-2 text-[12px] font-sans" onClick={() => downloadText("workspace.json", serializeWorkspace({ version: 1, shortlist, compare, weights, thresholds, triageByStartupId, notesByStartupId, checkedQuestionsByStartupId, customPortfolio, portfolioCompanyIds }), "application/json")}>{t.exportWorkspace}</button>
          <button type="button" data-testid="import-workspace" className="h-8 border border-hairline px-2 text-[12px] font-sans" onClick={() => importRef.current?.click()}>{t.importWorkspace}</button>
          <input ref={importRef} type="file" accept="application/json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importWorkspace(file); event.target.value = ""; }} />
          <button type="button" className="h-8 border border-hairline px-2 text-[12px] font-sans" onClick={() => setPortfolioOpen(true)}>{t.portfolioDrawer}</button>
          <button type="button" className="h-8 border border-hairline px-2 text-[12px] font-sans" onClick={() => setShortlistOpen(true)}>{t.shortlist(shortlist.length)}</button>
          <button type="button" className="h-8 border border-hairline px-2 text-[12px] font-sans" onClick={() => setAuditOpen(true)}>{t.audit}</button>
          <span className="num border border-select/40 px-2 py-1 text-[11px] text-select">{t.verified(dataset.meta.counts.total ?? dataset.startups.length, refreshedLabel)}</span>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-end gap-4 border border-hairline bg-panel p-4">
        {mode === "deal" ? (
          <label className="min-w-[260px] flex-1 text-[12px] text-muted">
            {t.anchor}
            <select className="field mt-1 w-full font-sans" aria-label={t.anchor} value={generalMode ? NO_ANCHOR : anchor?.id ?? ""} onChange={(event) => chooseAnchor(event.target.value)}>
              <option value={NO_ANCHOR}>{t.noAnchorOption}</option>
              {anchors.map((startup) => (
                <option key={startup.id} value={startup.id}>
                  {startup.role === "YC_REF" ? "YC" : "METU70"} · {startup.displayName} · {translateVertical(locale, startup.vertical)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {mode === "deal" && !generalMode ? (
          <div className="flex items-end gap-2">
            <label className="text-[12px] text-muted">
              {t.addToThesis}
              <select className="field mt-1" aria-label={t.addToThesis} value={extraAnchorId} onChange={(event) => setExtraAnchorId(event.target.value)}>
                <option value="">{t.none}</option>
                {anchors.filter((startup) => !resolvedAnchors.some((item) => item.id === startup.id)).map((startup) => (
                  <option key={startup.id} value={startup.id}>{startup.displayName}</option>
                ))}
              </select>
            </label>
            <button type="button" className="h-9 border border-hairline px-2 font-sans text-[12px]" onClick={() => addAnchor(extraAnchorId)}>{t.addToThesis}</button>
          </div>
        ) : null}
        {mode === "deal" && resolvedAnchors.length > 1 ? (
          <div className="flex flex-wrap gap-1">
            {resolvedAnchors.map((startup) => (
              <button key={startup.id} type="button" className="h-9 border border-select px-2 font-sans text-[12px] text-select" onClick={() => setAnchorIds(resolvedAnchors.filter((item) => item.id !== startup.id).map((item) => item.id))}>{startup.displayName} ×</button>
            ))}
          </div>
        ) : null}
        <label className="w-[220px] text-[12px] text-muted">
          {t.vertical}
          <select className="field mt-1 w-full" aria-label={t.vertical} value={vertical} onChange={(event) => setVertical(event.target.value as "ALL" | Vertical)}>
            <option value="ALL">{t.all}</option>
            {verticals.map((item) => <option key={item} value={item}>{translateVertical(locale, item)}</option>)}
          </select>
        </label>
        <div className="text-[12px] text-muted">
          {t.region}
          <div className="mt-1 flex border border-hairline">
            {(["ALL", "TR", "EU"] as const).map((item) => (
              <button key={item} type="button" className={`num h-9 px-3 ${region === item ? "bg-elevated text-select" : "text-muted"}`} onClick={() => setRegion(item)}>{t.regions[item]}</button>
            ))}
          </div>
        </div>
        {clusterId ? <button type="button" data-testid="cluster-filter" className="h-9 border border-select px-2 font-sans text-[12px] text-select" onClick={() => setClusterId(null)}>{clusterText}</button> : null}
        <button type="button" className="h-9 border border-hairline px-2 font-sans text-[12px]" aria-expanded={legendOpen} onClick={() => setLegendOpen((open) => !open)}>{t.explainToggle}</button>
        <label className="min-w-[220px] flex-1 text-[12px] text-muted">
          {t.search}
          <input ref={searchRef} className="field mt-1 w-full font-sans" style={{ paddingRight: 10 }} aria-label={t.search} data-testid="thesis-search" value={query} placeholder={t.searchPlaceholder} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {mode === "deal" && generalMode ? (
        <p className="mb-3 border border-hairline bg-panel px-4 py-2 font-sans text-[13px] leading-5">{t.generalScan}</p>
      ) : mode === "deal" && anchor ? (
        <p className="mb-3 border border-hairline bg-panel px-4 py-2 font-sans text-[13px]">
          <span className="font-medium">{anchorLabel}</span>
          {resolvedAnchors.length <= 1 ? (
            <span className="text-muted"> · {translateVertical(locale, anchor.vertical)} · {translateCountry(locale, anchor.country)}{anchor.batch ? ` · ${anchor.batch}` : ""} · {anchor.oneLiner}</span>
          ) : (
            <span className="text-muted"> · {Array.from(new Set(resolvedAnchors.map((item) => translateVertical(locale, item.vertical)))).join(" + ")}</span>
          )}
        </p>
      ) : null}
      <p className="mb-4 font-sans text-[13px] leading-5 text-muted">
        {mode === "ecosystem"
          ? t.narrativeEcosystem(mapStartups.length, dataset.clusters.filter((cluster) => (cluster.gapRatio ?? cluster.densityGap) > 0.2 && cluster.trCount === 0).length)
          : mode === "deal"
            ? t.narrativeDeal(ranked.length, anchor ? anchorLabel : t.noAnchor)
            : mode === "dossier"
              ? t.narrativeDossier(selected?.displayName ?? t.none)
              : t.narrativeStudio(gapRows.length)}
      </p>
      {legendOpen ? <MetricStrip locale={locale} mode={mode} /> : null}

      {mode === "ecosystem" ? (
        <EcosystemWorkspace
          dataset={dataset}
          startups={mapStartups}
          anchorId={anchor?.id ?? null}
          similarity={similarity}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onCandidates={() => setMode("deal")}
          onIdeas={() => {
            setClusterId(null);
            setConstraints({ ...defaultFounderConstraints, capitalMode: "bootstrap", softwareOnly: true, maxMvpWeeks: 8 });
            setMode("studio");
          }}
          onClusterDeals={(id) => {
            setClusterId(id);
            setMode("deal");
          }}
          onClusterIdeas={(id) => {
            setClusterId(id);
            setMode("studio");
          }}
          onMetu={() => {
            const portfolio = dataset.startups.find((startup) => startup.role === "METU70_PORTFOLIO");
            if (portfolio) setAnchorIds([portfolio.id]);
            setMode("deal");
          }}
        />
      ) : mode === "deal" ? (
        <DealWorkspace
          dataset={dataset}
          ranked={visible}
          mapStartups={mapStartups}
          anchor={anchor}
          anchorLabel={anchorLabel}
          similarity={similarity}
          selectedId={selectedId}
          onSelect={setSelectedId}
          weights={weights}
          weightsOpen={weightsOpen}
          onToggleWeights={() => setWeightsOpen((open) => !open)}
          onWeight={(key, value) => {
            if (generalMode && key === "semantic") return;
            setWeights((current) => redistributeWeights(current, key, value));
          }}
          generalMode={generalMode}
          thresholds={thresholds}
          onThreshold={(key, value) => setThresholds((current) => ({ ...current, [key]: value }))}
          shortlist={shortlist}
          onPin={pinDeal}
          query={query}
          onOpenDossier={(id) => {
            setSelectedId(id);
            setMode("dossier");
          }}
          triageByStartupId={triageByStartupId}
          onTriage={applyTriage}
          hidePassed={hidePassed}
          onHidePassed={setHidePassed}
          risingOnly={risingOnly}
          onRisingOnly={setRisingOnly}
          triageFilter={triageFilter}
          onTriageFilter={setTriageFilter}
          activeId={activeId}
        />
      ) : mode === "dossier" ? (
        <Dossier
          startup={selected}
          anchor={anchor}
          anchorLabel={anchorLabel}
          ranked={ranked.find((row) => row.startup.id === selected?.id) ?? null}
          gapFit={gapRows.find((row) => row.startup.id === selected?.id)?.fit ?? null}
          constraints={constraints}
          neighbors={selected ? nearestNeighbors(selected, dataset.startups) : []}
          notes={selected ? notesByStartupId[selected.id] ?? "" : ""}
          checked={selected ? checkedQuestionsByStartupId[selected.id] ?? [] : []}
          triage={selected ? triageByStartupId[selected.id] ?? { status: "INBOX", passReason: null } : { status: "INBOX", passReason: null }}
          locale={locale}
          onBack={() => setMode("deal")}
          onNotes={(value) => {
            if (!selected) return;
            setNotesByStartupId((current) => ({ ...current, [selected.id]: scrubCorporateNoteLive(value) }));
          }}
          onToggleQuestion={(question) => {
            if (!selected) return;
            setCheckedQuestionsByStartupId((current) => {
              const list = current[selected.id] ?? [];
              const next = list.includes(question) ? list.filter((item) => item !== question) : [...list, question];
              return { ...current, [selected.id]: next };
            });
          }}
          onTriage={(status, reason) => {
            if (selected) applyTriage(selected.id, status, reason);
          }}
        />
      ) : (
        <GapWorkspace
          rows={gapRows}
          constraints={constraints}
          onConstraints={setConstraints}
          compare={compare}
          onPin={(id) => setCompare((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-3))}
          onSelect={setSelectedId}
          hasLocals={candidates.length > 0}
          totalYc={(dataset.startups.filter((startup) => startup.role === "YC_REF")).length}
          query={query}
        />
      )}

      {selected ? (
        <Inspector
          startup={selected}
          anchor={anchor}
          anchorLabel={anchorLabel}
          ranked={ranked}
          gapRows={gapRows}
          constraints={constraints}
          onClose={() => setSelectedId(null)}
          onPin={() => pinDeal(selected.id)}
          triage={triageByStartupId[selected.id] ?? { status: "INBOX", passReason: null }}
          onTriage={(status, reason) => applyTriage(selected.id, status, reason)}
        />
      ) : null}
      {portfolioOpen ? (
        <PortfolioDrawer
          dataset={dataset}
          customPortfolio={customPortfolio}
          portfolioCompanyIds={portfolioCompanyIds}
          onToggleCompany={(id) => setPortfolioCompanyIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}
          onAdd={(entry) => setCustomPortfolio((current) => [...current, entry].slice(0, 40))}
          onRemove={(id) => setCustomPortfolio((current) => current.filter((item) => item.id !== id))}
          onClose={() => setPortfolioOpen(false)}
        />
      ) : null}
      {auditOpen ? <AuditModal dataset={dataset} onClose={() => setAuditOpen(false)} /> : null}
      {shortlistOpen ? (
        <ShortlistDrawer
          rows={(dataset.startups.filter((startup) => shortlist.includes(startup.id))).map((startup) => {
            const next = withPortfolio(startup);
            return generalMode ? rankGeneralSignals(next, weights, thresholds) : DealScoringStrategy(next, anchor, weights, thresholds, centroid);
          })}
          triageByStartupId={triageByStartupId}
          anchor={anchor}
          onClose={() => setShortlistOpen(false)}
        />
      ) : null}
    </div>
  );
}

function DealWorkspace(props: {
  dataset: Dataset;
  ranked: RankedDeal[];
  mapStartups: Startup[];
  anchor: Startup | null;
  anchorLabel: string;
  similarity: Map<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  weights: DealWeights;
  weightsOpen: boolean;
  onToggleWeights: () => void;
  onWeight: (key: keyof DealWeights, value: number) => void;
  thresholds: Thresholds;
  onThreshold: (key: keyof Thresholds, value: number) => void;
  shortlist: string[];
  onPin: (id: string) => void;
  query: string;
  onOpenDossier: (id: string) => void;
  generalMode: boolean;
  triageByStartupId: Record<string, TriageRecord>;
  onTriage: (id: string, status: TriageStatus, reason: PassReason | null) => void;
  hidePassed: boolean;
  onHidePassed: (value: boolean) => void;
  risingOnly: boolean;
  onRisingOnly: (value: boolean) => void;
  triageFilter: "ALL" | TriageStatus;
  onTriageFilter: (value: "ALL" | TriageStatus) => void;
  activeId: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="border border-hairline bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="num text-[12px] text-muted">{t.weightSummary(props.weights)}</p>
          <button type="button" className="h-8 border border-hairline px-2 font-sans text-[12px]" onClick={props.onToggleWeights}>{t.weightsToggle}</button>
        </div>
        {props.weightsOpen ? (
          <div className="mt-4 grid gap-3 md:grid-cols-5">
            <Weight metricKey="similarity" label={t.weightSemantic} value={props.weights.semantic} disabled={props.generalMode} onChange={(value) => props.onWeight("semantic", value)} />
            <Weight metricKey="grantSignal" label={t.weightGrant} value={props.weights.grant} onChange={(value) => props.onWeight("grant", value)} />
            <Weight metricKey="technicalSignal" label={t.weightTechnical} value={props.weights.momentum} onChange={(value) => props.onWeight("momentum", value)} />
            <Weight metricKey="teamDepth" label={t.weightTeam} value={props.weights.founder} onChange={(value) => props.onWeight("founder", value)} />
            <Weight metricKey="stageFit" label={t.weightStage} value={props.weights.stage} onChange={(value) => props.onWeight("stage", value)} />
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 xl:col-span-6">
          <Matrix rows={props.ranked} thresholds={props.thresholds} generalMode={props.generalMode} onThreshold={props.onThreshold} onSelect={props.onSelect} />
        </div>
        <div className="col-span-12 xl:col-span-6">
          <SynergyPanel rows={props.ranked} onSelect={props.onSelect} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border border-hairline bg-panel px-3 py-2">
        <label className="text-[12px] text-muted">
          {t.triage}
          <select className="field ml-2" aria-label={t.triage} value={props.triageFilter} onChange={(event) => props.onTriageFilter(event.target.value as "ALL" | TriageStatus)}>
            <option value="ALL">{t.triageAll}</option>
            {triageStatuses.map((status) => <option key={status} value={status}>{t.triageStatus[status]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 font-sans text-[12px]">
          <input data-testid="hide-passed" type="checkbox" checked={props.hidePassed} onChange={(event) => props.onHidePassed(event.target.checked)} />
          {t.hidePassed}
        </label>
        <label className="flex items-center gap-2 font-sans text-[12px]">
          <input data-testid="new-rising" type="checkbox" checked={props.risingOnly} onChange={(event) => props.onRisingOnly(event.target.checked)} />
          {t.newRising}
        </label>
        <button type="button" data-testid="export-csv" className="ml-auto h-8 border border-hairline px-2 font-sans text-[12px]" onClick={() => downloadText("deals.csv", `\uFEFF${dealsToCsv(props.ranked, props.triageByStartupId)}`, "text/csv")}>{t.exportCsv}</button>
      </div>
      {props.ranked.length === 0 ? <EmptyState>{props.query.trim() ? t.emptyQuery : t.emptyCandidates}</EmptyState> : <DealTable rows={props.ranked} generalMode={props.generalMode} anchorLabel={props.anchorLabel} onSelect={props.onSelect} onOpenDossier={props.onOpenDossier} shortlist={props.shortlist} onPin={props.onPin} triageByStartupId={props.triageByStartupId} onTriage={props.onTriage} activeId={props.activeId} />}
    </div>
  );
}

function SynergyPanel({ rows, onSelect }: { rows: RankedDeal[]; onSelect: (id: string) => void }) {
  const { locale, t } = useI18n();
  const related = rows.filter((row) => row.startup.overlap).slice(0, 6);
  return (
    <section className="flex min-h-[360px] flex-col border border-hairline bg-panel p-4">
      <h2 className="font-sans text-[15px] font-medium">{t.portfolio}</h2>
      <ul className="mt-3 space-y-3">
        {related.map((row) => {
          const overlap = row.startup.overlap;
          if (!overlap) return null;
          const note = locale === "tr" ? overlap.explanationTr : overlap.explanationEn;
          return (
            <li key={row.startup.id} className="border border-hairline p-2">
              <button type="button" className="font-sans text-[13px] font-medium" onClick={() => onSelect(row.startup.id)}>{row.startup.displayName}</button>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
                <Badge status={overlap.status} />
                <span className="font-sans text-muted">{overlap.closestPortfolioName ?? t.noNeighbor}</span>
                <ExplainableScore metricKey="similarity" breakdown={[{ label: overlap.closestPortfolioName ?? "", detail: `${((overlap.closestPortfolioScore ?? 0) * 100).toFixed(1)}%` }]}>
                  {((overlap.closestPortfolioScore ?? 0) * 100).toFixed(0)}%
                </ExplainableScore>
              </div>
              {note ? <p className="mt-1 font-sans text-[12px] text-muted">{note}</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DealTable({ rows, generalMode, anchorLabel, onSelect, onOpenDossier, shortlist, onPin, triageByStartupId, onTriage, activeId }: { rows: RankedDeal[]; generalMode: boolean; anchorLabel: string; onSelect: (id: string) => void; onOpenDossier: (id: string) => void; shortlist: string[]; onPin: (id: string) => void; triageByStartupId: Record<string, TriageRecord>; onTriage: (id: string, status: TriageStatus, reason: PassReason | null) => void; activeId: string | null }) {
  const { locale, t } = useI18n();
  const [sorting, setSorting] = useState<SortingState>([{ id: "total", desc: true }]);
  const columns = useMemo(() => {
    const helper = createColumnHelper<RankedDeal>();
    return [
      helper.accessor("startup.displayName", {
        header: t.company,
        cell: (info) => (
          <span className="flex items-center gap-2">
            <span>
              <button type="button" className="text-left font-sans font-medium" onClick={() => onSelect(info.row.original.startup.id)}>{info.getValue()}</button>
              {info.row.original.startup.isNewInSnapshot ? <span className="num ml-2 border border-select px-1 text-[10px] text-select">{t.deltaNew}</span> : null}
              {(info.row.original.startup.signalDelta ?? 0) > 0 ? <span className="num ml-1 border border-fast px-1 text-[10px] text-fast">{t.deltaUp}</span> : null}
              <span className="block max-w-[360px] truncate font-sans text-xs text-[#A1A1AA]">{info.row.original.startup.oneLiner}</span>
              <span className="mt-1 flex flex-wrap gap-1">
                {(info.row.original.startup.concepts ?? []).slice(0, 3).map((concept) => (
                  <span key={concept} className="border border-hairline px-1 font-sans text-[10px] text-muted">{conceptPhrase(concept, locale)}</span>
                ))}
                {info.row.original.startup.hasTechnicalDocs ? <span className="num border border-hairline px-1 text-[10px]">{t.signalDocs}</span> : null}
                {info.row.original.startup.signals.github ? <span className="num border border-hairline px-1 text-[10px]">{t.signalGithub}</span> : null}
                {info.row.original.startup.signals.grantPrograms.length > 0 ? <span className="num border border-hairline px-1 text-[10px]">{t.signalGrant}</span> : null}
              </span>
            </span>
            <ExternalLink href={info.row.original.startup.website}><ExternalIcon {...icon} /></ExternalLink>
          </span>
        ),
      }),
      helper.accessor("startup.country", { header: t.country, cell: (info) => <span className="font-sans">{translateCountry(locale, info.getValue())}</span> }),
      helper.accessor("startup.vertical", { header: t.vertical, cell: (info) => <span className="font-sans">{translateVertical(locale, info.getValue())}</span> }),
      helper.accessor("similarity", { header: t.similarity, cell: (info) => (generalMode ? <ExplainableScore metricKey="similarity"><span className="text-muted">{t.similarityNone}</span></ExplainableScore> : <ExplainableScore metricKey="similarity" breakdown={explainDealFactor(info.row.original, "semantic", locale, anchorLabel)} evidence={evidenceFor(info.row.original.startup, locale)}><Meter value={info.getValue() * 100} /></ExplainableScore>) }),
      helper.accessor((row) => row.momentum, { id: "axis", header: t.momentum, cell: (info) => <ExplainableScore metricKey="momentum" breakdown={explainMomentum(info.row.original.startup, locale)} evidence={evidenceFor(info.row.original.startup, locale)}><Meter value={info.getValue() * 100} /></ExplainableScore> }),
      helper.accessor("total", { id: "total", header: t.composite, cell: (info) => <ExplainableScore metricKey="compositeScore" breakdown={explainCompositeDeal(info.row.original, locale, anchorLabel)} evidence={evidenceFor(info.row.original.startup, locale)}><Meter value={info.getValue()} /></ExplainableScore> }),
      helper.accessor((row) => row.startup.overlap?.status ?? "NEW_THESIS_EXPANSION", { id: "overlap", header: t.portfolio, cell: (info) => <Badge status={info.getValue()} /> }),
      helper.display({
        id: "triage",
        header: t.triage,
        cell: (info) => {
          const record = triageByStartupId[info.row.original.startup.id] ?? { status: "INBOX" as const, passReason: null };
          return (
            <select className="field" aria-label={t.triage} value={record.status} onClick={(event) => event.stopPropagation()} onChange={(event) => onTriage(info.row.original.startup.id, event.target.value as TriageStatus, record.passReason)}>
              {triageStatuses.map((status) => <option key={status} value={status}>{t.triageStatus[status]}</option>)}
            </select>
          );
        },
      }),
      helper.display({
        id: "actions",
        header: "",
        cell: (info) => (
          <span className="flex items-center justify-end gap-2">
            <button type="button" aria-label={t.pin(info.row.original.startup.displayName)} onClick={() => onPin(info.row.original.startup.id)}>
              <Bookmark {...icon} className={shortlist.includes(info.row.original.startup.id) ? "text-select" : "text-muted"} />
            </button>
            <button type="button" className="font-sans text-[12px] text-muted" onClick={() => onOpenDossier(info.row.original.startup.id)}>{t.openDossier}</button>
          </span>
        ),
      }),
    ];
  }, [anchorLabel, generalMode, locale, onOpenDossier, onPin, onSelect, onTriage, shortlist, t, triageByStartupId]);
  // TanStack Table returns unstable functions; the React Compiler skips this hook on purpose.
  // eslint-disable-next-line react-hooks/incompatible-library -- table instance is local to this component
  const table = useReactTable({ data: rows, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });
  return (
    <div className="overflow-x-auto border border-hairline bg-panel">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead className="sticky top-0 bg-elevated text-[11px] text-muted">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th key={header.id} className="h-11 border-b border-hairline px-3 font-medium">
                  <span className="inline-flex items-center gap-1">
                    <button type="button" onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}</button>
                    <ExplainableLabel metricKey={columnMetric(header.column.id)} />
                  </span>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} data-active={activeId === row.original.startup.id ? "true" : "false"} className={`h-11 border-b border-hairline hover:bg-elevated ${activeId === row.original.startup.id ? "bg-elevated" : ""}`} onClick={() => onSelect(row.original.startup.id)}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-3">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Matrix({ rows, thresholds, generalMode, onThreshold, onSelect }: { rows: RankedDeal[]; thresholds: Thresholds; generalMode: boolean; onThreshold: (key: keyof Thresholds, value: number) => void; onSelect: (id: string) => void }) {
  const { locale, t } = useI18n();
  const [hover, setHover] = useState<RankedDeal | null>(null);
  const x = 18 + thresholds.similarity * 0.76;
  const y = 14 + (100 - thresholds.momentum) * 0.7;
  return (
    <section className="flex min-h-[360px] flex-col border border-hairline bg-panel p-4">
      <h2 className="font-sans text-[15px] font-medium">{t.matrixTitle}</h2>
      <p className="mb-2 font-sans text-[12px] text-muted">{generalMode ? t.matrixReadiness : t.matrixSubtitle}</p>
      <div className="num mb-1 text-center text-[10px] text-muted"><ExplainableLabel metricKey="momentum">{t.matrixAxis}</ExplainableLabel></div>
      <div className="relative min-h-[300px] flex-1">
        <svg viewBox="0 0 120 100" className="h-full min-h-[300px] w-full bg-canvas">
          {[0, 1, 2, 3, 4].map((step) => (
            <g key={step}>
              <line x1={18} x2={94} y1={14 + step * 17.5} y2={14 + step * 17.5} stroke="#1F1F24" strokeWidth={0.25} />
              <line y1={14} y2={84} x1={18 + step * 19} x2={18 + step * 19} stroke="#1F1F24" strokeWidth={0.25} />
            </g>
          ))}
          <line x1={x} x2={x} y1={14} y2={84} stroke="#3F3F46" />
          <line y1={y} y2={y} x1={18} x2={94} stroke="#3F3F46" />
          <text x={56} y={22} fill="#10B981" fontSize={2.7}>{translateQuadrant(locale, "FAST-TRACK")}</text>
          <text x={21} y={22} fill="#38BDF8" fontSize={2.7}>{translateQuadrant(locale, "OUTLIER")}</text>
          <text x={56} y={80} fill="#F59E0B" fontSize={2.7}>{translateQuadrant(locale, "WATCHLIST")}</text>
          <text x={21} y={80} fill="#71717A" fontSize={2.7}>{translateQuadrant(locale, "PASS")}</text>
          {rows.map((row) => (
            <circle
              key={row.startup.id}
              cx={18 + (generalMode ? technicalGrantReadiness(row.startup) : row.similarity) * 76}
              cy={14 + (100 - row.momentum * 100) * 0.7}
              r={1.7}
              fill={quadrantColor(row.quadrant)}
              onMouseEnter={() => setHover(row)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect(row.startup.id)}
            />
          ))}
        </svg>
        {hover ? (
          <div className="pointer-events-none absolute right-2 top-2 border border-hairline bg-elevated px-2 py-1 text-[12px]">
            <div className="font-medium">{hover.startup.displayName}</div>
            <div className="num text-muted">{((generalMode ? technicalGrantReadiness(hover.startup) : hover.similarity) * 100).toFixed(1)}% · {(hover.momentum * 100).toFixed(0)}</div>
          </div>
        ) : null}
      </div>
      <div className="num mt-1 flex justify-between text-[10px] text-muted">
        <ExplainableLabel metricKey={generalMode ? "technicalSignal" : "similarity"}>{generalMode ? t.matrixReadinessLow : t.matrixLow}</ExplainableLabel>
        <ExplainableLabel metricKey={generalMode ? "technicalSignal" : "similarity"}>{generalMode ? t.matrixReadinessHigh : t.matrixHigh}</ExplainableLabel>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
        <ExplainableLabel metricKey="priorityQuadrants.FAST_TRACK" />
        <ExplainableLabel metricKey="priorityQuadrants.WATCHLIST" />
        <ExplainableLabel metricKey="priorityQuadrants.OUTLIER" />
        <ExplainableLabel metricKey="priorityQuadrants.PASS" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-[12px] text-muted">
        <label><ExplainableLabel metricKey={generalMode ? "technicalSignal" : "similarity"}>{generalMode ? t.thresholdReadiness : t.thresholdSimilarity}</ExplainableLabel>
          <input className="field num mt-1 w-full" style={{ paddingRight: 10 }} aria-label={generalMode ? t.thresholdReadiness : t.thresholdSimilarity} type="number" min={0} max={100} value={thresholds.similarity} onChange={(event) => onThreshold("similarity", Number(event.target.value))} />
        </label>
        <label><ExplainableLabel metricKey="momentum">{t.thresholdMomentum}</ExplainableLabel>
          <input className="field num mt-1 w-full" style={{ paddingRight: 10 }} aria-label={t.thresholdMomentum} type="number" min={0} max={100} value={thresholds.momentum} onChange={(event) => onThreshold("momentum", Number(event.target.value))} />
        </label>
      </div>
    </section>
  );
}

function GapWorkspace(props: {
  rows: Array<{ startup: Startup; fit: FounderFit }>;
  constraints: FounderConstraints;
  onConstraints: (next: FounderConstraints) => void;
  compare: string[];
  onPin: (id: string) => void;
  onSelect: (id: string) => void;
  hasLocals: boolean;
  totalYc: number;
  query: string;
}) {
  const { locale, t } = useI18n();
  const pinned = props.rows.filter((row) => props.compare.includes(row.startup.id));
  return (
    <div className="grid grid-cols-12 gap-4">
      <aside className="col-span-12 space-y-3 border border-hairline bg-panel p-4 font-sans xl:col-span-3 xl:w-[280px]">
        <h2 className="text-[14px] font-medium"><ExplainableLabel metricKey="founderFit">{t.constraintsTitle}</ExplainableLabel></h2>
        <div>
          <ExplainableLabel metricKey="founderFit">{t.skillsTitle}</ExplainableLabel>
          <div className="mt-1 flex flex-wrap gap-1">
            {founderSkills.map((skill) => {
              const selected = (props.constraints.skills ?? []).includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  aria-pressed={selected}
                  className={`border px-1.5 py-1 text-[11px] ${selected ? "border-select text-select" : "border-hairline text-muted"}`}
                  onClick={() => props.onConstraints({ ...props.constraints, skills: toggleSkill(props.constraints.skills ?? [], skill) })}
                >
                  {t.skills[skill]}
                </button>
              );
            })}
          </div>
        </div>
        <label className="block text-[12px] text-muted"><ExplainableLabel metricKey="grantSignal">{t.capital}</ExplainableLabel>
          <select className="field mt-1 w-full" aria-label={t.capital} value={props.constraints.capitalMode} onChange={(event) => props.onConstraints({ ...props.constraints, capitalMode: event.target.value as FounderConstraints["capitalMode"] })}>
            <option value="bootstrap">{translateCapitalMode(locale, "bootstrap")}</option>
            <option value="grant">{translateCapitalMode(locale, "grant")}</option>
            <option value="preseed">{translateCapitalMode(locale, "preseed")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-ink">
          <input type="checkbox" checked={props.constraints.softwareOnly} onChange={(event) => props.onConstraints({ ...props.constraints, softwareOnly: event.target.checked })} />
          {t.softwareOnly}
        </label>
        <Weight metricKey="mvpWeeks" label={t.maxMvp} value={props.constraints.maxMvpWeeks} min={4} max={24} onChange={(value) => props.onConstraints({ ...props.constraints, maxMvpWeeks: value })} />
        <label className="block text-[12px] text-muted"><ExplainableLabel metricKey="salesFriction">{t.friction}</ExplainableLabel>
          <select className="field mt-1 w-full" aria-label={t.friction} value={props.constraints.maxSalesFriction} onChange={(event) => props.onConstraints({ ...props.constraints, maxSalesFriction: event.target.value as FounderConstraints["maxSalesFriction"] })}>
            <option value="Low-Touch SME">{translateSalesFriction(locale, "Low-Touch SME")}</option>
            <option value="Mid-Market B2B">{translateSalesFriction(locale, "Mid-Market B2B")}</option>
            <option value="Enterprise / B2G">{translateSalesFriction(locale, "Enterprise / B2G")}</option>
          </select>
        </label>
        <label className="block text-[12px] text-muted"><ExplainableLabel metricKey="stageFit">{t.gtm}</ExplainableLabel>
          <select className="field mt-1 w-full" aria-label={t.gtm} value={props.constraints.gtm} onChange={(event) => props.onConstraints({ ...props.constraints, gtm: event.target.value as FounderConstraints["gtm"] })}>
            <option value="tr-first">{translateGtmMode(locale, "tr-first")}</option>
            <option value="tr-to-global">{translateGtmMode(locale, "tr-to-global")}</option>
          </select>
        </label>
        <p className="text-[12px] text-muted">{t.gapMatch(props.rows.length, props.totalYc)}</p>
      </aside>
      <div className="col-span-12 space-y-4 xl:col-span-9">
        {pinned.length > 0 ? <CompareTable rows={pinned} constraints={props.constraints} onUnpin={props.onPin} /> : null}
        {!props.hasLocals ? <EmptyState>{t.emptyLocals}</EmptyState> : props.rows.length === 0 ? <EmptyState>{props.query.trim() ? t.emptyQuery : t.emptyGap}</EmptyState> : props.rows.map((row) => (
          <IdeaCard key={row.startup.id} row={row} constraints={props.constraints} compared={props.compare.includes(row.startup.id)} onSelect={() => props.onSelect(row.startup.id)} onPin={() => props.onPin(row.startup.id)} />
        ))}
      </div>
    </div>
  );
}

function IdeaCard({ row, constraints, compared, onSelect, onPin }: { row: { startup: Startup; fit: FounderFit }; constraints: FounderConstraints; compared: boolean; onSelect: () => void; onPin: () => void }) {
  const { locale, t } = useI18n();
  const studio = row.startup.ventureStudio;
  const liveOverride: LiveRivalOverride = {
    rivalName: row.fit.live.startup?.displayName ?? null,
    similarity: row.fit.live.similarity,
  };
  const prose = studioProse(locale, row.startup, liveOverride);
  const open = studio?.gapReason === "Untapped Opportunity";
  const rivals = distinctRivals(studio?.topLocalRivals ?? [], row.fit.live.startup?.displayName, row.fit.live.similarity);
  const skillsOn = (row.fit.factors.some((factor) => factor.id === "skill"));
  const buckets = fitBuckets(row.fit);
  const gapBreakdown = explainWhiteSpaceGap(row.startup, row.fit.live, locale);
  const locBreakdown = explainLocalizationFit(row.startup, locale);
  const fitBreakdownLines = explainFounderFit(row.startup, row.fit, constraints, locale);
  const mvpBreakdown = explainMvpWeeks(row.startup, locale);
  return (
    <article className="border border-hairline bg-panel p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <button type="button" className="font-sans text-[16px] font-medium" onClick={onSelect}>{row.startup.displayName}</button>
            <ExternalLink href={row.startup.website}><ExternalIcon {...icon} /></ExternalLink>
          </div>
          <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
            <span className="border border-hairline px-1.5 py-0.5 font-sans">{translateVertical(locale, row.startup.vertical)}</span>
            <span className="num border border-hairline px-1.5 py-0.5">{studio?.softwareFirst === false ? t.hardware : t.softwareFirst}</span>
            <span className="border border-hairline px-1.5 py-0.5 font-sans">{studio?.copySource === "llm" ? t.copyEnriched : t.copyHeuristic}</span>
          </div>
        </div>
        <div className="num text-right text-[12px]">
          <div>
            <ExplainableScore
              metricKey="whiteSpaceGap"
              breakdown={gapBreakdown}
              evidence={(studio?.topLocalRivals ?? []).slice(0, 3).map((item) => ({ label: `${item.displayName} %${Math.round(item.similarity * 100)}`, href: item.website }))}
            >
              {t.gapLine((row.fit.live.gap * 100).toFixed(0))}
            </ExplainableScore>
          </div>
          <div>
            <FitScore startup={row.startup} fit={row.fit} constraints={constraints} skillsOn={skillsOn} />
          </div>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 border border-hairline bg-canvas px-3 py-1.5 text-[11px]">
        <ExplainableScore metricKey="whiteSpaceGap" breakdown={gapBreakdown}>
          <span>{translateFactor(locale, "gap", "Gap")} +{buckets.gap.toFixed(1)}/50</span>
        </ExplainableScore>
        <span className="text-muted">·</span>
        <ExplainableScore metricKey="localizationFit" breakdown={locBreakdown}>
          <span>{translateFactor(locale, "fit", "Fit")} +{buckets.localization.toFixed(1)}/30</span>
        </ExplainableScore>
        <span className="text-muted">·</span>
        <ExplainableScore metricKey="constraintFit" breakdown={fitBreakdownLines}>
          <span>{locale === "tr" ? "Pazar+Sermaye+Süre" : "GTM+Capital+Slack"} +{buckets.budget.toFixed(1)}/28</span>
        </ExplainableScore>
        {skillsOn && buckets.skill !== null ? (
          <>
            <span className="text-muted">·</span>
            <ExplainableScore metricKey="founderFit" breakdown={fitBreakdownLines}>
              <span>{translateFactor(locale, "skill", "Skill")} +{buckets.skill.toFixed(1)}/18</span>
            </ExplainableScore>
          </>
        ) : null}
        <span className="ml-auto text-muted">=</span>
        <ExplainableScore metricKey={skillsOn ? "founderFit" : "constraintFit"} breakdown={fitBreakdownLines}>
          <span className="text-select">{buckets.total.toFixed(1)} / 100</span>
        </ExplainableScore>
      </div>
      <p className="mb-3 font-sans text-[13px]"><span className="text-muted">{t.solves} </span>{prose?.problem || row.startup.oneLiner}</p>
      <div className="mb-3 grid gap-3 md:grid-cols-2">
        <div className="border border-hairline p-3 font-sans text-[13px]">
          <div className="mb-1 text-[11px] text-muted"><ExplainableLabel metricKey="localizationFit">{t.localizationAngle}</ExplainableLabel></div>
          {prose?.angle || "—"}
        </div>
        <div className="border border-hairline p-3 font-sans text-[13px]">
          <div className="mb-1 text-[11px] text-muted">
            <ExplainableScore metricKey="mvpWeeks" breakdown={mvpBreakdown}>
              <span className="font-sans">{t.wedgeTitle(String(studio?.estimatedMvpWeeks ?? "—"))}</span>
            </ExplainableScore>
          </div>
          {prose?.wedge || "—"}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <ExplainableLabel metricKey="whyGapExists">{t.whyOpen}</ExplainableLabel>
        <span className={`num border px-1.5 py-0.5 ${open ? "border-fast text-fast" : "border-watch text-watch"}`}>{studio ? translateGapReason(locale, studio.gapReason) : t.none}</span>
        <span className="font-sans text-muted">{rivals.length > 0 ? t.closestRivals(rivals.map((item) => `${item.name} %${item.score}`).join(" · ")) : t.none}</span>
        <span className="num border border-hairline px-1.5 py-0.5">{grantAligned(studio?.grantEligibility) ? t.biggFit : t.biggWeak}</span>
        <button type="button" className="ml-auto font-sans" onClick={onSelect}>{t.detail}</button>
        <button type="button" className={`border px-2 py-1 font-sans ${compared ? "border-select text-select" : "border-hairline"}`} onClick={onPin}>{compared ? t.compareOn : t.compareAdd}</button>
      </div>
    </article>
  );
}

function CompareTable({ rows, constraints, onUnpin }: { rows: Array<{ startup: Startup; fit: FounderFit }>; constraints: FounderConstraints; onUnpin: (id: string) => void }) {
  const { locale, t } = useI18n();
  const skillsOn = (constraints.skills?.length ?? 0) > 0;
  const fitKey: MetricKey = skillsOn ? "founderFit" : "constraintFit";
  return (
    <section className="overflow-x-auto border border-hairline bg-panel p-4">
      <h3 className="mb-3 font-sans text-[14px] font-medium">{t.compareTitle}</h3>
      <table className="w-full text-left text-[12px]">
        <thead className="text-muted"><tr>{compareHeads(t, fitKey).map((head) => <th key={head.label} className="px-2 py-1 font-sans font-medium"><ExplainableLabel metricKey={head.key}>{head.label}</ExplainableLabel></th>)}</tr></thead>
        <tbody>
          {rows.map((row) => {
            const prose = studioProse(locale, row.startup, {
              rivalName: row.fit.live.startup?.displayName ?? null,
              similarity: row.fit.live.similarity,
            });
            return (
            <tr key={row.startup.id} className="border-t border-hairline align-top">
              <td className="px-2 py-2 font-sans font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <span>{row.startup.displayName}</span>
                  <button type="button" aria-label={`${t.close} ${row.startup.displayName}`} className="text-muted hover:text-ink" onClick={() => onUnpin(row.startup.id)}>×</button>
                </span>
              </td>
              <td className="num px-2 py-2"><ExplainableScore metricKey="whiteSpaceGap" breakdown={explainWhiteSpaceGap(row.startup, row.fit.live, locale)}>{(row.fit.live.gap * 100).toFixed(0)}%</ExplainableScore></td>
              <td className="num px-2 py-2"><ExplainableScore metricKey={fitKey} breakdown={explainFounderFit(row.startup, row.fit, constraints, locale)}>{row.fit.total.toFixed(0)}%</ExplainableScore></td>
              <td className="num px-2 py-2"><ExplainableScore metricKey="mvpWeeks" breakdown={explainMvpWeeks(row.startup, locale)}>{row.startup.ventureStudio?.estimatedMvpWeeks}</ExplainableScore></td>
              <td className="font-sans px-2 py-2">{row.startup.ventureStudio?.bootstrapViable ? t.capitalShortYes : t.capitalShortNo}</td>
              <td className="font-sans px-2 py-2">{row.startup.ventureStudio ? translateSalesFriction(locale, row.startup.ventureStudio.salesFriction) : t.none}</td>
              <td className="px-2 py-2 font-sans">{prose?.angle}</td>
              <td className="px-2 py-2 font-sans">{prose?.wedge}</td>
              <td className="px-2 py-2 font-sans">{prose?.customers}</td>
              <td className="num px-2 py-2">{grantAligned(row.startup.ventureStudio?.grantEligibility) ? t.biggFitShort : t.biggWeakShort}</td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Inspector({ startup, anchor, anchorLabel, ranked, gapRows, constraints, onClose, onPin, triage, onTriage }: { startup: Startup; anchor: Startup | null; anchorLabel: string; ranked: RankedDeal[]; gapRows: Array<{ startup: Startup; fit: FounderFit }>; constraints: FounderConstraints; onClose: () => void; onPin: () => void; triage: TriageRecord; onTriage: (status: TriageStatus, reason: PassReason | null) => void }) {
  const { locale, t } = useI18n();
  const deal = ranked.find((row) => row.startup.id === startup.id);
  const gap = gapRows.find((row) => row.startup.id === startup.id);
  const factors = deal?.factors ?? gap?.fit.factors ?? [];
  const total = deal?.total ?? gap?.fit.total ?? 0;
  const dealMode = Boolean(deal);
  const totalMetric: MetricKey = deal
    ? "compositeScore"
    : gap?.fit.factors.some((item) => item.id === "skill")
      ? "founderFit"
      : "constraintFit";
  const totalBreakdown = deal
    ? explainCompositeDeal(deal, locale, anchorLabel)
    : gap
      ? explainFounderFit(startup, gap.fit, constraints, locale)
      : [];
  const liveOverride: LiveRivalOverride | undefined = gap
    ? { rivalName: gap.fit.live.startup?.displayName ?? null, similarity: gap.fit.live.similarity }
    : undefined;
  const prose = studioProse(locale, startup, liveOverride);
  const rivalName = gap?.fit.live.startup?.displayName ?? startup.ventureStudio?.closestLocalName ?? t.none;
  const rivalCountry = gap?.fit.live.startup?.country ?? startup.ventureStudio?.closestLocalCountry;
  return (
    <aside className="fixed inset-y-0 right-0 z-20 w-[460px] max-w-full overflow-auto border-l border-hairline bg-panel p-4" data-testid="inspector">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] text-select">{translateRole(locale, startup.role)} · {translateCountry(locale, startup.country)}</div>
          <h2 className="text-[20px] font-semibold">{startup.displayName} {startup.isNewInSnapshot ? <span className="num border border-select px-1 text-[10px] text-select">{t.deltaNew}</span> : null} {(startup.signalDelta ?? 0) > 0 ? <span className="num border border-fast px-1 text-[10px] text-fast">{t.deltaUp}</span> : null}</h2>
          {startup.legalName !== startup.displayName ? <p className="text-[12px] text-muted">{startup.legalName}</p> : null}
          <p className="mt-1 text-[13px] text-muted">{translateVertical(locale, startup.vertical)}</p>
        </div>
        <button type="button" aria-label={t.close} onClick={onClose}><X size={14} strokeWidth={1.5} /></button>
      </div>
      <ExternalLink href={startup.website}><span className="inline-flex h-8 items-center border border-hairline px-2 text-[12px]">{t.openWebsite}</span></ExternalLink>
      <div className="mt-3"><TriageControls triage={triage} onTriage={onTriage} /></div>
      <p className="my-4 text-[13px] leading-6 text-muted">{startup.oneLiner || startup.description}</p>
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between text-[12px] text-muted">
          <ExplainableLabel metricKey={totalMetric}>{t.scoreBreakdown}</ExplainableLabel>
          <ExplainableScore metricKey={totalMetric} breakdown={totalBreakdown}>
            <span>{total.toFixed(1)} / 100</span>
          </ExplainableScore>
        </div>
        {factors.map((factor) => {
          const maxPts = factorMaxPoints(factor, dealMode);
          const width = Math.min(100, Math.max(0, (factor.points / maxPts) * 100));
          const key = inspectorFactorMetric(factor.id);
          const breakdown = deal
            ? explainDealFactor(deal, factor.id, locale, anchorLabel)
            : factor.id === "gap" && gap
              ? explainWhiteSpaceGap(startup, gap.fit.live, locale)
              : factor.id === "fit"
                ? explainLocalizationFit(startup, locale)
                : gap
                  ? explainFounderFit(startup, gap.fit, constraints, locale)
                  : [];
          return (
            <div key={factor.id} className="mb-2">
              <div className="mb-1 flex justify-between text-[12px]">
                <ExplainableLabel metricKey={key}>
                  <span>{translateFactor(locale, factor.id, factor.label)}</span>
                </ExplainableLabel>
                <ExplainableScore metricKey={key} breakdown={breakdown}>
                  <span>{factor.points.toFixed(1)} / {maxPts.toFixed(0)}</span>
                </ExplainableScore>
              </div>
              <div className="h-1.5 bg-elevated"><div className="h-1.5 bg-select" style={{ width: `${width}%` }} /></div>
            </div>
          );
        })}
      </div>
      {anchor && deal ? (
        <div className="mb-4 border border-hairline p-3 text-[13px]">
          <div className="text-[11px] text-muted">{t.reference}</div>
          <div className="font-medium">{anchorLabel}</div>
          <p className="text-muted">{anchor.oneLiner}</p>
        </div>
      ) : null}
      {startup.overlap ? (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
          <Badge status={startup.overlap.status} />
          <span>{startup.overlap.closestPortfolioName ?? t.noNeighbor} ·</span>
          <ExplainableScore
            metricKey="similarity"
            breakdown={[
              {
                label: startup.overlap.closestPortfolioName ?? "METU70",
                detail: `${((startup.overlap.closestPortfolioScore ?? 0) * 100).toFixed(1)}%`,
              },
            ]}
          >
            <span>{((startup.overlap.closestPortfolioScore ?? 0) * 100).toFixed(1)}%</span>
          </ExplainableScore>
        </p>
      ) : null}
      <p className="mb-4 text-[12px] text-muted">{t.source} <ExternalLink href={startup.sourceUrl}>{startup.sourceName}</ExternalLink> · HTTP {startup.httpStatus}</p>
      {startup.ventureStudio && prose ? (
        <div className="space-y-2 border border-hairline p-3 font-sans text-[13px]">
          <div>{t.problem}: {prose.problem}</div>
          <div>{t.localization}: {prose.angle}</div>
          <div>{t.wedge}: {prose.wedge}</div>
          <div>{t.firstCustomers}: {prose.customers}</div>
          <div>
            {t.rival}:{" "}
            <ExternalLink href={gap?.fit.live.startup?.website ?? startup.ventureStudio.closestLocalWebsite}>
              {rivalName}
            </ExternalLink>{" "}
            <ExplainableScore metricKey="whiteSpaceGap" breakdown={explainWhiteSpaceGap(startup, gap?.fit.live ?? null, locale)}>
              <span>{((gap?.fit.live.similarity ?? startup.ventureStudio.closestLocalSimilarity) * 100).toFixed(0)}%</span>
            </ExplainableScore>
            {rivalCountry ? <span> · {translateCountry(locale, rivalCountry)}</span> : null}
          </div>
          <div>{t.bigg}: {prose.grant}</div>
          <button type="button" className="h-8 border border-hairline px-2 text-[12px]" onClick={() => downloadText(`${startup.displayName}-fikir.md`, ideaMarkdown(locale, startup, liveOverride))}>{t.downloadIdea}</button>
        </div>
      ) : null}
      {startup.role === "TR_CANDIDATE" || startup.role === "EU_CANDIDATE" ? <button type="button" className="mt-4 h-8 border border-hairline px-2 text-[12px]" onClick={onPin}>{t.pinShortlist}</button> : null}
    </aside>
  );
}

function ShortlistDrawer({ rows, anchor, triageByStartupId, onClose }: { rows: RankedDeal[]; anchor: Startup | null; triageByStartupId: Record<string, TriageRecord>; onClose: () => void }) {
  const { locale, t } = useI18n();
  const markdown = buildSourcingBrief(rows, anchor, toBriefCopy(locale));
  return (
    <div className="fixed inset-y-0 right-0 z-30 w-[440px] max-w-full overflow-auto border-l border-hairline bg-canvas p-4">
      <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-medium">{t.sourcingTitle}</h2><button type="button" aria-label={t.closeShortlist} onClick={onClose}><X size={14} strokeWidth={1.5} /></button></div>
      <div className="mb-3 flex gap-2">
        <button type="button" className="h-8 border border-hairline px-2 text-[12px]" onClick={() => downloadText("sourcing-brief.md", markdown)}>{t.downloadMarkdown}</button>
        <button type="button" className="h-8 border border-hairline px-2 text-[12px]" onClick={() => downloadText("shortlist.csv", `\uFEFF${dealsToCsv(rows, triageByStartupId)}`, "text/csv")}>{t.exportCsv}</button>
      </div>
      <pre id="sourcing-brief" className="num whitespace-pre-wrap text-[11px] leading-relaxed">{markdown}</pre>
    </div>
  );
}

function AuditModal({ dataset, onClose }: { dataset: Dataset; onClose: () => void }) {
  const { t } = useI18n();
  const keys = Object.keys(t.methodology) as Array<keyof typeof t.methodology>;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/70 p-6" role="dialog" aria-label={t.auditTitle}>
      <div className="max-h-[90vh] w-[720px] overflow-auto border border-hairline bg-panel p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[16px] font-medium">{t.auditTitle}</h2><button type="button" aria-label={t.closeAudit} onClick={onClose}><X size={14} strokeWidth={1.5} /></button></div>
        <p className="mb-3 text-[13px] leading-6 text-muted">{t.auditIntro}</p>
        <ul className="mb-3 space-y-1 text-[13px]">{dataset.meta.sources.map((source) => <li key={source.url}><ExternalLink href={source.url}>{source.name}</ExternalLink> <span className="num text-muted">HTTP {source.httpStatus} · {source.recordCount}</span></li>)}</ul>
        {keys.map((key) => <p key={key} className="mb-2 text-[13px]"><span className="text-muted">{t.methodologyLabels[key]}. </span>{t.methodology[key]}</p>)}
      </div>
    </div>
  );
}

function columnMetric(id: string): MetricKey {
  if (id === "similarity") return "similarity";
  if (id === "axis") return "momentum";
  if (id === "total") return "compositeScore";
  if (id === "overlap") return "portfolioStatus";
  if (id === "startup_country") return "country";
  if (id === "startup_vertical") return "vertical";
  if (id === "actions") return "openRecord";
  if (id === "triage") return "triage";
  return "company";
}

function inspectorFactorMetric(id: string): MetricKey {
  if (id === "semantic") return "similarity";
  if (id === "grant") return "grantSignal";
  if (id === "momentum") return "technicalSignal";
  if (id === "founder") return "teamDepth";
  if (id === "stage") return "stageFit";
  if (id === "gap") return "whiteSpaceGap";
  if (id === "fit") return "localizationFit";
  if (id === "gtm") return "salesFriction";
  if (id === "capital") return "grantSignal";
  if (id === "timeline") return "mvpWeeks";
  if (id === "skill") return "founderFit";
  return "compositeScore";
}

function evidenceFor(startup: Startup, locale: Locale): ScoreEvidence[] {
  const rows: ScoreEvidence[] = (startup.evidenceSignals ?? []).map((item) => ({
    label: translateEvidenceLabel(locale, item.label),
    href: item.sourceUrl,
  }));
  if (startup.overlap?.closestPortfolioName) {
    rows.push({ label: `${startup.overlap.closestPortfolioName} ${((startup.overlap.closestPortfolioScore ?? 0) * 100).toFixed(0)}%` });
  }
  return rows;
}

function compareHeads(copy: { composite: string; compare: { idea: string; gap: string; mvp: string; capital: string; sales: string; localization: string; wedge: string; customers: string; bigg: string } }, fitKey: MetricKey = "constraintFit"): Array<{ key: MetricKey; label: string }> {
  return [
    { key: "company", label: copy.compare.idea },
    { key: "whiteSpaceGap", label: copy.compare.gap },
    { key: fitKey, label: copy.composite },
    { key: "mvpWeeks", label: copy.compare.mvp },
    { key: "grantSignal", label: copy.compare.capital },
    { key: "salesFriction", label: copy.compare.sales },
    { key: "localizationFit", label: copy.compare.localization },
    { key: "mvpWeeks", label: copy.compare.wedge },
    { key: "salesFriction", label: copy.compare.customers },
    { key: "grantSignal", label: copy.compare.bigg },
  ];
}

function MetricStrip({ locale, mode }: { locale: Locale; mode: Mode }) {
  const keys: MetricKey[] = mode === "ecosystem"
    ? ["marketMapAxes.umapX", "marketMapAxes.umapY", "marketMapAxes.clusterDensity", "whiteSpaceGap"]
    : mode === "dossier"
      ? ["compositeScore", "technicalSignal", "grantSignal", "portfolioStatus", "whyGapExists"]
      : mode === "studio"
        ? ["whiteSpaceGap", "localizationFit", "constraintFit", "founderFit", "mvpWeeks", "salesFriction", "whyGapExists"]
        : ["similarity", "momentum", "compositeScore", "grantSignal", "technicalSignal", "teamDepth", "stageFit", "portfolioStatus"];
  const labels = locale === "tr"
    ? { what: "Ne ölçer", how: "Nasıl hesaplanır", read: "Nasıl okunur" }
    : { what: "Measures", how: "Formula", read: "Interpretation" };
  return (
    <section className="mb-4 grid gap-2 md:grid-cols-2 xl:grid-cols-4" data-testid="metric-guide">
      {keys.map((key) => {
        const item = glossaryEntry(locale, key);
        return (
          <article key={key} className="border border-hairline bg-panel p-3 font-sans text-[12px] leading-5">
            <div className="mb-1 font-medium text-select">
              <ExplainableLabel metricKey={key}>{item.title}</ExplainableLabel>
            </div>
            <p className="text-ink"><span className="text-muted">{labels.what}: </span>{item.whatItMeasures}</p>
            <p className="mt-1 text-muted"><span className="text-ink">{labels.how}: </span>{item.howItsCalculated}</p>
            <p className="mt-1 text-muted"><span className="text-ink">{labels.read}: </span>{item.howToInterpret}</p>
          </article>
        );
      })}
    </section>
  );
}

function Meter({ value }: { value: number }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="inline-block h-1 w-16 bg-elevated"><span className="block h-1 bg-select" style={{ width: `${width}%` }} /></span>
      <span className="num w-10 text-right">{value.toFixed(1)}</span>
    </span>
  );
}

function Weight({ metricKey, label, value, onChange, min = 0, max = 100, disabled = false }: { metricKey: MetricKey; label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean }) {
  return (
    <label className={`block text-[12px] text-muted ${disabled ? "opacity-50" : ""}`}>
      <ExplainableLabel metricKey={metricKey}>{label}</ExplainableLabel> <span className="num text-ink">{value}</span>
      <input aria-label={label} disabled={disabled} className="weight mt-2 w-full" type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} style={{ background: `linear-gradient(90deg, #38BDF8 ${((value - min) / (max - min)) * 100}%, #27272A 0)` }} />
    </label>
  );
}

function quadrantColor(quadrant: RankedDeal["quadrant"]): string {
  if (quadrant === "FAST-TRACK") return "#10B981";
  if (quadrant === "WATCHLIST") return "#F59E0B";
  if (quadrant === "OUTLIER") return "#38BDF8";
  return "#71717A";
}

function ideaMarkdown(locale: Locale, startup: Startup, live?: LiveRivalOverride): string {
  const copy = dictionaryFor(locale).idea;
  const prose = studioProse(locale, startup, live);
  const studio = startup.ventureStudio;
  const rivalName = live?.rivalName !== undefined ? live.rivalName : studio?.closestLocalName;
  const rivalSim = live?.similarity !== undefined ? live.similarity : studio?.closestLocalSimilarity ?? 0;
  return [
    `# ${startup.displayName}`,
    "",
    `- ${copy.vertical}: ${translateVertical(locale, startup.vertical)}`,
    `- ${copy.problem}: ${prose?.problem || startup.oneLiner}`,
    `- ${copy.localization}: ${prose?.angle || ""}`,
    `- ${copy.wedge}: ${prose?.wedge || ""}`,
    `- ${copy.customers}: ${prose?.customers || ""}`,
    `- ${copy.rival}: ${rivalName || copy.none} (${(rivalSim * 100).toFixed(0)}%)`,
    `- ${copy.bigg}: ${prose?.grant || ""}`,
    "",
  ].join("\n");
}

function Badge({ status }: { status: string }) {
  const { locale } = useI18n();
  const label = translatePortfolioStatus(locale, status);
  const tone = status === "OVERLAP_RISK" ? "border-risk text-risk" : status === "TECH_OR_CUSTOMER_SYNERGY" || status === "ECOSYSTEM_SYNERGY" ? "border-fast text-fast" : "border-hairline text-muted";
  const key: MetricKey = status === "OVERLAP_RISK" ? "portfolioStatus.OVERLAP_RISK" : status === "TECH_OR_CUSTOMER_SYNERGY" || status === "ECOSYSTEM_SYNERGY" ? "portfolioStatus.SYNERGY" : "portfolioStatus.CLEAR";
  return <ExplainableLabel metricKey={key}><span className={`num border px-1.5 py-0.5 text-[10px] ${tone}`}>{label}</span></ExplainableLabel>;
}

function LocaleSwitch({ locale, label, onChange }: { locale: Locale; label: string; onChange: (locale: Locale) => void }) {
  return (
    <div className="flex border border-hairline" role="group" aria-label={label}>
      {(["tr", "en"] as const).map((item) => (
        <button key={item} type="button" aria-pressed={locale === item} className={`num h-8 px-2 text-[11px] ${locale === item ? "bg-elevated text-select" : "text-muted"}`} onClick={() => onChange(item)}>
          {item.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function ModeButton({ active, onClick, testId, children }: { active: boolean; onClick: () => void; testId: string; children: ReactNode }) {
  return <button type="button" data-testid={testId} onClick={onClick} className={`h-9 px-3 font-sans text-[13px] ${active ? "bg-elevated text-select" : "text-muted"}`}>{children}</button>;
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="border border-hairline bg-panel p-4 text-[13px] text-muted">{children}</div>;
}

function StatusScreen({ title, children }: { title: string; children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-canvas p-6"><div className="w-[520px] border border-hairline bg-panel p-4"><div className="mb-2 font-medium">{title}</div><div className="text-[13px] text-muted">{children}</div></div></div>;
}

function FitScore({ startup, fit, constraints, skillsOn }: { startup: Startup; fit: FounderFit; constraints: FounderConstraints; skillsOn: boolean }) {
  const { locale, t } = useI18n();
  const buckets = fitBuckets(fit);
  const label = skillsOn ? t.founderConstraintFitLine(buckets.total.toFixed(0)) : t.constraintFitLine(buckets.total.toFixed(0));
  return (
    <ExplainableScore
      metricKey={skillsOn ? "founderFit" : "constraintFit"}
      breakdown={explainFounderFit(startup, fit, constraints, locale)}
    >
      {label}
    </ExplainableScore>
  );
}

function toggleSkill(current: FounderSkill[], skill: FounderSkill): FounderSkill[] {
  return current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill];
}

function distinctRivals(
  rivals: Array<{ displayName: string; similarity: number }>,
  fallbackName: string | undefined,
  fallbackScore: number,
): Array<{ name: string; score: number }> {
  const seen = new Set<string>();
  const rows: Array<{ name: string; score: number }> = [];
  for (const rival of rivals) {
    const key = rival.displayName.toLocaleLowerCase("tr-TR");
    if (!rival.displayName || seen.has(key)) continue;
    seen.add(key);
    rows.push({ name: rival.displayName, score: Math.round(rival.similarity * 100) });
    if (rows.length === 3) return rows;
  }
  if (rows.length === 0 && fallbackName) {
    rows.push({ name: fallbackName, score: Math.round(fallbackScore * 100) });
  }
  return rows;
}

function PortfolioDrawer(props: {
  dataset: Dataset;
  customPortfolio: CustomPortfolioEntry[];
  portfolioCompanyIds: string[];
  onToggleCompany: (id: string) => void;
  onAdd: (entry: CustomPortfolioEntry) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [vertical, setVertical] = useState<Vertical>(verticals[0]);
  const [summary, setSummary] = useState("");
  const [filter, setFilter] = useState("");
  const add = () => {
    const cleanName = scrubCorporateText(name);
    if (!cleanName) return;
    props.onAdd({
      id: `custom-${normalizeDomain(domain) || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${props.customPortfolio.length + 1}`,
      name: cleanName,
      domain: normalizeDomain(domain),
      vertical,
      productSummary: scrubCorporateText(summary),
    });
    setName("");
    setDomain("");
    setSummary("");
  };
  const needle = filter.trim().toLocaleLowerCase(locale === "tr" ? "tr-TR" : "en-US");
  const selectable = props.dataset.startups
    .filter((startup) => startup.role !== "METU70_PORTFOLIO")
    .filter((startup) => {
      if (props.portfolioCompanyIds.includes(startup.id)) return true;
      if (!needle) return true;
      return `${startup.displayName} ${startup.domain}`.toLocaleLowerCase(locale === "tr" ? "tr-TR" : "en-US").includes(needle);
    });
  return (
    <div className="fixed inset-y-0 right-0 z-30 w-[420px] max-w-full overflow-auto border-l border-hairline bg-canvas p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-sans text-[15px] font-medium">{t.portfolioDrawer}</h2>
        <button type="button" aria-label={t.closePortfolio} onClick={props.onClose}><X size={14} strokeWidth={1.5} /></button>
      </div>
      <p className="mb-3 font-sans text-[12px] text-muted">{t.notesKvkk}</p>
      <ul className="mb-3 space-y-1 font-sans text-[13px]">
        {props.dataset.startups.filter((startup) => startup.role === "METU70_PORTFOLIO").map((startup) => (
          <li key={startup.id} className="border border-hairline px-2 py-1">{startup.displayName} · METU70</li>
        ))}
        {props.customPortfolio.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-2 border border-hairline px-2 py-1">
            <span>{entry.name}{entry.domain ? ` · ${entry.domain}` : ""}</span>
            <button type="button" className="text-[12px] text-muted hover:text-ink" onClick={() => props.onRemove(entry.id)}>{t.removePortfolio}</button>
          </li>
        ))}
      </ul>
      <div className="mb-3 space-y-2 border border-hairline p-3">
        <label className="block text-[12px] text-muted">{t.portfolioName}<input className="field mt-1 w-full" aria-label={t.portfolioName} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="block text-[12px] text-muted">{t.portfolioDomain}<input className="field mt-1 w-full" aria-label={t.portfolioDomain} value={domain} onChange={(event) => setDomain(event.target.value)} /></label>
        <label className="block text-[12px] text-muted">{t.vertical}
          <select className="field mt-1 w-full" aria-label={t.vertical} value={vertical} onChange={(event) => setVertical(event.target.value as Vertical)}>
            {verticals.map((item) => <option key={item} value={item}>{translateVertical(locale, item)}</option>)}
          </select>
        </label>
        <label className="block text-[12px] text-muted">{t.portfolioSummary}<textarea className="field mt-1 h-20 w-full py-2" aria-label={t.portfolioSummary} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
        <button type="button" className="h-8 border border-hairline px-2 font-sans text-[12px]" onClick={add}>{t.addPortfolioCompany}</button>
      </div>
      <div className="space-y-2 border border-hairline p-3">
        <input
          className="field w-full font-sans text-[12px]"
          aria-label={t.portfolioSearchPlaceholder}
          placeholder={t.portfolioSearchPlaceholder}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <ul className="max-h-56 space-y-1 overflow-auto font-sans text-[13px]">
          {selectable.map((startup) => (
            <li key={startup.id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={props.portfolioCompanyIds.includes(startup.id)} onChange={() => props.onToggleCompany(startup.id)} />
                <span>{startup.displayName}</span>
                <span className="ml-auto text-[11px] text-muted">{translateCountry(locale, startup.country)}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function downloadText(filename: string, content: string, mime = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
