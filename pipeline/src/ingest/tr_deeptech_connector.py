"""Turkish DeepTech companies from the public ODTÜ Teknokent directory."""

from __future__ import annotations

import re
from datetime import UTC, datetime

import httpx

from src.classify import classify_vertical
from src.ingest.base import BaseStartupConnector, RawStartup, SourceFetch
from src.verify.page_extract import domain_of

COMPANIES_URL = "https://odtuteknokent.com.tr/assets/data/companies.json"
DIRECTORY_URL = "https://odtuteknokent.com.tr/en/companies/all-companies.php"
CYBERPARK_URL = "https://www.cyberpark.com.tr/firma-arsiv"
_NAME_TOKENS = (
    "siber",
    "cyber",
    "güvenlik",
    "guvenlik",
    "savunma",
    "havac",
    "drone",
    "radar",
    "enerji",
    "energy",
    "iklim",
    "güneş",
    "gunes",
    "hidrojen",
    "batarya",
    "solar",
    "yapay",
    "robot",
    "otomasyon",
    "endüstri",
    "endustri",
    "lidar",
    "kuantum",
    "quantum",
    "ddos",
    "kript",
)


def parse_teknokent_companies(payload: list[dict], fetched_at: str, *, limit: int = 160) -> list[RawStartup]:
    if not isinstance(payload, list):
        raise RuntimeError("Teknokent companies payload is not a list")
    ranked: list[tuple[int, int, RawStartup]] = []
    for index, item in enumerate(payload):
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        website = str(item.get("url") or "").strip()
        if not name or not website.startswith(("http://", "https://")):
            continue
        if not domain_of(website):
            continue
        folded = name.casefold()
        score = sum(1 for token in _NAME_TOKENS if token in folded)
        hint = classify_vertical(name, minimum=2)
        record = RawStartup(
            name=name,
            role="TR_CANDIDATE",
            website=website,
            country="Turkey",
            region="TR",
            one_liner="",
            description="",
            tags=[],
            source_name="ODTU Teknokent",
            source_url=f"{DIRECTORY_URL}#id={index}",
            fetched_at=fetched_at,
            vertical_hint=hint,
        )
        ranked.append((score, index, record))
    ranked.sort(key=lambda row: (-row[0], row[1]))
    # Name hits first, then a spread of the remaining directory so product
    # text on the website can still classify companies whose legal name is generic.
    primary = [row for row in ranked if row[0] > 0]
    secondary = [row for row in ranked if row[0] == 0]
    step = max(1, len(secondary) // 80) if secondary else 1
    spread = secondary[::step][:80]
    chosen = (primary + spread)[:limit]
    return [row[2] for row in chosen]


def parse_external_directory_links(html: str, fetched_at: str, source_url: str, source_name: str) -> list[RawStartup]:
    records: list[RawStartup] = []
    seen: set[str] = set()
    for match in re.finditer(r'<a[^>]+href=["\'](https?://[^"\']+)["\'][^>]*>(.*?)</a>', html, flags=re.I | re.S):
        website = match.group(1).strip()
        name = re.sub(r"<[^>]+>", " ", match.group(2))
        name = re.sub(r"\s+", " ", name).strip()
        host = domain_of(website)
        if not name or len(name) < 3 or not host or host.endswith("cyberpark.com.tr"):
            continue
        if host in {"linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com", "youtube.com"}:
            continue
        if host in seen:
            continue
        seen.add(host)
        records.append(
            RawStartup(
                name=name[:180],
                role="TR_CANDIDATE",
                website=website,
                country="Turkey",
                region="TR",
                one_liner="",
                description="",
                tags=[],
                source_name=source_name,
                source_url=source_url,
                fetched_at=fetched_at,
            )
        )
    return records


class TrDeeptechConnector(BaseStartupConnector):
    source_name = "ODTU Teknokent"
    source_url = COMPANIES_URL

    async def collect(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        fetched_at = datetime.now(UTC).isoformat()
        response = await client.get(
            self.source_url,
            timeout=40,
            follow_redirects=True,
            headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "application/json"},
        )
        response.raise_for_status()
        records = parse_teknokent_companies(response.json(), fetched_at)
        return records, SourceFetch(
            name=self.source_name,
            url=DIRECTORY_URL,
            fetched_at=fetched_at,
            http_status=response.status_code,
            record_count=len(records),
            note=f"directory file {self.source_url}; descriptions are taken from each company's own site during verification",
        )

    async def collect_cyberpark(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        fetched_at = datetime.now(UTC).isoformat()
        try:
            response = await client.get(
                CYBERPARK_URL,
                timeout=30,
                follow_redirects=True,
                headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "text/html"},
            )
            status = response.status_code
            response.raise_for_status()
            records = parse_external_directory_links(response.text, fetched_at, CYBERPARK_URL, "Bilkent Cyberpark")
            note = f"external homepages {len(records)}"
        except httpx.HTTPError as exc:
            return [], SourceFetch(
                name="Bilkent Cyberpark",
                url=CYBERPARK_URL,
                fetched_at=fetched_at,
                http_status=0,
                record_count=0,
                note=f"Cyberpark unavailable: {type(exc).__name__}",
            )
        return records, SourceFetch(
            name="Bilkent Cyberpark",
            url=CYBERPARK_URL,
            fetched_at=fetched_at,
            http_status=status,
            record_count=len(records),
            note=note,
        )

    async def collect_more(
        self,
        client: httpx.AsyncClient,
        seen_domains: set[str],
        *,
        limit: int = 80,
    ) -> list[RawStartup]:
        fetched_at = datetime.now(UTC).isoformat()
        response = await client.get(self.source_url, timeout=40, follow_redirects=True)
        response.raise_for_status()
        payload = response.json()
        extra: list[RawStartup] = []
        for index, item in enumerate(payload):
            website = str(item.get("url") or "")
            name = str(item.get("name") or "").strip()
            domain = domain_of(website)
            if not name or not domain or domain in seen_domains:
                continue
            if not website.startswith(("http://", "https://")):
                continue
            seen_domains.add(domain)
            extra.append(
                RawStartup(
                    name=name,
                    role="TR_CANDIDATE",
                    website=website,
                    country="Turkey",
                    region="TR",
                    one_liner="",
                    description="",
                    tags=[],
                    source_name=self.source_name,
                    source_url=f"{DIRECTORY_URL}#id={index}",
                    fetched_at=fetched_at,
                )
            )
            if len(extra) >= limit:
                break
        return extra
