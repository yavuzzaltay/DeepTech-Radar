import asyncio
import json
from pathlib import Path
from urllib.parse import quote

import httpx
from src.ingest.eu_deeptech_connector import (
    _QUERIES,
    EuDeeptechConnector,
    _row_from_detail,
    parse_cordis_projects,
)
from src.ingest.metu70_connector import parse_metu_portfolio
from src.ingest.tr_deeptech_connector import (
    TrDeeptechConnector,
    parse_external_directory_links,
    parse_teknokent_companies,
)
from src.ingest.yc_connector import parse_yc_company, select_yc_records

FIXTURES = Path(__file__).parent / "fixtures"


def test_yc_parser_reads_public_api_shape() -> None:
    payload = json.loads((FIXTURES / "yc_sample.json").read_text(encoding="utf-8"))
    parsed = parse_yc_company(payload[0], "2026-01-01T00:00:00+00:00")
    assert parsed is not None
    assert parsed.name == "Egress Health"
    assert parsed.website == "https://tryegress.com"
    assert parsed.batch == "W25"
    assert parsed.team_size == 2
    assert parsed.region == "US"
    assert parsed.role == "YC_REF"
    assert parsed.source_url.endswith("/egress-health")
    selected = select_yc_records([parsed])
    assert selected == []


def test_metu_parser_keeps_portfolio_card_and_drops_social_links() -> None:
    html = (FIXTURES / "metu_portfolio.html").read_text(encoding="utf-8")
    records = parse_metu_portfolio(html, "https://www.odtu70.vc/en/portfolio", "2026-01-01T00:00:00+00:00")
    assert len(records) == 2
    assert records[0].name == "M-Based"
    assert records[1].website == "https://second.example/"
    assert records[0].website == "https://www.m-based.com/"
    assert records[0].role == "METU70_PORTFOLIO"
    assert "mycelium" in records[0].description
    assert "team@metu.vc" not in records[0].description


def test_teknokent_parser_prefers_vertical_names() -> None:
    payload = json.loads((FIXTURES / "teknokent_companies.json").read_text(encoding="utf-8"))
    records = parse_teknokent_companies(payload, "2026-01-01T00:00:00+00:00", limit=10)
    names = [record.name for record in records]
    assert names[0].startswith("Arleon") or "CYBER" in names[0].upper() or "Siber" in names[0]
    assert all(record.role == "TR_CANDIDATE" for record in records)
    assert all(record.country == "Turkey" for record in records)


def test_cordis_requires_a_real_homepage() -> None:
    empty = parse_cordis_projects(
        {"content": {"hits": [{"source": {"id": "1", "objective": "x" * 50, "relations": {"associations": []}}}]}},
        "2026-01-01T00:00:00+00:00",
        "https://cordis.europa.eu/search",
    )
    assert empty == []
    payload = {
        "content": {
            "hits": [
                {
                    "source": {
                        "id": "999",
                        "title": "Industrial cyber range",
                        "objective": "The SME builds a cybersecurity platform for industrial control systems and threat detection in European factories.",
                        "acronym": "FIXCY",
                        "relations": {
                            "associations": [
                                {
                                    "contenttype": "organization",
                                    "shortName": "Fixture SME",
                                    "address": {"country": "DE"},
                                    "attributes": {"sme": "true", "type": "coordinator"},
                                },
                                {
                                    "contenttype": "webLink",
                                    "physUrl": "https://example.com",
                                    "attributes": {"type": "website", "represents": "website"},
                                },
                            ]
                        },
                    }
                }
            ]
        }
    }
    rows = parse_cordis_projects(payload, "2026-01-01T00:00:00+00:00", "https://cordis.europa.eu/search")
    assert len(rows) == 1
    assert rows[0].role == "EU_CANDIDATE"
    assert rows[0].country == "Germany"
    assert rows[0].vertical_hint == "Cybersecurity"
    assert not hasattr(rows[0], "address")


_CORDIS_OBJECTIVE = (
    "The private company builds a cybersecurity platform for industrial control systems "
    "and threat detection across European factories."
)


def test_cordis_detail_keeps_only_the_sme_site_and_country() -> None:
    payload = {
        "objective": _CORDIS_OBJECTIVE,
        "organizations": [
            {
                "legalName": "Tartu Ulikool",
                "sme": "true",
                "website": "https://ut.ee",
                "address": {"country": "EE"},
            },
            {
                "legalName": "NASK",
                "website": "https://forth.gr",
                "address": {"country": "PL"},
            },
            {
                "legalName": "University of Sarajevo",
                "website": "https://adrvest.ro",
                "address": {"country": "BA"},
            },
            {
                "legalName": "Consortium Portal",
                "sme": "false",
                "website": "https://cefims.eu",
                "address": {"country": "BE"},
            },
            {
                "legalName": "Northgrid Cyber",
                "attributes": {"sme": "SME"},
                "website": "https://northgrid.example",
                "address": {"country": "DE"},
            },
        ],
    }
    row = _row_from_detail(payload, "2026-01-01T00:00:00+00:00", "https://cordis.europa.eu/project/id/1?format=json")
    assert row is not None
    assert row.name == "Northgrid Cyber"
    assert row.website == "https://northgrid.example"
    assert row.country == "Germany"
    assert row.country != "Europe"
    assert row.role == "EU_CANDIDATE"
    mismatched = {
        "objective": _CORDIS_OBJECTIVE,
        "organizations": [
            {"legalName": "Portal", "website": "https://cefims.eu", "address": {"country": "BE"}},
            {"legalName": "Bare SME", "attributes": {"sme": "true"}, "address": {"country": "FR"}},
        ],
    }
    assert _row_from_detail(mismatched, "2026-01-01T00:00:00+00:00", "https://cordis.europa.eu/project/id/2") is None
    university = {
        "objective": _CORDIS_OBJECTIVE,
        "organizations": [
            {
                "legalName": "Tartu Ulikool",
                "attributes": {"sme": "true"},
                "website": "https://sme.example",
                "address": {"country": "EE"},
            }
        ],
    }
    assert _row_from_detail(university, "2026-01-01T00:00:00+00:00", "https://cordis.europa.eu/project/id/3") is None


def test_cordis_detail_queries_every_vertical() -> None:
    class Response:
        status_code = 200

        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"content": {"hits": []}}

    class Client:
        def __init__(self) -> None:
            self.urls: list[str] = []

        async def get(self, url: str, **_kwargs: object) -> Response:
            self.urls.append(url)
            return Response()

    client = Client()
    rows, note = asyncio.run(
        EuDeeptechConnector()._project_details(client, "2026-01-01T00:00:00+00:00")
    )
    assert rows == []
    assert "0" in note
    assert len(_QUERIES) == 4
    for query in _QUERIES:
        assert any(quote(query) in url for url in client.urls)


def test_cyberpark_directory_keeps_external_company_sites() -> None:
    html = """
    <a href="https://www.cyberpark.com.tr/about">Cyberpark</a>
    <a href="https://linkedin.com/company/x">Linked</a>
    <a href="https://acme.example/">Acme Robotik</a>
    """
    records = parse_external_directory_links(
        html,
        "2026-01-01T00:00:00+00:00",
        "https://www.cyberpark.com.tr/firma-arsiv",
        "Bilkent Cyberpark",
    )
    assert len(records) == 1
    assert records[0].name == "Acme Robotik"
    assert records[0].website == "https://acme.example/"
    assert records[0].source_name == "Bilkent Cyberpark"
    assert records[0].role == "TR_CANDIDATE"

    class Boom:
        async def get(self, *_args: object, **_kwargs: object) -> None:
            raise httpx.ConnectError("offline")

    rows, fetch = asyncio.run(TrDeeptechConnector().collect_cyberpark(Boom()))  # type: ignore[arg-type]
    assert rows == []
    assert fetch.record_count == 0
    assert fetch.http_status == 0
    assert "Cyberpark" in (fetch.note or "")
