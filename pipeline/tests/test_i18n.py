from src.i18n.catalog import (
    CAPITAL,
    COUNTRIES,
    GAP_REASONS,
    PORTFOLIO,
    QUADRANTS,
    SALES_FRICTION,
    VERTICALS,
    translate,
)
from src.i18n.studio_copy import en_channel, en_grant

_TURKISH_LETTERS = set("çğıöşüÇĞİÖŞÜıİ")


def test_required_display_labels() -> None:
    assert translate("tr", COUNTRIES, "United Kingdom") == "Birleşik Krallık"
    assert translate("tr", COUNTRIES, "Germany") == "Almanya"
    assert translate("tr", COUNTRIES, "France") == "Fransa"
    assert translate("tr", VERTICALS, "Cybersecurity") == "Siber Güvenlik"
    assert translate("tr", VERTICALS, "Industrial AI") == "Endüstriyel Yapay Zekâ"
    assert translate("tr", VERTICALS, "Energy & Climate Tech") == "Enerji ve İklim"
    assert translate("tr", VERTICALS, "Defense/Dual-Use") == "Savunma / Çift Kullanım"
    assert translate("tr", GAP_REASONS, "Untapped Opportunity") == "Keşfedilmemiş Fırsat"
    assert translate("tr", GAP_REASONS, "Data/Integration Barrier") == "Veri / Entegrasyon Engeli"
    assert translate("tr", PORTFOLIO, "OVERLAP_RISK") == "ÇAKIŞMA RİSKİ"
    assert translate("tr", PORTFOLIO, "ECOSYSTEM_SYNERGY") == "SİNERJİ"
    assert translate("tr", PORTFOLIO, "CLEAR") == "UYGUN"
    assert translate("tr", QUADRANTS, "FAST-TRACK") == "ÖNCELİKLİ"
    assert translate("tr", QUADRANTS, "WATCHLIST") == "İZLEME"
    assert translate("tr", QUADRANTS, "OUTLIER") == "AYKIRI FIRSAT"
    assert translate("tr", QUADRANTS, "PASS") == "ELE"
    assert translate("en", SALES_FRICTION, "Low-Touch SME") == "Low-touch SME"
    assert translate("en", CAPITAL, "preseed") == "Pre-Seed round"


def test_webpage_signals_and_concepts() -> None:
    from src.enrich.concepts import extract_concepts, shared_concepts
    from src.enrich.webpage_signal_extractor import extract_webpage_signals

    html = '<a href="/docs">Docs</a><a href="/pricing">Pricing</a> ISO 27001 and KVKK'
    signals = extract_webpage_signals(html, "https://example.com")
    assert signals["hasTechnicalDocs"] is True
    assert signals["hasPricingOrSelfServe"] is True
    assert "ISO 27001" in signals["complianceAndGrantBadges"]
    assert signals["evidenceSignals"][0]["sourceUrl"] == "https://example.com"
    left = extract_concepts("edge inference for anomaly detection")
    right = extract_concepts("anomaly detection on a drone")
    assert "anomaly-detection" in shared_concepts(left, right)


def test_english_catalog_has_no_turkish_letters() -> None:
    tables = (VERTICALS, COUNTRIES, PORTFOLIO, QUADRANTS, GAP_REASONS, SALES_FRICTION, CAPITAL)
    for table in tables:
        for entry in table.values():
            for char in entry["en"]:
                assert char not in _TURKISH_LETTERS
    for sentence in (
        en_channel("Industrial AI", "Low-Touch SME"),
        en_grant("Example", hardware=False),
        en_grant("Example", hardware=True),
    ):
        for char in sentence:
            assert char not in _TURKISH_LETTERS
