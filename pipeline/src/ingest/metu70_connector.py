"""Portfolio companies published on the METU70 Ventures site."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

from src.ingest.base import BaseStartupConnector, RawStartup, SourceFetch
from src.verify.pii_guard import scrub_text

PORTFOLIO_URLS = (
    "https://www.odtu70.vc/en/portfolio",
    "https://www.metu70.vc/en/portfolio",
)
_OWN_HOSTS = ("odtu70.vc", "metu70.vc")
_NEWS_HOSTS = (
    "swipeline.co",
    "webrazzi.com",
    "diana.nato.int",
    "capital.com.tr",
    "aydinlik.com.tr",
    "aa.com.tr",
    "linkedin.com",
    "twitter.com",
    "x.com",
    "instagram.com",
    "youtube.com",
    "facebook.com",
)


def parse_metu_portfolio(html: str, page_url: str, fetched_at: str) -> list[RawStartup]:
    soup = BeautifulSoup(html, "html.parser")
    records: list[RawStartup] = []
    seen: set[str] = set()
    for anchor in soup.find_all("a", href=True):
        href = urljoin(page_url, str(anchor["href"])).strip()
        parts = urlsplit(href)
        host = (parts.hostname or "").lower()
        if parts.scheme not in {"http", "https"} or not host:
            continue
        bare = host[4:] if host.startswith("www.") else host
        if bare.endswith(_OWN_HOSTS) or any(bare == item or bare.endswith("." + item) for item in _NEWS_HOSTS):
            continue
        if bare in seen:
            continue
        card = _card_for(anchor)
        if card is None:
            continue
        heading = card.find(["h2", "h3", "h4"])
        paragraphs = [
            re.sub(r"\s+", " ", node.get_text(" ", strip=True))
            for node in card.find_all("p")
        ]
        description = next((text for text in paragraphs if len(text) >= 40), "")
        if not description:
            continue
        description, _ = scrub_text(description)
        name = re.sub(r"\s+", " ", heading.get_text(" ", strip=True)) if heading else bare
        name = name.replace(" | ", "-").strip() or bare
        eyebrow = next((text for text in paragraphs if 2 <= len(text) <= 40 and text != description), "")
        tags = [eyebrow] if eyebrow else []
        seen.add(bare)
        records.append(
            RawStartup(
                name=name,
                role="METU70_PORTFOLIO",
                website=href,
                country="Turkey",
                region="TR",
                one_liner=description[:160],
                description=description[:800],
                tags=tags,
                source_name="METU70 Ventures",
                source_url=page_url,
                fetched_at=fetched_at,
            )
        )
    return records


def _merge(current: list[RawStartup], incoming: list[RawStartup]) -> list[RawStartup]:
    seen = {record.website.rstrip("/").casefold() for record in current}
    for record in incoming:
        key = record.website.rstrip("/").casefold()
        if key in seen:
            continue
        seen.add(key)
        current.append(record)
    return current


def _card_for(anchor):
    node = anchor
    for _ in range(6):
        node = getattr(node, "parent", None)
        if node is None:
            return None
        if getattr(node, "find", None) and node.find(["h2", "h3", "h4"]) and node.find("p"):
            return node
    return None


class Metu70Connector(BaseStartupConnector):
    source_name = "METU70 Ventures"
    source_url = PORTFOLIO_URLS[0]

    async def collect(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        fetched_at = datetime.now(UTC).isoformat()
        errors: list[str] = []
        merged: list[RawStartup] = []
        statuses: list[int] = []
        for url in PORTFOLIO_URLS:
            try:
                response = await client.get(
                    url,
                    timeout=40,
                    follow_redirects=True,
                    headers={"User-Agent": "DeepTechRadar/1.0", "Accept": "text/html"},
                )
            except httpx.HTTPError as exc:
                errors.append(f"{url} {type(exc).__name__}")
                continue
            if response.status_code >= 400:
                errors.append(f"{url} HTTP {response.status_code}")
                continue
            records = parse_metu_portfolio(response.text, str(response.url), fetched_at)
            merged = _merge(merged, records)
            statuses.append(response.status_code)
            if not records:
                errors.append(f"{url} parsed 0 portfolio cards")
        if merged:
            return merged, SourceFetch(
                name=self.source_name,
                url=PORTFOLIO_URLS[0],
                fetched_at=fetched_at,
                http_status=statuses[0] if statuses else 200,
                record_count=len(merged),
                note=(
                    "EN and TR portfolio pages were both fetched. "
                    f"Public cards with a website and description: {len(merged)}. "
                    "As of this fetch the fund's only disclosed portfolio company is M-Based "
                    "(first investment, October 2026). Press pages do not name additional holdings."
                ),
            )
        detail = "; ".join(errors) or "no portfolio URL responded"
        raise RuntimeError(f"METU70 portfolio fetch failed: {detail}")
