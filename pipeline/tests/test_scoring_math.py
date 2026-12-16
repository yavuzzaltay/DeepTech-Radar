import numpy as np
import pytest
from src.classify import classify_vertical, is_off_thesis, locate
from src.compute.market_map import cluster_labels
from src.compute.momentum import composite_momentum
from src.compute.similarity_and_overlap import (
    bounded_similarity,
    cosine_similarity,
    gap_score,
    overlap_status,
    similarity_variance,
)
from src.compute.venture_studio_profiler import (
    _delivery_phrase,
    _structured_copy,
    _structured_copy_en,
)
from src.enrich.concepts import extract_concepts
from src.verify.name_normalizer import normalize_company_name
from src.verify.page_extract import looks_like_incumbent, one_liner_from_text, strip_founder_clause
from src.verify.pii_guard import assert_no_pii, is_tckn, scrub_text
from src.verify.url_safety import UnsafeUrlError, assert_public_host


def test_cosine_bounds_and_identical_vectors() -> None:
    vector = np.array([0.2, 0.3, 0.4])
    assert cosine_similarity(vector, vector) == pytest.approx(1.0)
    opposite = cosine_similarity(np.array([1.0, 0.0]), np.array([-1.0, 0.0]))
    assert opposite == -1.0
    assert bounded_similarity(np.array([1.0, 0.0]), np.array([-1.0, 0.0])) == 0.0
    assert -1.0 <= cosine_similarity(np.array([1.0, 2.0]), np.array([0.2, -1.0])) <= 1.0


def test_overlap_thresholds() -> None:
    assert overlap_status(0.80, False) == "OVERLAP_RISK"
    assert overlap_status(0.91, True) == "OVERLAP_RISK"
    assert overlap_status(0.55, True) == "TECH_OR_CUSTOMER_SYNERGY"
    assert overlap_status(0.79, True) == "TECH_OR_CUSTOMER_SYNERGY"
    assert overlap_status(0.40, True) == "TECH_OR_CUSTOMER_SYNERGY"
    assert overlap_status(0.70, False) == "NEW_THESIS_EXPANSION"
    assert overlap_status(0.39, True) == "NEW_THESIS_EXPANSION"


def test_inverse_gap() -> None:
    assert gap_score(0.25) == 0.75
    assert gap_score(0.0) == 1.0
    assert gap_score(1.0) == 0.0
    assert gap_score(1.4) == 0.0
    assert gap_score(-0.2) == 1.0


def test_similarity_variance_detects_constant_embeddings() -> None:
    constant = np.ones((6, 4))
    assert similarity_variance(constant) == 0.0
    varied = np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.2, 0.8, 0.0, 0.0],
        ]
    )
    assert similarity_variance(varied) > 0


def test_pii_scrub_removes_contact_data() -> None:
    raw = "Contact founders@example.com or +90 532 000 00 00 and https://www.linkedin.com/in/someone"
    cleaned, hits = scrub_text(raw)
    assert hits >= 3
    assert "@" not in cleaned
    assert "linkedin.com/in" not in cleaned
    assert_no_pii(cleaned)


def test_display_names_drop_legal_suffixes() -> None:
    display, legal = normalize_company_name(
        "ARLEON BİLGİ İLETİŞİM SİBER GÜVENLİK YAZILIM TEKNOLOJİLERİ ARGE VE TİCARET LİMİTED ŞİRKETİ"
    )
    assert legal.startswith("ARLEON")
    assert "LİMİTED" not in display.upper()
    assert "SANAYİ" not in display.upper()
    assert display.startswith("Arleon")
    assert normalize_company_name("Tire Swing")[0] == "Tire Swing"
    assert normalize_company_name("M-Based")[0] == "M-Based"
    assert normalize_company_name("SKYTECH ROBOTIK ANONİM ŞİRKETİ")[0] == "Skytech Robotik"
    assert normalize_company_name("ONECLI TEKNOLOJİ ANONİM ŞİRKETİ")[0] == "Onecli"


def test_off_thesis_rejects_housing_products() -> None:
    assert is_off_thesis(
        "Tire Swing",
        "AI leasing for multifamily rentals",
        "Affordable housing leasing platform. A founder once led cybersecurity investigations.",
        ["Consumer", "Real Estate"],
    )
    assert not is_off_thesis(
        "Armorer Labs",
        "Runtime application security for cloud workloads",
        "Detects exploits in production services.",
        ["Cybersecurity", "B2B"],
    )


def test_fintech_cannot_enter_industrial_or_cyber() -> None:
    samples = [
        "Underwrite borrowers with a credit model for lenders",
        "Crypto wallet for consumer payments and trading",
        "Lending infrastructure that scores loan applications",
        "Kita underwrites borrowers for banks",
    ]
    for text in samples:
        assert classify_vertical(text) not in {"Industrial AI", "Cybersecurity"}
        assert is_off_thesis("Kita", text, text, ["fintech"])
    assert classify_vertical("Industrial computer vision for factory inspection", ["manufacturing"]) == "Industrial AI"


def test_legal_suffix_as_does_not_leak_into_display_name() -> None:
    display, _legal = normalize_company_name("SDT UZAY VE SAVUNMA TEKNOLOJİLERİ AŞ.")
    assert "Aş" not in display
    assert "AŞ" not in display
    spaced, _legal = normalize_company_name(
        "MOBİROB ARGE YAZILIM MÜH. MED. İML. DAN. PAZ. SAN. VE TİC. A. Ş."
    )
    assert spaced == "Mobirob"
    assert "A." not in spaced
    assert "Ş" not in spaced
    assert normalize_company_name("Başar Teknoloji")[0] == "Başar Teknoloji"
    assert normalize_company_name("Taşıt Sistemleri")[0] == "Taşıt Sistemleri"


def test_subsector_ics_does_not_match_robotics() -> None:
    from src.compute.market_map import _subsector

    english, _turkish = _subsector("Industrial AI", "robotics", [["robotics"]])
    assert "OT/ICS" not in english


def test_healthcare_and_games_are_off_thesis() -> None:
    assert is_off_thesis("Clinic App", "Hasta takip klinik yazılımı", "Hastane randevu sistemi", [])
    assert is_off_thesis("Game Co", "Oyun teknolojileri stüdyosu", "A mobile game studio", [])
    assert classify_vertical("quantum photonics for semiconductor inspection") == "Industrial AI"


def test_labs_farms_and_metaverse_cannot_borrow_a_technical_word() -> None:
    assert is_off_thesis("Kobay Deney Hayvanları", "laboratory animals", "A contract testing lab.", [])
    assert is_off_thesis("İndigo Tarım", "Gübre ve bitki besleme", "Tarım ürünleri.", [])
    assert is_off_thesis("Farmlabs", "From Satellite to Soil", "Precision agriculture for crops.", [])
    assert is_off_thesis("Metaverse", "VR marketing for brand events", "An event agency.", [])
    satellite = "From Satellite to Soil. Precision agriculture and fertilizer for crops."
    assert classify_vertical(satellite) is None
    assert classify_vertical("Kobay deney hayvanları laboratory robotics") is None
    assert classify_vertical("Metaverse VR marketing for industrial plants") is None
    climate = "Soil carbon sensor for smart grid energy storage and climate tech."
    assert not is_off_thesis("GridSoil", climate, climate, [])
    assert classify_vertical(climate) == "Energy & Climate Tech"
    mycelium = "M-Based develops next-generation biofabricated materials using mushroom mycelium, redefining sustainability in design and advanced materials."
    assert not is_off_thesis("M-Based", mycelium, mycelium, [])
    assert classify_vertical(mycelium) == "Energy & Climate Tech"


def test_robotics_does_not_receive_an_ics_concept() -> None:
    concepts = extract_concepts("Vibe Robotics builds robots for factories")
    assert "ot-ics" not in concepts
    assert "robotics" in concepts
    assert "ot-ics" in extract_concepts("SCADA and ICS security for operational technology plants")


def test_studio_prose_uses_phrases_not_slugs() -> None:
    angle, wedge, customers = _structured_copy(
        "Industrial AI", 8, True, ["erp-integration"], "Invicta", 0.62
    )
    blob = f"{angle} {wedge} {customers}"
    assert "urun-cekirdegi" not in blob
    assert "erp-integration" not in blob
    assert "ot-ics" not in blob
    assert "ERP entegrasyonu" in blob
    assert "API veya SDK" in blob
    english = " ".join(_structured_copy_en("Industrial AI", 8, True, ["robotics"], "Invicta", 0.4))
    assert "field device" in english
    assert "robotics" in english
    assert "urun-cekirdegi" not in english
    assert "ot-ics" not in english
    assert _delivery_phrase("ai-infrastructure", True, "en") == "API or SDK"
    assert _delivery_phrase("anomaly-detection", True, "en") == "SaaS workflow"
    assert _delivery_phrase("robotics", True, "en") == "field device"
    for char in english:
        assert char not in set("çğıöşüÇĞİÖŞÜıİ")


def test_momentum_stays_inside_the_legible_band() -> None:
    quiet = composite_momentum(github=0, grant=0, technical=0, team_size=None, stage=0.15, hiring=False)
    loud = composite_momentum(github=1, grant=1, technical=1, team_size=6, stage=0.92, hiring=True)
    assert 0.12 <= quiet <= 0.96
    assert 0.12 <= loud <= 0.96
    assert loud - quiet > 0.25


def test_incumbent_hosts_are_not_early_stage_candidates() -> None:
    assert looks_like_incumbent("Türk Havacılık ve Uzay Sanayii A.Ş TSKGV’nın bağlı ortaklığı ve SSB’nın iştirakidir.", "tusas.com")
    assert looks_like_incumbent("Cloud server catalog", "netas.com.tr")
    assert looks_like_incumbent("Global consulting catalog", "atos.ai")
    assert looks_like_incumbent("1998'den bu yana savunma yazılımı", "milsoft.com.tr")
    assert looks_like_incumbent("2003'ten bu yana endüstriyel sistemler", "anova.com.tr")
    assert looks_like_incumbent("21 Yıllık Deneyim ile entegrasyon", "m-d2.com.tr")
    assert looks_like_incumbent("Sistem entegrasyon kataloğu", "esensi.com.tr")
    assert looks_like_incumbent("25 years of experience in defense systems", "example.com")
    assert looks_like_incumbent("Public catalog", "www.havelsan.com.tr")
    assert not looks_like_incumbent("A startup building industrial inspection software.", "example.com")
    leaked = "ESEN Sistem Entegrasyon Ali Veli tarafından kurulmuştur. Radar yazılımı üretir."
    cleaned = strip_founder_clause(leaked)
    assert "tarafından kurulmuştur" not in cleaned
    assert "Ali Veli" not in cleaned
    assert "Radar" in cleaned


def test_tckn_checksum_and_block_private_hosts() -> None:
    assert is_tckn("10000000146")
    cleaned, hits = scrub_text("Ref 10000000146")
    assert hits == 1
    assert "10000000146" not in cleaned
    for host in ("127.0.0.1", "10.1.1.1", "192.168.0.5", "169.254.1.1", "localhost"):
        try:
            assert_public_host(host)
        except UnsafeUrlError:
            continue
        raise AssertionError(host)


def test_abbreviations_off_thesis_saas_locations_and_unique_clusters() -> None:
    line = one_liner_from_text("09.01.2017 Hidrosaf Yazılım Ltd. Şti. endüstriyel su ve enerji izleme yazılımı geliştirir.")
    assert "09.01.2017" not in line
    assert "endüstriyel su ve enerji" in line
    assert is_off_thesis("Tabula", "Autonomous Accounting Software", "Automated bookkeeping for SMEs.", [])
    assert is_off_thesis("throxy", "Vertical AI agents running B2B outbound on autopilot", "Cold email outbound.", [])
    assert is_off_thesis("Axiom", "No-code browser automation tool", "Scrape browser pages.", [])
    assert is_off_thesis("Molagri", "Resistance free pesticides", "Agrochemical crop protection.", [])
    assert locate("Toronto, ON, Canada", ["America / Canada"]) == ("Canada", "OTHER")
    assert locate("Cambridge, MA", ["United States of America", "America / Canada"]) == ("United States", "US")
    assert normalize_company_name("Super Powers Mobility (SPM")[0] == "Super Powers Mobility"
    assert normalize_company_name("RS KOMPOZİT SANAYİ VE TİCARET ANONİM ŞİRKETİ")[0] == "RS Kompozit"

    rng = np.random.default_rng(7)
    vecs = rng.normal(size=(24, 16))
    verticals = ["Energy & Climate Tech"] * 24
    roles = ["YC_REF"] * 12 + ["TR_CANDIDATE"] * 12
    tags = [["grid", "battery"]] * 24
    _assigned, clusters = cluster_labels(vecs, verticals, roles, tags)
    assert len({c["clusterLabelTr"] for c in clusters}) == len(clusters)
    assert len({c["clusterLabelEn"] for c in clusters}) == len(clusters)
    assert all((c["ycEuCount"] + c["trCount"]) >= 3 for c in clusters)
