import type { RankedDeal } from "@/domain/dealScoring";
import { inferredStageFit, technicalMaturity } from "@/domain/dealScoring";
import type { FounderConstraints, FounderFit } from "@/domain/founderFit";
import type { LocalMatch } from "@/domain/gap";
import { roundPoints } from "@/domain/math";
import type { Dataset, ScoreFactor, Startup } from "@/domain/schema";

export type ExplainLocale = "tr" | "en";

export interface BreakdownLine {
  label: string;
  detail: string;
}

type ClusterItem = Dataset["clusters"][number];

const factorTitles: Record<ExplainLocale, Record<string, string>> = {
  tr: {
    semantic: "Semantik benzerlik",
    grant: "Hibe sinyali",
    momentum: "Teknik olgunluk",
    founder: "Ekip derinliği",
    stage: "Aşama uyumu",
    gap: "Bölgesel boşluk",
    fit: "Yerelleştirme uyumu",
    gtm: "Pazar hizası",
    capital: "Sermaye uyumu",
    timeline: "MVP süre payı",
    skill: "Yetkinlik uyumu",
  },
  en: {
    semantic: "Semantic similarity",
    grant: "Grant signal",
    momentum: "Technical maturity",
    founder: "Team depth",
    stage: "Stage fit",
    gap: "Regional gap",
    fit: "Localization fit",
    gtm: "Go-to-market fit",
    capital: "Capital fit",
    timeline: "MVP slack",
    skill: "Skill overlap",
  },
};

export function factorTitle(locale: ExplainLocale, id: string, fallback?: string): string {
  return factorTitles[locale][id] ?? fallback ?? id;
}

export function factorMaxPoints(factor: ScoreFactor, dealMode: boolean): number {
  if (dealMode) return Math.max(1, roundPoints(factor.weight * 100));
  if (factor.id === "gap") return 50;
  if (factor.id === "fit") return 30;
  if (factor.id === "capital") return 12;
  if (factor.id === "gtm" || factor.id === "timeline") return 8;
  if (factor.id === "skill") return 18;
  return 100;
}

export function explainTechnicalMaturity(startup: Startup, locale: ExplainLocale): BreakdownLine[] {
  const githubRaw = startup.signals.githubMomentum;
  const githubPart = roundPoints(githubRaw * 0.36 * 100) / 100;
  const docsPart = startup.hasTechnicalDocs ? 0.22 : 0;
  const pricingPart = startup.hasPricingOrSelfServe ? 0.08 : 0;
  const conceptCount = startup.concepts?.length ?? 0;
  const conceptPart = Math.min(0.18, conceptCount * 0.04);
  const badgeCount = startup.complianceAndGrantBadges?.length ?? 0;
  const badgePart = Math.min(0.16, badgeCount * 0.05);
  const total = technicalMaturity(startup);

  if (locale === "en") {
    const ghDetail = startup.signals.github
      ? `${githubRaw.toFixed(2)} x 0.36 = +${githubPart.toFixed(2)} (${startup.signals.github.org})`
      : "0.00 (no public GitHub org on page)";
    return [
      { label: "GitHub (max 0.36)", detail: ghDetail },
      { label: "Tech docs / API", detail: docsPart > 0 ? "+0.22 (/docs or /api detected)" : "+0.00 (not detected)" },
      { label: "Pricing / trial", detail: pricingPart > 0 ? "+0.08 (self-serve trace)" : "+0.00 (not detected)" },
      { label: "Concept depth (max 0.18)", detail: `+${conceptPart.toFixed(2)} (${conceptCount} concepts x 0.04)` },
      { label: "Badges (max 0.16)", detail: `+${badgePart.toFixed(2)} (${badgeCount} badges x 0.05)` },
      { label: "Technical maturity", detail: `${total.toFixed(2)} / 1.00 (${(total * 100).toFixed(0)}%)` },
    ];
  }

  const ghDetailTr = startup.signals.github
    ? `${githubRaw.toFixed(2)} x 0.36 = +${githubPart.toFixed(2)} (${startup.signals.github.org})`
    : "0.00 (sayfada kurumsal GitHub yok)";
  return [
    { label: "GitHub (maks 0.36)", detail: ghDetailTr },
    { label: "Teknik doküman / API", detail: docsPart > 0 ? "+0.22 (/docs veya /api bulundu)" : "+0.00 (görülmedi)" },
    { label: "Fiyat / deneme", detail: pricingPart > 0 ? "+0.08 (self-servis izi)" : "+0.00 (görülmedi)" },
    { label: "Kavram derinliği (maks 0.18)", detail: `+${conceptPart.toFixed(2)} (${conceptCount} kavram x 0.04)` },
    { label: "Uyum / hibe rozeti (maks 0.16)", detail: `+${badgePart.toFixed(2)} (${badgeCount} rozet x 0.05)` },
    { label: "Teknik olgunluk (ham)", detail: `${total.toFixed(2)} / 1.00 (%${(total * 100).toFixed(0)})` },
  ];
}

export function explainMomentum(startup: Startup, locale: ExplainLocale): BreakdownLine[] {
  const gh = startup.signals.githubMomentum;
  const grant = startup.signals.grantTraction;
  const stage = startup.signals.stageFit;
  const team = startup.teamSize;
  const hiring = Boolean(startup.hasHiringSignal);
  const exported = startup.signals.momentum;

  if (locale === "en") {
    return [
      { label: "Band formula", detail: "12 + 84 x (0.34*GitHub + 0.22*Grant + 0.20*Lexicon + 0.12*Team + 0.12*Stage)" },
      { label: "GitHub motion (34%)", detail: `${(gh * 100).toFixed(0)}%` },
      { label: "Grant traction (22%)", detail: `${(grant * 100).toFixed(0)}%${startup.signals.grantPrograms.length > 0 ? ` (${startup.signals.grantPrograms.join(", ")})` : ""}` },
      { label: "Team & hiring (12%)", detail: `${team ? `${team} people` : "size unlisted"}${hiring ? " + hiring active" : ""}` },
      { label: "Stage fit (12%)", detail: `${(stage * 100).toFixed(0)}% (${startup.stage ?? "unlisted -> 55%"})` },
      { label: "Momentum score", detail: `${(exported * 100).toFixed(1)} / 100 (clamped to 12-96)` },
    ];
  }

  return [
    { label: "Bant formülü", detail: "12 + 84 x (0.34*GitHub + 0.22*Hibe + 0.20*TeknikSözlük + 0.12*Ekip + 0.12*Aşama)" },
    { label: "GitHub hareketi (%34)", detail: `%${(gh * 100).toFixed(0)}` },
    { label: "Hibe çekişi (%22)", detail: `%${(grant * 100).toFixed(0)}${startup.signals.grantPrograms.length > 0 ? ` (${startup.signals.grantPrograms.join(", ")})` : ""}` },
    { label: "Ekip ve işe alım (%12)", detail: `${team ? `${team} kişi` : "boyut belirsiz"}${hiring ? " + aktif ilan izi" : ""}` },
    { label: "Aşama uyumu (%12)", detail: `%${(stage * 100).toFixed(0)} (${startup.stage ?? "belirtilmemiş -> %55"})` },
    { label: "İvme skoru", detail: `${(exported * 100).toFixed(1)} / 100 (12–96 bandı)` },
  ];
}

function factorReason(startup: Startup, id: string, locale: ExplainLocale, anchorLabel?: string): string {
  if (id === "semantic") {
    const target = anchorLabel || (locale === "en" ? "selected thesis" : "seçili tez");
    return locale === "en" ? `384-d cosine vs ${target}` : `${target} vektörüne 384-b kosinüs`;
  }
  if (id === "grant") {
    const programs = startup.signals.grantPrograms;
    if (programs.length > 0) return programs.join(", ");
    return locale === "en" ? "no named public grant on page" : "sayfada kamu hibe adı görülmedi";
  }
  if (id === "momentum") {
    const parts: string[] = [];
    if (startup.signals.github) parts.push("GitHub");
    if (startup.hasTechnicalDocs) parts.push("Docs");
    if (startup.hasPricingOrSelfServe) parts.push(locale === "en" ? "Pricing" : "Fiyat/Demo");
    if ((startup.concepts?.length ?? 0) > 0) parts.push(`${startup.concepts?.length} ${locale === "en" ? "concepts" : "kavram"}`);
    if ((startup.complianceAndGrantBadges?.length ?? 0) > 0) parts.push(`${startup.complianceAndGrantBadges?.length} ${locale === "en" ? "badges" : "rozet"}`);
    if (parts.length > 0) return parts.join(" + ");
    return locale === "en" ? "no public code/docs artifact" : "kamuya açık kod/doküman izi yok";
  }
  if (id === "founder") {
    const size = startup.teamSize != null ? (locale === "en" ? `${startup.teamSize} staff` : `${startup.teamSize} kişi`) : locale === "en" ? "size unknown" : "ekip boyutu yok";
    return locale === "en" ? `technical lexicon + ${size}` : `teknik terim yoğunluğu + ${size}`;
  }
  if (id === "stage") {
    if (startup.stage) return startup.stage;
    const inferred = inferredStageFit(startup);
    if (inferred >= 0.7) return locale === "en" ? "inferred early (<=20 team + grant)" : "tahmini erken (<=20 ekip + hibe)";
    return locale === "en" ? "unlisted stage (0.55 baseline)" : "aşama belirtilmemiş (0.55 baz)";
  }
  return "";
}

export function explainDealFactor(
  row: RankedDeal,
  factorId: string,
  locale: ExplainLocale,
  anchorLabel?: string,
): BreakdownLine[] {
  const factor = row.factors.find((item) => item.id === factorId);
  if (!factor) return [];
  const title = factorTitle(locale, factor.id, factor.label);
  const maxPts = roundPoints(factor.weight * 100);
  const lines: BreakdownLine[] = [
    {
      label: title,
      detail: `${factor.raw.toFixed(2)} x ${(factor.weight * 100).toFixed(0)}% = ${factor.points.toFixed(1)} / ${maxPts.toFixed(0)}`,
    },
  ];
  const why = factorReason(row.startup, factor.id, locale, anchorLabel);
  if (why) {
    lines.push({ label: locale === "en" ? "Source signal" : "Sinyal kaynağı", detail: why });
  }
  if (factorId === "momentum") {
    lines.push(...explainTechnicalMaturity(row.startup, locale).slice(0, 5));
  }
  return lines;
}

export function explainCompositeDeal(
  row: RankedDeal,
  locale: ExplainLocale,
  anchorLabel?: string,
): BreakdownLine[] {
  const lines: BreakdownLine[] = row.factors.map((factor) => {
    const title = factorTitle(locale, factor.id, factor.label);
    const reason = factorReason(row.startup, factor.id, locale, anchorLabel);
    const math = `${factor.raw.toFixed(2)} x ${(factor.weight * 100).toFixed(0)}% = +${factor.points.toFixed(1)}`;
    return { label: title, detail: reason ? `${math} (${reason})` : math };
  });
  lines.push({
    label: locale === "en" ? "Composite total" : "Bileşik toplam",
    detail: `${row.total.toFixed(1)} / 100 (${row.quadrant})`,
  });
  return lines;
}

export function explainWhiteSpaceGap(
  startup: Startup,
  live: LocalMatch | null,
  locale: ExplainLocale,
): BreakdownLine[] {
  const studio = startup.ventureStudio;
  const similarity = live ? live.similarity : studio?.closestLocalSimilarity ?? 0;
  const gap = live ? live.gap : studio?.gapScore ?? Math.max(0, 1 - similarity);
  const rivalName = live?.startup?.displayName ?? studio?.closestLocalName ?? (locale === "en" ? "none" : "yok");
  const lines: BreakdownLine[] = [
    {
      label: locale === "en" ? "Nearest local rival" : "En yakın yerel rakip",
      detail: `${rivalName} (${(similarity * 100).toFixed(1)}% ${locale === "en" ? "text similarity" : "metin benzerliği"})`,
    },
    {
      label: locale === "en" ? "Inverse gap formula" : "Boşluk formülü",
      detail: `100% - ${(similarity * 100).toFixed(1)}% = ${(gap * 100).toFixed(1)}%`,
    },
  ];
  const rivals = studio?.topLocalRivals ?? [];
  if (rivals.length > 1) {
    const summary = rivals
      .slice(0, 3)
      .map((item) => `${item.displayName} ${(item.similarity * 100).toFixed(0)}%`)
      .join(" · ");
    lines.push({ label: locale === "en" ? "Top 3 local neighbors" : "İlk 3 yerel komşu", detail: summary });
  }
  return lines;
}

export function explainLocalizationFit(startup: Startup, locale: ExplainLocale): BreakdownLine[] {
  const studio = startup.ventureStudio;
  if (!studio) return [];
  const raw = studio.localizationFitScore;
  const software = studio.softwareFirst !== false;
  const b2g = studio.salesFriction === "Enterprise / B2G";
  const verticalBonus: Record<string, number> = {
    Cybersecurity: 0.06,
    "Industrial AI": 0.05,
    "Energy & Climate Tech": 0.03,
    "Defense/Dual-Use": 0,
  };
  const vBonus = verticalBonus[startup.vertical] ?? 0;

  if (locale === "en") {
    return [
      { label: "Delivery stack", detail: software ? "+0.14 software-first advantage" : "-0.20 hardware / field CapEx penalty" },
      { label: "Buyer cycle", detail: b2g ? "-0.08 public-sector / B2G friction" : "+0.00 commercial B2B cycle" },
      { label: "Vertical baseline", detail: `+${vBonus.toFixed(2)} (${startup.vertical})` },
      { label: "Localization fit (raw)", detail: `${(raw * 100).toFixed(1)}% (${raw.toFixed(2)} x 30 = +${roundPoints(raw * 30).toFixed(1)} pts)` },
    ];
  }

  const verticalTr: Record<string, string> = {
    Cybersecurity: "Siber Güvenlik",
    "Industrial AI": "Endüstriyel Yapay Zekâ",
    "Energy & Climate Tech": "Enerji ve İklim",
    "Defense/Dual-Use": "Savunma / Çift Kullanım",
  };
  return [
    { label: "Ürün yığını", detail: software ? "+0.14 yazılım öncelikli avantajı" : "-0.20 donanım / saha sermaye cezası" },
    { label: "Satış döngüsü", detail: b2g ? "-0.08 ağır kamu / B2G sürtünmesi" : "+0.00 ticari B2B döngüsü" },
    { label: "Dikey katsayısı", detail: `+${vBonus.toFixed(2)} (${verticalTr[startup.vertical] ?? startup.vertical})` },
    { label: "Yerelleştirme uyumu", detail: `%${(raw * 100).toFixed(1)} (${raw.toFixed(2)} x 30 = +${roundPoints(raw * 30).toFixed(1)} puan)` },
  ];
}

export function explainFounderFit(
  startup: Startup,
  fit: FounderFit,
  constraints: FounderConstraints,
  locale: ExplainLocale,
): BreakdownLine[] {
  const studio = startup.ventureStudio;
  if (!studio) return [];
  const gapRaw = fit.live.gap;
  const locRaw = studio.localizationFitScore;
  const slack = constraints.maxMvpWeeks - studio.estimatedMvpWeeks;
  const unscaledGap = gapRaw * 50;
  const unscaledLoc = locRaw * 30;
  const unscaledGtm =
    constraints.gtm === "tr-first"
      ? studio.salesFriction === "Enterprise / B2G"
        ? 0
        : 8
      : gapRaw >= 0.4
        ? 8
        : 2;
  const unscaledCap =
    constraints.capitalMode === "bootstrap"
      ? studio.bootstrapViable
        ? 12
        : 0
      : studio.fundingFit === "TUBITAK_BIGG"
        ? 12
        : studio.fundingFit === "PRE_SEED_VC"
          ? 6
          : studio.fundingFit === "BOOTSTRAP"
            ? 8
            : 4;
  const unscaledTime = slack >= 8 ? 8 : slack >= 0 ? 4 : 0;
  const skillFactor = fit.factors.find((item) => item.id === "skill");
  const unscaledSkill = skillFactor ? (skillFactor.raw > 0 ? 18 : 0) : 0;
  const rawSum = unscaledGap + unscaledLoc + unscaledGtm + unscaledCap + unscaledTime + unscaledSkill;
  const capped = rawSum > 100;

  const pts = (id: string) => fit.factors.find((item) => item.id === id)?.points ?? 0;

  if (locale === "en") {
    const gtmWhy =
      constraints.gtm === "tr-first"
        ? studio.salesFriction === "Enterprise / B2G"
          ? "TR-first penalized by Enterprise/B2G"
          : "TR-first + non-B2G commercial buyer"
        : gapRaw >= 0.4
          ? "TR-to-global + gap >= 40%"
          : "TR-to-global + crowded local space";
    const capWhy = `${constraints.capitalMode} mode vs ${studio.fundingFit ?? "unlisted"}`;
    const timeWhy = `max ${constraints.maxMvpWeeks}w - est. ${studio.estimatedMvpWeeks}w = ${slack}w slack`;
    const lines: BreakdownLine[] = [
      { label: "1. Regional gap (max 50)", detail: `${(gapRaw * 100).toFixed(0)}% x 50 -> +${pts("gap").toFixed(1)} pts` },
      { label: "2. Localization fit (max 30)", detail: `${(locRaw * 100).toFixed(0)}% x 30 -> +${pts("fit").toFixed(1)} pts (${studio.softwareFirst === false ? "hardware" : "software-first"})` },
      { label: "3. Go-to-market (max 8)", detail: `+${pts("gtm").toFixed(1)} pts (${gtmWhy})` },
      { label: "4. Capital mode (max 12)", detail: `+${pts("capital").toFixed(1)} pts (${capWhy})` },
      { label: "5. MVP slack (max 8)", detail: `+${pts("timeline").toFixed(1)} pts (${timeWhy})` },
    ];
    if (skillFactor) {
      lines.push({
        label: "6. Skill overlap (max 18)",
        detail: `+${pts("skill").toFixed(1)} pts (${(constraints.skills ?? []).join(", ")})`,
      });
    }
    if (capped) {
      lines.push({
        label: "100-pt cap scaling",
        detail: `Raw sum ${rawSum.toFixed(1)} scaled by ${(100 / rawSum).toFixed(2)}x to fit 100`,
      });
    }
    lines.push({ label: "Total fit score", detail: `${fit.total.toFixed(1)} / 100` });
    return lines;
  }

  const gtmWhyTr =
    constraints.gtm === "tr-first"
      ? studio.salesFriction === "Enterprise / B2G"
        ? "Önce TR + ağır Kurumsal/B2G döngüsü -> 0"
        : "Önce TR + B2G dışı ticari alıcı -> tam puan"
      : gapRaw >= 0.4
        ? "TR'den küresele + boşluk >= %40 -> tam puan"
        : "TR'den küresele + yerel benzerlik yüksek -> kısmi";
  const capWhyTr = `seçili: ${constraints.capitalMode} / ürün: ${studio.fundingFit ?? "belirtilmemiş"}`;
  const timeWhyTr = `maks ${constraints.maxMvpWeeks} hf - tahmini ${studio.estimatedMvpWeeks} hf = ${slack} hf pay`;
  const linesTr: BreakdownLine[] = [
    { label: "1. Bölgesel boşluk (maks 50)", detail: `%${(gapRaw * 100).toFixed(0)} x 50 -> +${pts("gap").toFixed(1)} puan` },
    { label: "2. Yerelleştirme uyumu (maks 30)", detail: `%${(locRaw * 100).toFixed(0)} x 30 -> +${pts("fit").toFixed(1)} puan (${studio.softwareFirst === false ? "donanım/saha" : "yazılım öncelikli"})` },
    { label: "3. Pazar stratejisi (maks 8)", detail: `+${pts("gtm").toFixed(1)} puan (${gtmWhyTr})` },
    { label: "4. Sermaye uyumu (maks 12)", detail: `+${pts("capital").toFixed(1)} puan (${capWhyTr})` },
    { label: "5. MVP süre payı (maks 8)", detail: `+${pts("timeline").toFixed(1)} puan (${timeWhyTr})` },
  ];
  if (skillFactor) {
    linesTr.push({
      label: "6. Yetkinlik uyumu (maks 18)",
      detail: `+${pts("skill").toFixed(1)} puan (${(constraints.skills ?? []).join(", ")})`,
    });
  }
  if (capped) {
    linesTr.push({
      label: "100 tavan ölçeklemesi",
      detail: `Ham toplam ${rawSum.toFixed(1)} > 100 olduğu için ${(100 / rawSum).toFixed(2)}x ile normalize edildi`,
    });
  }
  linesTr.push({ label: "Toplam uyum skoru", detail: `${fit.total.toFixed(1)} / 100` });
  return linesTr;
}

export function explainMvpWeeks(startup: Startup, locale: ExplainLocale): BreakdownLine[] {
  const studio = startup.ventureStudio;
  if (!studio) return [];
  const weeks = studio.estimatedMvpWeeks;
  const band = weeks <= 8 ? "4-8" : weeks <= 14 ? "8-14" : "16-24";
  if (locale === "en") {
    const tier =
      weeks <= 8
        ? "Narrow software/API tool band (4-8 weeks)"
        : weeks <= 14
          ? "Multi-module B2B platform/ERP workflow band (8-14 weeks)"
          : "Hardware, sensor, or field-integration band (16-24 weeks)";
    return [
      { label: "Estimated MVP", detail: `${weeks} weeks (band: ${band}w)` },
      { label: "Product tier", detail: tier },
      { label: "Sales motion", detail: studio.salesFriction },
    ];
  }
  const tierTr =
    weeks <= 8
      ? "Dar kapsamlı yazılım / API aracı bandı (4-8 hafta)"
      : weeks <= 14
        ? "Çok modüllü platform / iş akışı / ERP bandı (8-14 hafta)"
        : "Donanım, sensör veya saha entegrasyonu bandı (16-24 hafta)";
  const frictionTr: Record<string, string> = {
    "Low-Touch SME": "Düşük temas / KOBİ",
    "Mid-Market B2B": "Orta ölçek B2B",
    "Enterprise / B2G": "Kurumsal / B2G",
  };
  return [
    { label: "Tahmini ilk MVP", detail: `${weeks} hafta (bant: ${band} hf)` },
    { label: "Ürün karmaşıklığı", detail: tierTr },
    { label: "Satış sürtünmesi", detail: frictionTr[studio.salesFriction] ?? studio.salesFriction },
  ];
}

export function explainClusterDensity(cluster: ClusterItem, locale: ExplainLocale): BreakdownLine[] {
  const yc = cluster.ycCount ?? cluster.ycEuCount;
  const eu = cluster.euCount ?? 0;
  const tr = cluster.trCount;
  const total = Math.max(1, yc + eu + tr);
  const ratio = cluster.gapRatio ?? cluster.densityGap;
  const pct = (ratio * 100).toFixed(0);
  if (locale === "en") {
    const verdict =
      tr === 0 && yc + eu >= 2
        ? "Open local white-space (0 TR records)"
        : ratio > 0.35
          ? "Crowded in YC/EU, thin in TR"
          : ratio < 0
            ? "Dense local TR cluster"
            : "Balanced regional representation";
    return [
      { label: "Cluster members", detail: `YC ${yc} + EU ${eu} + TR ${tr} = ${total} companies` },
      { label: "Density gap formula", detail: `(${yc} + ${eu} - ${tr}) / ${total} = ${ratio.toFixed(2)} (${pct}%)` },
      { label: "Interpretation", detail: verdict },
    ];
  }
  const verdictTr =
    tr === 0 && yc + eu >= 2
      ? "Tam yerel boşluk (TR kaydı 0)"
      : ratio > 0.35
        ? "YC/AB tarafı yoğun, TR tarafı seyrek"
        : ratio < 0
          ? "TR tarafı yoğun yerel küme"
          : "Bölgeler arası dengeli dağılım";
  return [
    { label: "Küme dağılımı", detail: `YC ${yc} + AB ${eu} + TR ${tr} = ${total} şirket` },
    { label: "Yoğunluk farkı formülü", detail: `(${yc} + ${eu} - ${tr}) / ${total} = ${ratio.toFixed(2)} (%${pct})` },
    { label: "Okuma", detail: verdictTr },
  ];
}
