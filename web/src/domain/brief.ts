import type { RankedDeal } from "@/domain/dealScoring";
import type { Startup } from "@/domain/schema";
import { escapeMarkdown, sanitizeExternalUrl } from "@/domain/sanitize";

export interface BriefCopy {
  title: string;
  reference: string;
  unselected: string;
  records: string;
  domain: string;
  countryVertical: string;
  website: string;
  rejectedLink: string;
  source: string;
  similarity: string;
  momentum: string;
  composite: string;
  quadrant: string;
  portfolio: string;
  closest: string;
  none: string;
  factor: string;
  raw: string;
  weight: string;
  points: string;
  questions: string;
  noArtifact: string;
  overlap: string;
  pilot: string;
  risk: (vertical: string) => string;
  github: (org: string) => string;
  country: (value: string) => string;
  vertical: (value: string) => string;
  quadrantLabel: (value: string) => string;
  portfolioLabel: (value: string) => string;
  factorLabel: (id: string, fallback: string) => string;
}

const identity = (value: string) => value;

const legacyCopy: BriefCopy = {
  title: "# DeepTech sourcing brief",
  reference: "Referans",
  unselected: "seçilmedi",
  records: "Kayıt",
  domain: "Domain",
  countryVertical: "Ülke / dikey",
  website: "Website",
  rejectedLink: "bağlantı reddedildi",
  source: "Kaynak",
  similarity: "Benzerlik",
  momentum: "Momentum",
  composite: "Bileşik skor",
  quadrant: "Çeyrek",
  portfolio: "Portföy",
  closest: "En yakın METU70",
  none: "yok",
  factor: "Faktör",
  raw: "Ham",
  weight: "Ağırlık",
  points: "Puan",
  questions: "Teknik sorular",
  noArtifact: "Kamuya açık kod artefaktı yoksa ürün iddiası hangi müşteri ortamında teknik olarak doğrulanır?",
  overlap: "METU70 örtüşmesi hangi özellikte birebir ve hangi özellikte ayrışıyor?",
  pilot: "İlk pilotun entegrasyon kapsamı ve veri erişimi kaç haftada kapanır?",
  risk: (vertical) => `${vertical} ürününde çekirdek teknik risk nedir ve hangi kamuya açık artefakt bunu doğrular?`,
  github: (org) => `GitHub organizasyonu ${org} üzerindeki public repo, yıldız ve son push iddiayı taşıyor mu?`,
  country: identity,
  vertical: identity,
  quadrantLabel: identity,
  portfolioLabel: identity,
  factorLabel: (_id, fallback) => fallback,
};

export function diligenceQuestions(startup: Startup, copy: BriefCopy = legacyCopy): string[] {
  const overlap = startup.overlap?.status;
  return [
    copy.risk(startup.vertical),
    startup.signals.github ? copy.github(startup.signals.github.org) : copy.noArtifact,
    overlap === "OVERLAP_RISK" ? copy.overlap : copy.pilot,
  ];
}

export function buildSourcingBrief(rows: RankedDeal[], anchor: Startup | null, copy: BriefCopy = legacyCopy): string {
  const lines = [
    copy.title,
    "",
    `- ${copy.reference}: ${escapeMarkdown(anchor?.name ?? copy.unselected)}`,
    `- ${copy.records}: ${rows.length}`,
    "",
  ];
  for (const row of rows) {
    const startup = row.startup;
    const website = sanitizeExternalUrl(startup.website);
    const source = sanitizeExternalUrl(startup.sourceUrl);
    lines.push(`## ${escapeMarkdown(startup.name)}`);
    lines.push(`- ${copy.domain}: ${escapeMarkdown(startup.domain)}`);
    lines.push(`- ${copy.countryVertical}: ${escapeMarkdown(copy.country(startup.country))} / ${escapeMarkdown(copy.vertical(startup.vertical))}`);
    lines.push(`- ${copy.website}: ${website ?? copy.rejectedLink}`);
    lines.push(`- ${copy.source}: ${escapeMarkdown(startup.sourceName)} ${source ?? ""}`.trim());
    lines.push(`- ${copy.similarity}: ${(row.similarity * 100).toFixed(1)}%`);
    lines.push(`- ${copy.momentum}: ${(row.momentum * 100).toFixed(1)}%`);
    lines.push(`- ${copy.composite}: ${row.total.toFixed(1)}`);
    lines.push(`- ${copy.quadrant}: ${copy.quadrantLabel(row.quadrant)}`);
    lines.push(`- ${copy.portfolio}: ${startup.overlap ? copy.portfolioLabel(startup.overlap.status) : copy.none}`);
    if (startup.overlap?.closestPortfolioName) {
      lines.push(
        `- ${copy.closest}: ${escapeMarkdown(startup.overlap.closestPortfolioName)} (${((startup.overlap.closestPortfolioScore ?? 0) * 100).toFixed(1)}%)`,
      );
    }
    lines.push("");
    lines.push(`| ${copy.factor} | ${copy.raw} | ${copy.weight} | ${copy.points} |`);
    lines.push("| --- | ---: | ---: | ---: |");
    for (const factor of row.factors) {
      lines.push(
        `| ${escapeMarkdown(copy.factorLabel(factor.id, factor.label))} | ${factor.raw.toFixed(2)} | ${(factor.weight * 100).toFixed(0)}% | ${factor.points.toFixed(1)} |`,
      );
    }
    lines.push("");
    lines.push(escapeMarkdown(startup.description));
    lines.push("");
    lines.push(`### ${copy.questions}`);
    for (const question of diligenceQuestions(startup, copy)) {
      lines.push(`- ${escapeMarkdown(question)}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
