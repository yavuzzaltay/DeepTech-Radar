"use client";

import { buildIcMemo, type NeighborMatch, type PassReason, type TriageRecord, type TriageStatus, passReasons, triageStatuses } from "@/domain/analystWorkspace";
import type { RankedDeal } from "@/domain/dealScoring";
import { defaultFounderConstraints, type FounderConstraints, type FounderFit } from "@/domain/founderFit";
import type { Startup } from "@/domain/schema";
import {
  explainCompositeDeal,
  explainDealFactor,
  explainFounderFit,
  explainLocalizationFit,
  explainWhiteSpaceGap,
  factorMaxPoints,
} from "@/domain/scoreExplain";
import { ExplainableLabel, ExplainableScore } from "@/components/explain/Explainable";
import { ExternalLink } from "@/components/external-link";
import { useI18n } from "@/i18n/LocaleContext";
import { translateCountry, translateEvidenceLabel, translateFactor, translatePortfolioStatus, translateRole, translateVertical } from "@/i18n/mappers";
import { conceptPhrase } from "@/i18n/studioCopy";
import type { MetricKey } from "@/i18n/metricGlossary";
import type { Locale } from "@/i18n/types";

export function Dossier({
  startup,
  anchor,
  anchorLabel,
  ranked,
  gapFit,
  constraints = defaultFounderConstraints,
  neighbors,
  notes,
  checked,
  triage,
  locale,
  onBack,
  onNotes,
  onToggleQuestion,
  onTriage,
}: {
  startup: Startup | null;
  anchor: Startup | null;
  anchorLabel?: string;
  ranked: RankedDeal | null;
  gapFit?: FounderFit | null;
  constraints?: FounderConstraints;
  neighbors: NeighborMatch[];
  notes: string;
  checked: string[];
  triage: TriageRecord;
  locale: Locale;
  onBack: () => void;
  onNotes: (value: string) => void;
  onToggleQuestion: (question: string) => void;
  onTriage: (status: TriageStatus, passReason: PassReason | null) => void;
}) {
  const { t } = useI18n();
  if (!startup) {
    return (
      <div className="border border-hairline bg-panel p-4 font-sans text-[13px] text-muted">
        <p>{t.dossierEmpty}</p>
        <button type="button" className="mt-3 h-8 border border-hairline px-2" onClick={onBack}>{t.modeDeal}</button>
      </div>
    );
  }
  const text = (item: { tr: string; en: string }) => (locale === "tr" ? item.tr : item.en);
  const factors = ranked?.factors ?? gapFit?.factors ?? [];
  const total = ranked?.total ?? gapFit?.total ?? 0;
  const dealMode = Boolean(ranked);
  const totalMetric: MetricKey = ranked
    ? "compositeScore"
    : gapFit?.factors.some((item) => item.id === "skill")
      ? "founderFit"
      : "constraintFit";
  const targetAnchor = anchorLabel || anchor?.displayName;
  const totalBreakdown = ranked
    ? explainCompositeDeal(ranked, locale, targetAnchor)
    : gapFit
      ? explainFounderFit(startup, gapFit, constraints, locale)
      : [];
  const memo = buildIcMemo(
    startup,
    factors,
    total,
    neighbors,
    notes,
    {
      scores: t.memo.scores,
      neighbors: t.memo.neighbors,
      evidence: t.memo.evidence,
      flags: t.memo.flags,
      questions: t.memo.questions,
      notes: t.memo.notes,
      kvkk: t.memo.kvkk,
      overlap: t.memo.overlap,
      source: t.memo.source,
      none: t.none,
      factorLabel: (id) => translateFactor(locale, id, id),
      roleLabel: (role) => translateRole(locale, role),
      verticalLabel: (vertical) => translateVertical(locale, vertical),
      countryLabel: (country) => translateCountry(locale, country),
      portfolioLabel: (status) => translatePortfolioStatus(locale, status),
      evidenceLabel: (label) => translateEvidenceLabel(locale, label),
    },
    locale,
    checked,
  );
  return (
    <section id="ic-dossier" className="space-y-4 border border-hairline bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-sans text-[20px] font-semibold">{startup.displayName}</h2>
          <p className="mt-1 font-sans text-[13px] text-muted">{translateVertical(locale, startup.vertical)} · {translateCountry(locale, startup.country)}</p>
          <p className="mt-3 font-sans text-[13px] leading-6">{startup.oneLiner || startup.description}</p>
        </div>
        <button type="button" className="h-8 border border-hairline px-2 font-sans text-[12px]" onClick={() => downloadMemo(`${startup.displayName}-ic-memo.md`, memo)}>{t.downloadMemo}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {startup.isNewInSnapshot ? <span className="num border border-select px-1.5 py-0.5 text-select">{t.deltaNew}</span> : null}
        {(startup.signalDelta ?? 0) > 0 ? <span className="num border border-fast px-1.5 py-0.5 text-fast" title={locale === "tr" ? startup.deltaNote?.tr : startup.deltaNote?.en}>{t.deltaUp}</span> : null}
        {startup.hasTechnicalDocs ? <span className="num border border-hairline px-1.5 py-0.5">{t.signalDocs}</span> : null}
        {startup.signals.github ? <span className="num border border-hairline px-1.5 py-0.5">{t.signalGithub}</span> : null}
        {(startup.concepts ?? []).slice(0, 4).map((concept) => (
          <span key={concept} className="border border-hairline px-1.5 py-0.5 font-sans text-muted">{conceptPhrase(concept, locale)}</span>
        ))}
        {(startup.complianceAndGrantBadges ?? startup.signals.grantPrograms).slice(0, 4).map((badge) => (
          <span key={badge} className="num border border-hairline px-1.5 py-0.5">{translateEvidenceLabel(locale, badge)}</span>
        ))}
        {startup.overlap ? <ExplainableLabel metricKey={startup.overlap.status === "OVERLAP_RISK" ? "portfolioStatus.OVERLAP_RISK" : startup.overlap.status === "TECH_OR_CUSTOMER_SYNERGY" || startup.overlap.status === "ECOSYSTEM_SYNERGY" ? "portfolioStatus.SYNERGY" : "portfolioStatus.CLEAR"}><span className="num border border-hairline px-1.5 py-0.5">{translatePortfolioStatus(locale, startup.overlap.status)}</span></ExplainableLabel> : null}
      </div>
      <TriageControls triage={triage} onTriage={onTriage} />
      <div>
        <h3 className="mb-2 flex items-center justify-between font-sans text-[13px] font-medium">
          <ExplainableLabel metricKey={totalMetric}>{t.scoreBreakdown}</ExplainableLabel>
          <ExplainableScore metricKey={totalMetric} breakdown={totalBreakdown}>
            <span className="num">{total.toFixed(1)} / 100</span>
          </ExplainableScore>
        </h3>
        <ul className="space-y-2">
          {factors.map((factor) => {
            const maxPts = factorMaxPoints(factor, dealMode);
            const width = Math.min(100, Math.max(0, (factor.points / maxPts) * 100));
            const factorBreakdown = ranked
              ? explainDealFactor(ranked, factor.id, locale, targetAnchor)
              : factor.id === "gap" && gapFit
                ? explainWhiteSpaceGap(startup, gapFit.live, locale)
                : factor.id === "fit"
                  ? explainLocalizationFit(startup, locale)
                  : gapFit
                    ? explainFounderFit(startup, gapFit, constraints, locale)
                    : [];
            return (
              <li key={factor.id} className="space-y-1 font-sans text-[13px]">
                <div className="flex justify-between">
                  <ExplainableLabel metricKey={factorMetric(factor.id)}>
                    <span>{translateFactor(locale, factor.id, factor.label)}</span>
                  </ExplainableLabel>
                  <ExplainableScore metricKey={factorMetric(factor.id)} breakdown={factorBreakdown}>
                    <span className="num">{factor.points.toFixed(1)} / {maxPts.toFixed(0)}</span>
                  </ExplainableScore>
                </div>
                <div className="h-1 bg-elevated"><div className="h-1 bg-select" style={{ width: `${width}%` }} /></div>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-sans text-[13px] font-medium"><ExplainableLabel metricKey="similarity">{t.neighbors}</ExplainableLabel></h3>
        <ul className="space-y-1 font-sans text-[13px]">
          {neighbors.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span>{item.displayName} <span className="text-muted">({translateRole(locale, item.role)})</span></span>
              <ExplainableScore
                metricKey="similarity"
                breakdown={[
                  {
                    label: `${startup.displayName} <-> ${item.displayName}`,
                    detail: `${(item.similarity * 100).toFixed(1)}% (384-d cosine)`,
                  },
                ]}
              >
                <span className="num">{(item.similarity * 100).toFixed(1)}%</span>
              </ExplainableScore>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-sans text-[13px] font-medium">{t.dossierFlags}</h3>
        <ul className="space-y-2 font-sans text-[13px] text-muted">
          {(startup.redFlags ?? []).map((flag) => <li key={flag.en}>{text(flag)}</li>)}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-sans text-[13px] font-medium">{t.dossierQuestions}</h3>
        <ul className="space-y-2 font-sans text-[13px]">
          {(startup.screeningQuestions ?? []).map((question) => {
            const label = text(question);
            return (
              <li key={question.en}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={checked.includes(question.en)} onChange={() => onToggleQuestion(question.en)} />
                  <span>{label}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-sans text-[13px] font-medium">{t.dossierEvidence}</h3>
        <ul className="space-y-1 font-sans text-[13px]">
          {(startup.evidenceSignals ?? []).map((item) => (
            <li key={`${item.category}-${item.label}`}><ExternalLink href={item.sourceUrl}>{translateEvidenceLabel(locale, item.label)}</ExternalLink></li>
          ))}
        </ul>
      </div>
      <label className="block font-sans text-[13px]">
        {t.analystNotes}
        <textarea className="field mt-1 h-28 w-full py-2 font-sans" aria-label={t.analystNotes} value={notes} onChange={(event) => onNotes(event.target.value)} />
      </label>
      <p className="font-sans text-[12px] text-muted">{t.notesKvkk}</p>
      {startup.overlap?.explanationTr ? (
        <p className="font-sans text-[13px] text-muted">{locale === "tr" ? startup.overlap.explanationTr : startup.overlap.explanationEn}</p>
      ) : null}
    </section>
  );
}

export function TriageControls({ triage, onTriage }: { triage: TriageRecord; onTriage: (status: TriageStatus, passReason: PassReason | null) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-[12px] text-muted">
        <ExplainableLabel metricKey="triage">{t.triage}</ExplainableLabel>
        <select className="field mt-1" aria-label={t.triage} value={triage.status} onChange={(event) => onTriage(event.target.value as TriageStatus, triage.passReason)}>
          {triageStatuses.map((status) => <option key={status} value={status}>{t.triageStatus[status]}</option>)}
        </select>
      </label>
      {triage.status === "PASSED" ? (
        <label className="text-[12px] text-muted">
          {t.passReason}
          <select className="field mt-1" aria-label={t.passReason} value={triage.passReason ?? ""} onChange={(event) => onTriage("PASSED", (event.target.value || null) as PassReason | null)}>
            <option value="">{t.none}</option>
            {passReasons.map((reason) => <option key={reason} value={reason}>{t.passReasons[reason]}</option>)}
          </select>
        </label>
      ) : null}
    </div>
  );
}

function factorMetric(id: string): MetricKey {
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

function downloadMemo(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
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
