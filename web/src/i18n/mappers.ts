import type { BriefCopy } from "@/domain/brief";
import { en } from "@/i18n/en";
import { tr } from "@/i18n/tr";
import type { Locale, TranslationDictionary } from "@/i18n/types";

const dictionaries: Record<Locale, TranslationDictionary> = { tr, en };

export function dictionaryFor(locale: Locale): TranslationDictionary {
  return dictionaries[locale];
}

function lookup<T extends string>(table: Record<T, string>, value: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(table, value)) return table[value as T];
  return undefined;
}

export function translateVertical(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).verticals, value) ?? value;
}

export function translateCountry(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).countries, value) ?? value;
}

export function translatePortfolioStatus(locale: Locale, value: string): string {
  const table = dictionaryFor(locale).portfolioStatus;
  if (value === "CLEAR") return table.NEUTRAL;
  return lookup(table, value) ?? table.NEUTRAL;
}

export function translateQuadrant(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).quadrants, value) ?? value;
}

export function translateGapReason(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).gapReasons, value) ?? value;
}

export function translateSalesFriction(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).salesFriction, value) ?? value;
}

export function translateCapitalMode(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).capitalMode, value) ?? value;
}

export function translateGtmMode(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).gtmMode, value) ?? value;
}

export function translateRole(locale: Locale, value: string): string {
  return lookup(dictionaryFor(locale).roles, value) ?? value;
}

export function translateFactor(locale: Locale, id: string, fallback: string): string {
  return lookup(dictionaryFor(locale).factors, id) ?? fallback;
}

const evidenceTable: Record<Locale, Record<string, string>> = {
  tr: {
    "Technical docs": "Teknik doküman / API",
    "Pricing or self-serve": "Fiyatlandırma / self-servis",
    "Hiring page": "İşe alım sayfası",
    GitHub: "GitHub",
  },
  en: {
    "Technical docs": "Technical docs / API",
    "Pricing or self-serve": "Pricing / self-serve",
    "Hiring page": "Hiring page",
    "TÜBİTAK 1812 BİGG": "TUBITAK 1812 BIGG",
    "TÜBİTAK 1501 / 1507": "TUBITAK 1501 / 1507",
    "TÜBİTAK": "TUBITAK",
  },
};

export function translateEvidenceLabel(locale: Locale, label: string): string {
  return lookup(evidenceTable[locale], label) ?? label;
}

export function translateClusterLabel(locale: Locale, label: string): string {
  const [head, ...rest] = label.split(" / ");
  const vertical = translateVertical(locale, head ?? label);
  if (rest.length === 0) return vertical;
  const tail = rest.join(" / ");
  const mapped = lookup(dictionaryFor(locale).clusterTails, tail);
  return `${vertical} / ${mapped ?? tail}`;
}

export function toBriefCopy(locale: Locale): BriefCopy {
  const copy = dictionaryFor(locale);
  return {
    title: copy.brief.title,
    reference: copy.brief.reference,
    unselected: copy.brief.unselected,
    records: copy.brief.records,
    domain: copy.brief.domain,
    countryVertical: copy.brief.countryVertical,
    website: copy.brief.website,
    rejectedLink: copy.brief.rejectedLink,
    source: copy.brief.source,
    similarity: copy.brief.similarity,
    momentum: copy.brief.momentum,
    composite: copy.brief.composite,
    quadrant: copy.brief.quadrant,
    portfolio: copy.brief.portfolio,
    closest: copy.brief.closest,
    none: copy.brief.none,
    factor: copy.brief.factor,
    raw: copy.brief.raw,
    weight: copy.brief.weight,
    points: copy.brief.points,
    questions: copy.brief.questions,
    noArtifact: copy.brief.noArtifact,
    overlap: copy.brief.overlap,
    pilot: copy.brief.pilot,
    risk: (vertical) => copy.brief.risk(translateVertical(locale, vertical)),
    github: copy.brief.github,
    country: (value) => translateCountry(locale, value),
    vertical: (value) => translateVertical(locale, value),
    quadrantLabel: (value) => translateQuadrant(locale, value),
    portfolioLabel: (value) => translatePortfolioStatus(locale, value),
    factorLabel: (id, fallback) => translateFactor(locale, id, fallback),
  };
}
