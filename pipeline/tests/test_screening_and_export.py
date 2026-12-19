import json
from pathlib import Path

from src.compute.export import write_dataset
from src.enrich.screening import screening_pack
from src.models import (
    ClusterRecord,
    Coordinates,
    Signals,
    SourceAudit,
    StartupRecord,
)

_TURKISH_LETTERS = set("çğıöşüÇĞİÖŞÜıİ")


def test_screening_pack_flags_missing_proof_high_gap_and_hardware_cost() -> None:
    flags, questions = screening_pack(
        name="FieldBot",
        vertical="Industrial AI",
        has_docs=False,
        has_github=False,
        has_grant=False,
        software_first=False,
        gap_ratio=0.6,
    )
    assert len(flags) == 3
    assert any("GitHub" in flag["en"] for flag in flags)
    assert any("European side" in flag["en"] for flag in flags)
    assert any("Hardware" in flag["en"] for flag in flags)
    assert len(questions) == 5
    assert "customer artifact" in questions[1]["en"]

    for item in [*flags, *questions]:
        assert item["tr"].strip()
        assert item["en"].strip()
        assert not any(char in _TURKISH_LETTERS for char in item["en"])


def test_screening_pack_returns_clean_fallback_when_signals_are_present() -> None:
    flags, questions = screening_pack(
        name="VerifiedSoft",
        vertical="Cybersecurity",
        has_docs=True,
        has_github=True,
        has_grant=True,
        software_first=True,
        gap_ratio=0.1,
    )
    assert len(flags) == 1
    assert "no hard gap" in flags[0]["en"]
    assert "repository version" in questions[1]["en"]


def test_write_dataset_exports_valid_json_and_audit_report(tmp_path: Path) -> None:
    startup = StartupRecord(
        id="tr-test-1",
        name="AnatoliaSec",
        displayName="AnatoliaSec",
        legalName="ANATOLIASEC YAZILIM A.S.",
        role="TR_CANDIDATE",
        website="https://anatoliasec.example.com",
        domain="anatoliasec.example.com",
        country="Turkey",
        region="TR",
        vertical="Cybersecurity",
        tags=["cybersecurity"],
        oneLiner="Runtime security for industrial networks",
        description="Runtime security for industrial networks with public documentation.",
        sourceName="Fixture Directory",
        sourceUrl="https://directory.example.com/list",
        fetchedAt="2026-01-01T00:00:00+00:00",
        verifiedAt="2026-01-01T00:00:00+00:00",
        httpStatus=200,
        signals=Signals(
            grantTraction=0.5,
            githubMomentum=0.3,
            momentum=0.55,
            founderDepth=0.4,
            stageFit=0.7,
        ),
        coordinates=Coordinates(x=42.5, y=61.0),
        clusterId="c1",
        embedding=[0.1] * 384,
    )
    cluster = ClusterRecord(
        id="c1",
        label="Zero Trust",
        vertical="Cybersecurity",
        ycEuCount=2,
        trCount=1,
        densityGap=0.33,
        clusterLabelTr="Sıfır Güven",
        clusterLabelEn="Zero Trust",
    )
    source = SourceAudit(
        name="Fixture Directory",
        url="https://directory.example.com/list",
        fetchedAt="2026-01-01T00:00:00+00:00",
        httpStatus=200,
        recordCount=1,
    )

    dataset_path = tmp_path / "dataset.json"
    audit_path = tmp_path / "audit_report.md"

    result = write_dataset(
        startups=[startup],
        clusters=[cluster],
        sources=[source],
        dataset_path=dataset_path,
        audit_path=audit_path,
        dropped=[("OffThesis Co", "off.example.com", "off_thesis")],
        notes=["All fixtures loaded cleanly"],
        pii_hits=2,
    )

    assert result.meta.counts["total"] == 1
    assert result.meta.counts["TR_CANDIDATE"] == 1
    assert dataset_path.exists()
    assert not dataset_path.with_suffix(".json.tmp").exists()

    written = json.loads(dataset_path.read_text(encoding="utf-8"))
    assert len(written["startups"]) == 1
    assert written["startups"][0]["domain"] == "anatoliasec.example.com"

    audit_text = audit_path.read_text(encoding="utf-8")
    assert "PII tokens stripped during prepare: `2`" in audit_text
    assert "off_thesis: 1" in audit_text
    assert "All fixtures loaded cleanly" in audit_text
