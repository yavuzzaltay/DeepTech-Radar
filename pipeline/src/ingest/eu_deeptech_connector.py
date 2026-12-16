"""European DeepTech rows from CORDIS plus European-headquartered YC companies.

CORDIS project search is public JSON. Organization objects in that payload do not
include a corporate website. A row is emitted only when the same project also
publishes a non-social homepage URL. Otherwise the company is skipped and the
audit note records the skip. European YC companies come from the shared OSS payload.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from urllib.parse import quote

import httpx

from src.classify import classify_vertical
from src.ingest.base import BaseStartupConnector, RawStartup, SourceFetch
from src.ingest.yc_connector import parse_yc_company, select_yc_records
from src.verify.page_extract import domain_of
from src.verify.pii_guard import scrub_text

CORDIS_SEARCH = "https://cordis.europa.eu/search"
_QUERIES = (
    "contenttype='project' AND cybersecurity",
    "contenttype='project' AND (robotics OR 'industrial automation')",
    "contenttype='project' AND (hydrogen OR 'energy storage' OR 'climate adaptation')",
    "contenttype='project' AND (defence OR defense OR aerospace)",
)
_SOCIAL = {"twitter", "linkedin", "facebook", "youtube", "instagram"}
_EU_CODES = {
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "EL", "HU",
    "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES",
    "SE", "NO", "IS", "CH", "UA", "UK", "GB", "RS",
}
_COUNTRY_NAMES = {
    "DE": "Germany",
    "FR": "France",
    "NL": "Netherlands",
    "SE": "Sweden",
    "FI": "Finland",
    "EE": "Estonia",
    "ES": "Spain",
    "IT": "Italy",
    "PL": "Poland",
    "IE": "Ireland",
    "DK": "Denmark",
    "PT": "Portugal",
    "BE": "Belgium",
    "AT": "Austria",
    "NO": "Norway",
    "LT": "Lithuania",
    "LV": "Latvia",
    "CZ": "Czechia",
    "RO": "Romania",
    "GR": "Greece",
    "EL": "Greece",
    "HU": "Hungary",
    "LU": "Luxembourg",
    "CH": "Switzerland",
    "UK": "United Kingdom",
    "GB": "United Kingdom",
    "UA": "Ukraine",
    "BG": "Bulgaria",
    "HR": "Croatia",
    "CY": "Cyprus",
    "MT": "Malta",
    "SK": "Slovakia",
    "SI": "Slovenia",
    "IS": "Iceland",
    "RS": "Serbia",
}


def parse_cordis_projects(payload: dict, fetched_at: str, query_url: str) -> list[RawStartup]:
    hits = ((payload or {}).get("content") or {}).get("hits") or []
    records: list[RawStartup] = []
    for hit in hits:
        source = hit.get("source") if isinstance(hit, dict) else None
        if not isinstance(source, dict):
            continue
        associations = ((source.get("relations") or {}).get("associations") or [])
        organizations = [item for item in associations if item.get("contenttype") == "organization"]
        links = [item for item in associations if item.get("contenttype") == "webLink"]
        homepage = _homepage(links)
        sme_coordinators = [
            item
            for item in organizations
            if str((item.get("attributes") or {}).get("sme")).lower() == "true"
            and str((item.get("attributes") or {}).get("type")) == "coordinator"
        ]
        if len(sme_coordinators) != 1:
            continue
        org = sme_coordinators[0]
        country_code = str((org.get("address") or {}).get("country") or "").upper()
        if country_code not in _EU_CODES:
            continue
        name = str(org.get("shortName") or org.get("legalName") or "").strip()
        if homepage is None:
            addr_url = str((org.get("address") or {}).get("url") or "").strip()
            if _usable_sme_site(addr_url) and not _ORG_REJECT.search(name):
                homepage = addr_url
        if homepage is None:
            continue
        objective, _ = scrub_text(str(source.get("objective") or source.get("teaser") or ""))
        title = str(source.get("title") or "").strip()
        text = f"{name} {title} {objective}"
        vertical = classify_vertical(text)
        if not name or vertical is None or len(objective) < 40:
            continue
        if not domain_of(homepage):
            continue
        project_id = str(source.get("id") or "")
        records.append(
            RawStartup(
                name=name,
                role="EU_CANDIDATE",
                website=homepage,
                country=_COUNTRY_NAMES.get(country_code, country_code),
                region="EU",
                one_liner=title[:180] or objective[:160],
                description=objective[:800],
                tags=[vertical, str(source.get("acronym") or "").strip()],
                source_name="EU CORDIS",
                source_url=f"https://cordis.europa.eu/project/id/{project_id}" if project_id else query_url,
                fetched_at=fetched_at,
                vertical_hint=vertical,
            )
        )
    return records


def _homepage(links: list[dict]) -> str | None:
    for link in links:
        attributes = link.get("attributes") or {}
        represents = str(attributes.get("represents") or "").casefold()
        kind = str(attributes.get("type") or "").casefold()
        url = str(link.get("physUrl") or "").strip()
        if represents in _SOCIAL or "social" in kind:
            continue
        if not url.startswith(("http://", "https://")):
            continue
        if kind in {"website", "homepage", "officialwebsite", "official"} or represents in {"website", "homepage"}:
            return url
    return None


class EuDeeptechConnector(BaseStartupConnector):
    source_name = "EU CORDIS"
    source_url = CORDIS_SEARCH

    def __init__(self, yc_payload: list[dict] | None = None, yc_fetched_at: str | None = None) -> None:
        self.yc_payload = yc_payload
        self.yc_fetched_at = yc_fetched_at

    async def collect(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        fetched_at = datetime.now(UTC).isoformat()
        cordis_rows: list[RawStartup] = []
        notes: list[str] = []
        status = 0
        for query in _QUERIES:
            url = f"{CORDIS_SEARCH}?q={quote(query)}&num=40&p=1&format=json"
            try:
                response = await client.get(
                    url,
                    timeout=45,
                    follow_redirects=True,
                    headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "application/json"},
                )
                status = response.status_code
                response.raise_for_status()
                parsed = parse_cordis_projects(response.json(), fetched_at, url)
                cordis_rows.extend(parsed)
                notes.append(f"{query[:48]} -> {len(parsed)} with homepage")
            except (httpx.HTTPError, ValueError) as exc:
                notes.append(f"{query[:48]} failed: {type(exc).__name__}")
        detail_rows, detail_note = await self._project_details(client, fetched_at)
        cordis_rows.extend(detail_rows)
        notes.append(detail_note)
        yc_rows = self._yc_europe()
        # CORDIS organizations rarely publish a homepage in this API. Keep the
        # attempt visible. European YC companies are a documented public directory.
        merged = yc_rows + cordis_rows
        note = (
            f"YC Europe {len(yc_rows)}; CORDIS homepage rows {len(cordis_rows)}. "
            + " | ".join(notes)
        )
        return merged, SourceFetch(
            name="European DeepTech (YC Europe + CORDIS)",
            url=CORDIS_SEARCH,
            fetched_at=fetched_at,
            http_status=status or 200,
            record_count=len(merged),
            note=note[:900],
        )

    async def _project_details(self, client: httpx.AsyncClient, fetched_at: str) -> tuple[list[RawStartup], str]:
        """Read SME homepages from project detail JSON across every vertical query."""
        seen: set[str] = set()
        rows: list[RawStartup] = []
        for query in _QUERIES:
            url = f"{CORDIS_SEARCH}?q={quote(query)}&num=8&p=1&format=json"
            try:
                response = await client.get(
                    url,
                    timeout=40,
                    follow_redirects=True,
                    headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "application/json"},
                )
                response.raise_for_status()
                hits = ((response.json().get("content") or {}).get("hits")) or []
            except (httpx.HTTPError, ValueError):
                continue
            for hit in hits[:4]:
                source = hit.get("source") if isinstance(hit, dict) else None
                project_id = str(source.get("id") or "") if isinstance(source, dict) else ""
                if not project_id or project_id in seen:
                    continue
                seen.add(project_id)
                detail_url = f"https://cordis.europa.eu/project/id/{project_id}?format=json"
                try:
                    detail = await client.get(
                        detail_url,
                        timeout=25,
                        follow_redirects=True,
                        headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "application/json"},
                    )
                    if detail.status_code >= 400:
                        continue
                    row = _row_from_detail(detail.json(), fetched_at, detail_url)
                except (httpx.HTTPError, ValueError):
                    continue
                if row is not None:
                    rows.append(row)
        return rows, f"CORDIS SME detail homepages {len(rows)} from {len(seen)} projects"

    def _yc_europe(self) -> list[RawStartup]:
        if not self.yc_payload or not self.yc_fetched_at:
            return []
        parsed = [row for item in self.yc_payload if (row := parse_yc_company(item, self.yc_fetched_at))]
        return [row for row in select_yc_records(parsed) if row.role == "EU_CANDIDATE"]


_ORG_REJECT = re.compile(
    r"universit|ulikool|hochschule|akademi|institut|ministry|council|agency|foundation",
    re.I,
)
_HOST_REJECT = (".edu", ".ac.", "ut.ee", "forth.gr")


def _iter_dicts(node: object):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _iter_dicts(value)
    elif isinstance(node, list):
        for item in node:
            yield from _iter_dicts(item)


def _sme_flag(node: dict) -> bool:
    attrs = node.get("attributes") if isinstance(node.get("attributes"), dict) else {}
    raw = node.get("sme", attrs.get("sme") if isinstance(attrs, dict) else None)
    return str(raw).strip().lower() in {"true", "sme", "yes", "1"}


def _org_name(node: dict) -> str:
    attrs = node.get("attributes") if isinstance(node.get("attributes"), dict) else {}
    legal = ""
    short = ""
    for source in (node, attrs):
        if not isinstance(source, dict):
            continue
        if not legal and isinstance(source.get("legalName"), str) and source["legalName"].strip():
            legal = source["legalName"].strip()
        if not short and isinstance(source.get("shortName"), str) and len(source["shortName"].strip()) >= 3:
            short = source["shortName"].strip()
    if legal and _ORG_REJECT.search(legal):
        return legal
    if short:
        return short
    if legal:
        return legal
    for source in (node, attrs):
        if isinstance(source, dict) and isinstance(source.get("name"), str) and source["name"].strip():
            return source["name"].strip()
    return ""


def _org_country(node: dict) -> str:
    attrs = node.get("attributes") if isinstance(node.get("attributes"), dict) else {}
    address = node.get("address") if isinstance(node.get("address"), dict) else {}
    if not address and isinstance(attrs, dict) and isinstance(attrs.get("address"), dict):
        address = attrs["address"]
    code = str(address.get("country") or (attrs.get("country") if isinstance(attrs, dict) else "") or node.get("country") or "")
    code = code.strip().upper()
    if len(code) != 2 or not code.isalpha():
        return ""
    return _COUNTRY_NAMES.get(code, code)


def _direct_urls(node: dict) -> list[str]:
    found: list[str] = []
    for key in ("website", "url", "homepage", "physUrl", "web"):
        value = node.get(key)
        if isinstance(value, str):
            found.append(value)
    address = node.get("address")
    if isinstance(address, dict) and isinstance(address.get("url"), str):
        found.append(address["url"])
    for key in ("webLinks", "links"):
        links = node.get(key)
        if isinstance(links, list):
            for item in links:
                if isinstance(item, str):
                    found.append(item)
                elif isinstance(item, dict):
                    for inner in ("physUrl", "url", "href", "website"):
                        if isinstance(item.get(inner), str):
                            found.append(item[inner])
    return found


def _usable_sme_site(url: str) -> bool:
    if not url.startswith(("http://", "https://")):
        return False
    host = domain_of(url)
    if not host or "cordis.europa.eu" in host:
        return False
    if any(token in host for token in _HOST_REJECT):
        return False
    if host in {"linkedin.com", "twitter.com", "x.com", "facebook.com", "youtube.com"}:
        return False
    return True


def _sme_organizations(payload: dict) -> list[dict]:
    found: list[dict] = []
    for node in _iter_dicts(payload):
        if not _sme_flag(node):
            continue
        name = _org_name(node)
        if not name or _ORG_REJECT.search(name):
            continue
        found.append(node)
    return found


def _row_from_detail(payload: object, fetched_at: str, source_url: str) -> RawStartup | None:
    if not isinstance(payload, dict):
        return None
    objective, _hits = scrub_text(str(payload.get("objective") or payload.get("teaser") or ""))
    for org in _sme_organizations(payload):
        homepage = next((item for item in _direct_urls(org) if _usable_sme_site(item)), None)
        country = _org_country(org)
        name = _org_name(org)
        if homepage is None or not country or not name:
            continue
        text = f"{name} {objective} Horizon Europe"
        vertical = classify_vertical(text)
        if vertical is None or len(objective) < 40:
            continue
        return RawStartup(
            name=name[:180],
            role="EU_CANDIDATE",
            website=homepage,
            country=country,
            region="EU",
            one_liner=objective[:180],
            description=f"{objective[:700]} Horizon Europe.",
            tags=["Horizon Europe"],
            source_name="EU CORDIS",
            source_url=source_url,
            fetched_at=fetched_at,
            vertical_hint=vertical,
        )
    return None
