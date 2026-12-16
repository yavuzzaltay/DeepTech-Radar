import type { Startup } from "@/domain/schema";
import type { Locale } from "@/i18n/types";

const FALLBACK_TR = "Kamuya açık ürün cümlesi kısa.";

export interface StudioProse {
  problem: string;
  angle: string;
  wedge: string;
  customers: string;
  grant: string;
}

export interface LiveRivalOverride {
  rivalName?: string | null;
  similarity?: number;
}

export function studioProse(locale: Locale, startup: Startup, live?: LiveRivalOverride): StudioProse | null {
  const studio = startup.ventureStudio;
  if (!studio) return null;
  const problem = studio.problemSummary || startup.oneLiner;
  if (studio.copySource === "llm") {
    return {
      problem: problem === FALLBACK_TR && locale === "en" ? "The public product sentence is short." : problem || "",
      angle: (locale === "en" ? studio.whyGapRationale?.en || studio.localizationAngle : studio.localizationAngle) || "",
      wedge: (locale === "en" ? studio.wedgeMvpScope?.en || studio.wedgeMvp : studio.wedgeMvp) || "",
      customers: (locale === "en" ? studio.firstTenCustomersPlaybook?.en || studio.firstTenCustomers : studio.firstTenCustomers) || "",
      grant: studio.grantEligibility,
    };
  }
  const tags = heuristicTags(locale, startup, live);
  return {
    problem: problem === FALLBACK_TR && locale === "en" ? "The public product sentence is short." : problem || "",
    angle: tags.angle,
    wedge: tags.wedge,
    customers: tags.customers,
    grant: grantLine(locale, startup.displayName, grantAligned(studio.grantEligibility)),
  };
}

function weekBand(weeks: number): string {
  if (weeks <= 8) return "4-8";
  if (weeks <= 14) return "8-14";
  return "16-24";
}

function heuristicTags(locale: Locale, startup: Startup, live?: LiveRivalOverride): { angle: string; wedge: string; customers: string } {
  const studio = startup.ventureStudio;
  const weeks = studio?.estimatedMvpWeeks ?? 8;
  const softwareFirst = studio?.softwareFirst !== false;
  const vertical = startup.vertical;
  const conceptKey = startup.concepts?.[0] ?? "";
  const concept = conceptPhrase(conceptKey, locale);
  const delivery = deliveryPhrase(conceptKey, softwareFirst, locale);
  const resolvedRival = live?.rivalName !== undefined ? live.rivalName : studio?.closestLocalName;
  const resolvedSim = live?.similarity !== undefined ? live.similarity : studio?.closestLocalSimilarity ?? 0;
  const rival = resolvedRival || (locale === "en" ? "local record" : "yerel kayıt");
  const pct = Math.round(resolvedSim * 100);
  const band = weekBand(weeks);
  if (locale === "en") {
    const levers: Record<string, string> = {
      Cybersecurity: "Leverage: KVKK / NIS2 / AI Act",
      "Defense/Dual-Use": "Leverage: domestic integrator pilot",
      "Energy & Climate Tech": "Leverage: grid data and tariffs",
    };
    const channels: Record<string, string> = {
      Cybersecurity: "Buyer channel: bank SOC teams and software security leads.",
      "Defense/Dual-Use": "Buyer channel: domestic integrator pilot desks.",
      "Energy & Climate Tech": "Buyer channel: grid operators and industrial energy pilots.",
    };
    return {
      angle: `${levers[vertical] ?? "Leverage: one production-line integration"}. Focus: ${concept}. Nearest local record ${rival} at ${pct}%.`,
      wedge: `Suggested start: one module of the ${delivery}. Estimated MVP: ${band} weeks. Divergence from ${rival}: ${concept}.`,
      customers: `${channels[vertical] ?? "Buyer channel: operations managers at mid-sized plants."} They want ${concept} as a ${delivery}, unlike ${rival}.`,
    };
  }
  const levers: Record<string, string> = {
    Cybersecurity: "Hedef kaldıraç: KVKK / NIS2 / AI Act",
    "Defense/Dual-Use": "Hedef kaldıraç: yerli entegratör pilotu",
    "Energy & Climate Tech": "Hedef kaldıraç: şebeke verisi ve tarife",
  };
  const channels: Record<string, string> = {
    Cybersecurity: "Alıcı kanalı: banka SOC ve yazılım güvenlik ekipleri.",
    "Defense/Dual-Use": "Alıcı kanalı: yerli entegratör pilot masaları.",
    "Energy & Climate Tech": "Alıcı kanalı: şebeke operatörü ve sanayi enerji pilotu.",
  };
  return {
    angle: `${levers[vertical] ?? "Hedef kaldıraç: tek hat entegrasyonu"}. Odak: ${concept}. En yakın yerel kayıt ${rival}, benzerlik %${pct}.`,
    wedge: `Önerilen başlangıç: ${delivery} için tek modül. Tahmini MVP: ${band} hafta. ${rival} ile ayrışan parça: ${concept}.`,
    customers: `${channels[vertical] ?? "Alıcı kanalı: orta ölçekli tesis operasyon müdürleri."} ${concept} için ${delivery} isteyen, ${rival} müşterisine yakın ekipler.`,
  };
}

export function conceptPhrase(concept: string, locale: Locale): string {
  const phrases: Record<string, [string, string]> = {
    "edge-inference": ["uçta çıkarım", "on-device inference"],
    "anomaly-detection": ["anomali tespiti", "anomaly detection"],
    "zero-trust": ["sıfır güven", "zero trust"],
    "ot-ics": ["operasyonel teknoloji güvenliği", "operational technology security"],
    "cloud-security": ["bulut güvenliği", "cloud security"],
    identity: ["kimlik doğrulama", "identity"],
    cryptography: ["kriptografi", "cryptography"],
    "ai-security": ["yapay zekâ güvenliği", "AI runtime security"],
    "drone-autonomy": ["otonom uçuş", "autonomous flight"],
    "electronic-warfare": ["aviyonik ve elektronik harp", "avionics and electronic warfare"],
    "space-satcom": ["uydu ve RF sistemleri", "satellite and RF systems"],
    "radar-sensing": ["radar ve lidar", "radar and lidar"],
    "grid-optimization": ["şebeke optimizasyonu", "grid optimization"],
    "battery-storage": ["batarya depolama", "battery storage"],
    "solar-hydrogen": ["güneş, rüzgâr ve hidrojen", "solar, wind, and hydrogen"],
    "climate-materials": ["iklim malzemeleri", "climate materials"],
    "industrial-vision": ["endüstriyel görüntü", "industrial vision"],
    robotics: ["robotik", "robotics"],
    "digital-twin": ["dijital ikiz ve simülasyon", "digital twin and simulation"],
    "embedded-silicon": ["gömülü sistem ve yarı iletken", "embedded systems and silicon"],
    "predictive-maintenance": ["kestirimci bakım", "predictive maintenance"],
    "ai-infrastructure": ["model servisi", "model serving"],
    "erp-integration": ["ERP entegrasyonu", "ERP integration"],
    "grant-rd": ["Ar-Ge hibesi", "R&D grant"],
  };
  const pair = phrases[concept];
  if (!pair) return locale === "en" ? "core product" : "çekirdek ürün";
  return locale === "en" ? pair[1] : pair[0];
}

function deliveryPhrase(concept: string, softwareFirst: boolean, locale: Locale): string {
  const hardware =
    !softwareFirst ||
    [
      "drone-autonomy",
      "radar-sensing",
      "robotics",
      "battery-storage",
      "electronic-warfare",
      "space-satcom",
      "embedded-silicon",
    ].includes(concept);
  const api = ["ai-infrastructure", "erp-integration", "edge-inference", "cryptography", "ai-security"].includes(concept);
  if (locale === "en") return hardware ? "field device" : api ? "API or SDK" : "SaaS workflow";
  return hardware ? "saha cihazı" : api ? "API veya SDK" : "SaaS iş akışı";
}

function grantLine(locale: Locale, name: string, aligned: boolean): string {
  if (locale === "en") {
    return aligned
      ? `${name} looks aligned with a first-pass TUBITAK 1812 BIGG screen. This is not an eligibility decision.`
      : `${name} looks weak on a first-pass TUBITAK 1812 BIGG screen. This is not an eligibility decision.`;
  }
  return aligned
    ? `${name} için TÜBİTAK 1812 BİGG ön elemesi uyumlu görünür. Bu bir karar değildir.`
    : `${name} için TÜBİTAK 1812 BİGG ön elemesi zayıf. Bu bir karar değildir.`;
}

export function grantAligned(value: string | undefined): boolean {
  return Boolean(value?.toLocaleLowerCase("tr-TR").includes("uyumlu"));
}
