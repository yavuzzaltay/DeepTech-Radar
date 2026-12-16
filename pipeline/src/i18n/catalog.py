"""Display labels for canonical English enums. Dataset values are not rewritten."""

from __future__ import annotations

Locale = str

VERTICALS: dict[str, dict[str, str]] = {
    "Cybersecurity": {"tr": "Siber Güvenlik", "en": "Cybersecurity"},
    "Defense/Dual-Use": {"tr": "Savunma / Çift Kullanım", "en": "Defense / dual-use"},
    "Energy & Climate Tech": {"tr": "Enerji ve İklim", "en": "Energy and climate"},
    "Industrial AI": {"tr": "Endüstriyel Yapay Zekâ", "en": "Industrial AI"},
}

COUNTRIES: dict[str, dict[str, str]] = {
    "Turkey": {"tr": "Türkiye", "en": "Turkey"},
    "United Kingdom": {"tr": "Birleşik Krallık", "en": "United Kingdom"},
    "Germany": {"tr": "Almanya", "en": "Germany"},
    "France": {"tr": "Fransa", "en": "France"},
    "Netherlands": {"tr": "Hollanda", "en": "Netherlands"},
    "Switzerland": {"tr": "İsviçre", "en": "Switzerland"},
    "Austria": {"tr": "Avusturya", "en": "Austria"},
    "Ireland": {"tr": "İrlanda", "en": "Ireland"},
    "Bulgaria": {"tr": "Bulgaristan", "en": "Bulgaria"},
    "Cyprus": {"tr": "Kıbrıs", "en": "Cyprus"},
    "Canada": {"tr": "Kanada", "en": "Canada"},
    "India": {"tr": "Hindistan", "en": "India"},
    "Singapore": {"tr": "Singapur", "en": "Singapore"},
    "Australia": {"tr": "Avustralya", "en": "Australia"},
    "Japan": {"tr": "Japonya", "en": "Japan"},
    "Israel": {"tr": "İsrail", "en": "Israel"},
    "South Korea": {"tr": "Güney Kore", "en": "South Korea"},
    "Brazil": {"tr": "Brezilya", "en": "Brazil"},
    "United States": {"tr": "Amerika Birleşik Devletleri", "en": "United States"},
    "Unknown": {"tr": "Bilinmiyor", "en": "Unknown"},
}

PORTFOLIO: dict[str, dict[str, str]] = {
    "OVERLAP_RISK": {"tr": "ÇAKIŞMA RİSKİ", "en": "OVERLAP RISK"},
    "ECOSYSTEM_SYNERGY": {"tr": "SİNERJİ", "en": "SYNERGY"},
    "TECH_OR_CUSTOMER_SYNERGY": {"tr": "TEKNOLOJİ SİNERJİSİ", "en": "TECH SYNERGY"},
    "NEUTRAL": {"tr": "YENİ TEZ", "en": "NEW THESIS"},
    "NEW_THESIS_EXPANSION": {"tr": "YENİ TEZ", "en": "NEW THESIS"},
    "CLEAR": {"tr": "UYGUN", "en": "CLEAR"},
}

QUADRANTS: dict[str, dict[str, str]] = {
    "FAST-TRACK": {"tr": "ÖNCELİKLİ", "en": "FAST-TRACK"},
    "WATCHLIST": {"tr": "İZLEME", "en": "WATCHLIST"},
    "OUTLIER": {"tr": "AYKIRI FIRSAT", "en": "OUTLIER"},
    "PASS": {"tr": "ELE", "en": "PASS"},
}

GAP_REASONS: dict[str, dict[str, str]] = {
    "Untapped Opportunity": {"tr": "Keşfedilmemiş Fırsat", "en": "Untapped opportunity"},
    "Data/Integration Barrier": {"tr": "Veri / Entegrasyon Engeli", "en": "Data / integration barrier"},
    "Heavy B2G/Enterprise Cycle": {"tr": "Ağır Kamu / Kurumsal Döngü", "en": "Heavy public-sector cycle"},
    "High CapEx Hardware": {"tr": "Yüksek Sermayeli Donanım", "en": "High CapEx hardware"},
}

SALES_FRICTION: dict[str, dict[str, str]] = {
    "Low-Touch SME": {"tr": "Düşük temas / KOBİ", "en": "Low-touch SME"},
    "Mid-Market B2B": {"tr": "Orta ölçek B2B", "en": "Mid-market B2B"},
    "Enterprise / B2G": {"tr": "Kurumsal / B2G", "en": "Enterprise / B2G"},
}

CAPITAL: dict[str, dict[str, str]] = {
    "bootstrap": {"tr": "Düşük bütçe / Bootstrap", "en": "Low budget / bootstrap"},
    "grant": {"tr": "TÜBİTAK BİGG / hibe", "en": "TUBITAK BIGG grant"},
    "preseed": {"tr": "Pre-Seed yatırım", "en": "Pre-Seed round"},
}

GTM: dict[str, dict[str, str]] = {
    "tr-first": {"tr": "Önce Türkiye yerelleştirmesi", "en": "Turkey-first localization"},
    "tr-to-global": {
        "tr": "Türkiye'de kur, AB ve küreselde sat",
        "en": "Build in Turkey, sell in the EU and globally",
    },
}


def translate(locale: Locale, table: dict[str, dict[str, str]], key: str) -> str:
    entry = table.get(key)
    if entry is None:
        return key
    return entry.get(locale, key)
