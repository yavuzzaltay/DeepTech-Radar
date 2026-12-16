import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import {
  translateCapitalMode,
  translateCountry,
  translateGapReason,
  translateGtmMode,
  translatePortfolioStatus,
  translateQuadrant,
  translateSalesFriction,
  translateVertical,
} from "@/i18n/mappers";
import type { TranslationDictionary } from "@/i18n/types";

const turkishLetters = /[çğıöşüÇĞİÖŞÜıİ]/u;

function walk(value: unknown, visit: (text: string) => void): void {
  if (typeof value === "string") {
    visit(value);
    return;
  }
  if (typeof value === "function") {
    const attempts = [
      () => value("Alpha", "Beta"),
      () => value({ semantic: 1, grant: 1, momentum: 1, founder: 1, stage: 1 }),
    ];
    for (const attempt of attempts) {
      try {
        const sample = attempt() as unknown;
        if (typeof sample === "string") visit(sample);
        return;
      } catch {
        /* try the next sample shape */
      }
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const nested of Object.values(value)) walk(nested, visit);
  }
}

describe("locale mappers", () => {
  it("translates the canonical enums into Turkish", () => {
    expect(translateCountry("tr", "United Kingdom")).toBe("Birleşik Krallık");
    expect(translateCountry("tr", "Germany")).toBe("Almanya");
    expect(translateCountry("tr", "France")).toBe("Fransa");
    expect(translateVertical("tr", "Cybersecurity")).toBe("Siber Güvenlik");
    expect(translateVertical("tr", "Industrial AI")).toBe("Endüstriyel Yapay Zekâ");
    expect(translateVertical("tr", "Energy & Climate Tech")).toBe("Enerji ve İklim");
    expect(translateVertical("tr", "Defense/Dual-Use")).toBe("Savunma / Çift Kullanım");
    expect(translateGapReason("tr", "Untapped Opportunity")).toBe("Keşfedilmemiş Fırsat");
    expect(translateGapReason("tr", "Data/Integration Barrier")).toBe("Veri / Entegrasyon Engeli");
    expect(translatePortfolioStatus("tr", "OVERLAP_RISK")).toBe("ÇAKIŞMA RİSKİ");
    expect(translatePortfolioStatus("tr", "ECOSYSTEM_SYNERGY")).toBe("SİNERJİ");
    expect(translatePortfolioStatus("tr", "TECH_OR_CUSTOMER_SYNERGY")).toBe("TEKNOLOJİ SİNERJİSİ");
    expect(translatePortfolioStatus("tr", "NEW_THESIS_EXPANSION")).toBe("YENİ TEZ");
    expect(translateQuadrant("tr", "FAST-TRACK")).toBe("ÖNCELİKLİ");
    expect(translateQuadrant("tr", "WATCHLIST")).toBe("İZLEME");
    expect(translateQuadrant("tr", "OUTLIER")).toBe("AYKIRI FIRSAT");
    expect(translateQuadrant("tr", "PASS")).toBe("ELE");
    expect(translateSalesFriction("tr", "Low-Touch SME")).toBe("Düşük temas / KOBİ");
    expect(translateCapitalMode("tr", "preseed")).toBe("Pre-Seed yatırım");
    expect(translateGtmMode("en", "tr-to-global")).toBe("Build in Turkey, sell in the EU and globally");
  });

  it("keeps English copy free of Turkish letters", () => {
    const leaks: string[] = [];
    walk(en satisfies TranslationDictionary, (text) => {
      if (turkishLetters.test(text)) leaks.push(text);
    });
    expect(leaks).toEqual([]);
  });
});
