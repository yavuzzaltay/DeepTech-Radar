"""Y Combinator companies from the public YC OSS JSON API."""

from __future__ import annotations

from datetime import UTC, datetime

import httpx

from src.classify import batch_year, classify_vertical, is_off_thesis, locate
from src.ingest.base import BaseStartupConnector, RawStartup, SourceFetch
from src.verify.page_extract import domain_of
from src.verify.pii_guard import scrub_text

YC_ALL_URL = "https://yc-oss.github.io/api/companies/all.json"
_MIN_BATCH_YEAR = 2022


def parse_yc_company(item: dict, fetched_at: str) -> RawStartup | None:
    if not isinstance(item, dict):
        return None
    name = str(item.get("name") or "").strip()
    website = str(item.get("website") or "").strip()
    if not name or not website.startswith(("http://", "https://")):
        return None
    if item.get("nonprofit") is True:
        return None
    one_liner, _ = scrub_text(str(item.get("one_liner") or ""))
    long_text, _ = scrub_text(str(item.get("long_description") or ""))
    description = long_text if len(long_text) >= len(one_liner) else f"{one_liner} {long_text}".strip()
    description = description[:800].strip()
    tags = [str(tag).strip() for tag in item.get("tags") or [] if str(tag).strip()][:12]
    industry = str(item.get("industry") or "").strip()
    subindustry = str(item.get("subindustry") or "").strip()
    if industry:
        tags.append(industry)
    if subindustry and subindustry not in tags:
        tags.append(subindustry)
    regions = [str(region) for region in item.get("regions") or []]
    country, region = locate(str(item.get("all_locations") or ""), regions)
    team_size = item.get("team_size")
    team = int(team_size) if isinstance(team_size, int) and team_size > 0 else None
    slug = str(item.get("slug") or "").strip()
    source_url = str(item.get("url") or "").strip()
    if not source_url.startswith(("http://", "https://")) and slug:
        source_url = f"https://www.ycombinator.com/companies/{slug}"
    # Score the product lead, not a founder biography buried at the end of the YC essay.
    vertical = classify_vertical(" ".join([name, one_liner, description[:450], " ".join(tags)]), tags)
    role = "EU_CANDIDATE" if region == "EU" else "TR_CANDIDATE" if region == "TR" else "YC_REF"
    return RawStartup(
        name=name,
        role=role,
        website=website,
        country=country,
        region=region,
        one_liner=one_liner[:180],
        description=description,
        tags=tags[:12],
        batch=str(item.get("batch") or "").strip() or None,
        stage=str(item.get("stage") or "").strip() or None,
        team_size=team,
        source_name="Y Combinator OSS API",
        source_url=source_url,
        fetched_at=fetched_at,
        status=str(item.get("status") or "").strip() or None,
        vertical_hint=vertical,
        is_hiring=bool(item.get("isHiring")),
    )


def select_yc_records(records: list[RawStartup], *, minimum_year: int = _MIN_BATCH_YEAR, limit_per_role: int = 70) -> list[RawStartup]:
    eligible: list[RawStartup] = []
    for record in records:
        if record.status not in {None, "", "Active"}:
            continue
        year = batch_year(record.batch)
        if year is None or year < minimum_year:
            continue
        if record.vertical_hint is None or len(record.description) < 40:
            continue
        if is_off_thesis(record.name, record.one_liner, record.description, record.tags):
            continue
        if not domain_of(record.website):
            continue
        eligible.append(record)
    eligible.sort(key=lambda record: (batch_year(record.batch) or 0, len(record.description)), reverse=True)
    buckets: dict[str, list[RawStartup]] = {"YC_REF": [], "EU_CANDIDATE": [], "TR_CANDIDATE": []}
    for record in eligible:
        buckets.setdefault(record.role, []).append(record)
    selected: list[RawStartup] = []
    for role, rows in buckets.items():
        selected.extend(_stratify(rows, 25 if role == "TR_CANDIDATE" else limit_per_role))
    return selected


def _stratify(records: list[RawStartup], cap: int) -> list[RawStartup]:
    groups: dict[str, list[RawStartup]] = {}
    for record in records:
        groups.setdefault(record.vertical_hint or "", []).append(record)
    picked: list[RawStartup] = []
    while len(picked) < cap and any(groups.values()):
        for vertical in list(groups):
            if groups[vertical]:
                picked.append(groups[vertical].pop(0))
            if len(picked) >= cap:
                break
    return picked


class YcConnector(BaseStartupConnector):
    source_name = "Y Combinator OSS API"
    source_url = YC_ALL_URL

    def __init__(self) -> None:
        self.payload: list[dict] = []
        self.fetched_at = ""

    async def collect(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        fetched_at = datetime.now(UTC).isoformat()
        response = await client.get(
            self.source_url,
            timeout=90,
            follow_redirects=True,
            headers={"Accept": "application/json", "User-Agent": "DeepTechRadar/1.0"},
        )
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, list):
            raise RuntimeError("YC OSS payload is not a list")
        self.payload = payload
        self.fetched_at = fetched_at
        parsed = [row for item in payload if (row := parse_yc_company(item, fetched_at)) is not None]
        # EU rows are owned by EuDeeptechConnector so the same API download is not a second role.
        selected = [row for row in select_yc_records(parsed) if row.role != "EU_CANDIDATE"]
        fetch = SourceFetch(
            name=self.source_name,
            url=self.source_url,
            fetched_at=fetched_at,
            http_status=response.status_code,
            record_count=len(selected),
            note=f"parsed {len(parsed)} companies with websites; selected {len(selected)} non-EU DeepTech rows",
        )
        return selected, fetch
