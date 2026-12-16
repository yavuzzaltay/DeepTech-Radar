import type { ScoreFactor, Startup, VentureStudio } from "@/domain/schema";
import { closestLocal, type LocalMatch } from "@/domain/gap";
import { roundPoints } from "@/domain/math";

export type CapitalMode = "bootstrap" | "grant" | "preseed";
export type Gtm = "tr-first" | "tr-to-global";
export type SalesFriction = VentureStudio["salesFriction"];
export type FounderSkill = "ai-data" | "cyber-systems" | "fullstack-b2b" | "energy-climate" | "hardware-embedded";

export const founderSkills: FounderSkill[] = ["ai-data", "cyber-systems", "fullstack-b2b", "energy-climate", "hardware-embedded"];

export interface FounderConstraints {
  capitalMode: CapitalMode;
  maxMvpWeeks: number;
  maxSalesFriction: SalesFriction;
  gtm: Gtm;
  softwareOnly: boolean;
  skills?: FounderSkill[];
}

export interface FounderFit {
  total: number;
  factors: ScoreFactor[];
  live: LocalMatch;
}

const frictionRank: Record<SalesFriction, number> = {
  "Low-Touch SME": 0,
  "Mid-Market B2B": 1,
  "Enterprise / B2G": 2,
};

export const defaultFounderConstraints: FounderConstraints = {
  capitalMode: "grant",
  maxMvpWeeks: 16,
  maxSalesFriction: "Mid-Market B2B",
  gtm: "tr-first",
  softwareOnly: false,
  skills: [],
};

const skillVertical: Record<FounderSkill, readonly string[]> = {
  "ai-data": ["Industrial AI"],
  "cyber-systems": ["Cybersecurity"],
  "fullstack-b2b": ["Cybersecurity", "Industrial AI"],
  "energy-climate": ["Energy & Climate Tech"],
  "hardware-embedded": ["Defense/Dual-Use", "Industrial AI", "Energy & Climate Tech"],
};

function skillOverlap(startup: Startup, skills: FounderSkill[]): number {
  if (skills.length === 0) return 0;
  const matched = skills.some((skill) => {
    if (skill === "hardware-embedded" && startup.ventureStudio?.softwareFirst === false) return true;
    if (skill === "fullstack-b2b" && startup.ventureStudio?.softwareFirst) return true;
    return skillVertical[skill].includes(startup.vertical);
  });
  return matched ? 18 : 0;
}

export function passesFounderConstraints(profile: VentureStudio, constraints: FounderConstraints): boolean {
  if (constraints.capitalMode === "bootstrap" && !profile.bootstrapViable) return false;
  if (constraints.softwareOnly && profile.softwareFirst === false) return false;
  if (profile.estimatedMvpWeeks > constraints.maxMvpWeeks) return false;
  return frictionRank[profile.salesFriction] <= frictionRank[constraints.maxSalesFriction];
}

export function FounderFitScoringStrategy(
  startup: Startup,
  locals: Startup[],
  constraints: FounderConstraints,
): FounderFit | null {
  const profile = startup.ventureStudio;
  if (!profile || !passesFounderConstraints(profile, constraints)) return null;
  const skills = constraints.skills ?? [];
  const live = closestLocal(startup, locals);
  const gapPoints = live.gap * 50;
  const localizationPoints = profile.localizationFitScore * 30;
  const gtmPoints =
    constraints.gtm === "tr-first"
      ? profile.salesFriction === "Enterprise / B2G"
        ? 0
        : 8
      : live.gap >= 0.4
        ? 8
        : 2;
  const capitalPoints =
    constraints.capitalMode === "bootstrap"
      ? profile.bootstrapViable
        ? 12
        : 0
      : profile.fundingFit === "TUBITAK_BIGG"
        ? 12
        : profile.fundingFit === "PRE_SEED_VC"
          ? 6
          : profile.fundingFit === "BOOTSTRAP"
            ? 8
            : 4;
  const slack = constraints.maxMvpWeeks - profile.estimatedMvpWeeks;
  const timelinePoints = slack >= 8 ? 8 : slack >= 0 ? 4 : 0;
  const skillPoints = skillOverlap(startup, skills);
  const parts = [
    { id: "gap", label: "gap", raw: live.gap, weight: 0, points: gapPoints },
    { id: "fit", label: "fit", raw: profile.localizationFitScore, weight: 0, points: localizationPoints },
    { id: "gtm", label: "gtm", raw: gtmPoints / 8, weight: 0, points: gtmPoints },
    { id: "capital", label: "capital", raw: capitalPoints / 10, weight: 0, points: capitalPoints },
    { id: "timeline", label: "timeline", raw: timelinePoints / 8, weight: 0, points: timelinePoints },
  ];
  if (skills.length > 0) {
    parts.push({ id: "skill", label: "skill", raw: skillPoints / 18, weight: 0, points: skillPoints });
  }
  let rawTotal = parts.reduce((sum, part) => sum + part.points, 0);
  if (rawTotal > 100) {
    const scale = 100 / rawTotal;
    for (const part of parts) part.points *= scale;
    rawTotal = parts.reduce((sum, part) => sum + part.points, 0);
  }
  const factors: ScoreFactor[] = parts.map((part) => ({ ...part, points: roundPoints(part.points) }));
  const total = roundPoints(factors.reduce((sum, part) => sum + part.points, 0));
  return { total, factors, live };
}

export function fitBuckets(fit: FounderFit): { gap: number; localization: number; budget: number; skill: number | null; total: number } {
  const points = (id: string) => fit.factors.find((factor) => factor.id === id)?.points ?? 0;
  const skillFactor = fit.factors.find((factor) => factor.id === "skill");
  const gap = points("gap");
  const localization = points("fit");
  const skill = skillFactor ? skillFactor.points : null;
  const budget = roundPoints(points("gtm") + points("capital") + points("timeline"));
  const drift = roundPoints(fit.total - (gap + localization + budget + (skill ?? 0)));
  return {
    gap,
    localization,
    budget: roundPoints(budget + drift),
    skill,
    total: fit.total,
  };
}
