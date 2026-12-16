"""Ingest, verify, embed, and export the production dataset."""

from __future__ import annotations

import asyncio
import json
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field

import httpx
import numpy as np

from src.classify import VERTICALS, classify_vertical, is_off_thesis, matched_terms, stage_fit
from src.compute.embedding_engine import MODEL_NAME, EmbeddingEngine, build_embedding_text
from src.compute.export import write_dataset
from src.compute.market_map import cluster_labels, project_umap
from src.compute.momentum import composite_momentum
from src.compute.similarity_and_overlap import (
    overlap_status,
    portfolio_explanation,
    similarity_variance,
)
from src.compute.venture_studio_profiler import apply_optional_llm, build_profile
from src.enrich.concepts import extract_concepts, shared_concepts
from src.enrich.screening import screening_pack
from src.enrich.webpage_signal_extractor import extract_webpage_signals
from src.ingest.base import RawStartup, SourceFetch
from src.ingest.eu_deeptech_connector import EuDeeptechConnector
from src.ingest.github_signal_enricher import GithubSignalEnricher, momentum_from_github
from src.ingest.metu70_connector import Metu70Connector
from src.ingest.tr_deeptech_connector import TrDeeptechConnector
from src.ingest.yc_connector import YcConnector, parse_yc_company, select_yc_records
from src.models import (
    BilingualText,
    ClusterRecord,
    GithubSignal,
    OverlapInfo,
    Signals,
    SourceAudit,
    StartupRecord,
)
from src.verify.name_normalizer import normalize_company_name
from src.verify.page_extract import (
    choose_description,
    domain_of,
    github_orgs,
    grant_programs,
    grant_score,
    looks_like_agency,
    looks_like_incumbent,
    one_liner_from_text,
    strip_founder_clause,
    visible_text,
)
from src.verify.pii_guard import assert_no_pii, scrub_text
from src.verify.url_safety import USER_AGENT, GuardedTransport
from src.verify.url_verifier import PageCapture, UrlVerifier

ROOT = __import__("pathlib").Path(__file__).resolve().parents[2]
PIPELINE = ROOT / "pipeline"
DATASET_PATH = ROOT / "web" / "public" / "data" / "dataset.json"
AUDIT_PATH = PIPELINE / "data" / "audit_report.md"
CACHE = PIPELINE / "cache"

ROLE_CAP = {"YC_REF": 48, "EU_CANDIDATE": 48, "TR_CANDIDATE": 48, "METU70_PORTFOLIO": 20}
ROLE_FLOOR = {"YC_REF": 35, "EU_CANDIDATE": 35, "TR_CANDIDATE": 30, "METU70_PORTFOLIO": 1}
ROLE_TARGET = {"YC_REF": 42, "EU_CANDIDATE": 40, "TR_CANDIDATE": 40, "METU70_PORTFOLIO": 1}
PRIORITY = {"METU70_PORTFOLIO": 0, "TR_CANDIDATE": 1, "EU_CANDIDATE": 2, "YC_REF": 3}
_DEPTH_TERMS = (
    "algorithm",
    "firmware",
    "fpga",
    "compiler",
    "cryptograph",
    "neural",
    "inference",
    "embedded",
    "sensor",
    "patent",
    "algoritma",
    "araştırma",
    "arastirma",
    "simulation",
    "simülasyon",
    "laboratuvar",
    "protocol",
    "kernel",
)


@dataclass
class Prepared:
    raw: RawStartup
    domain: str
    vertical: str
    display_name: str
    legal_name: str
    description: str
    one_liner: str
    tags: list[str]
    website: str
    http_status: int
    verified_at: str
    verification_note: str | None
    grant_programs: list[str] = field(default_factory=list)
    github_org: str | None = None
    github_payload: dict | None = None
    embedding: list[float] = field(default_factory=list)
    concepts: list[str] = field(default_factory=list)
    evidence_signals: list[dict] = field(default_factory=list)
    has_technical_docs: bool = False
    has_pricing: bool = False
    has_hiring_page: bool = False
    compliance_badges: list[str] = field(default_factory=list)
    red_flags: list[dict] = field(default_factory=list)
    screening_questions: list[dict] = field(default_factory=list)


def _apply_snapshot(startups: list[StartupRecord]) -> None:
    path = PIPELINE / "data" / "snapshot_manifest.json"
    previous: dict[str, dict] = {}
    if path.exists():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            stored = loaded.get("startups") if isinstance(loaded, dict) else None
            if isinstance(stored, dict):
                previous = stored
        except (OSError, json.JSONDecodeError):
            previous = {}
    fresh: dict[str, dict] = {}
    for record in startups:
        old = previous.get(record.id)
        if previous and not isinstance(old, dict):
            record.isNewInSnapshot = True
            record.deltaNote = BilingualText(tr="Bu çalıştırmada yeni kayıt.", en="New in this run.")
        elif isinstance(old, dict):
            delta = round(record.signals.momentum - float(old.get("momentum") or 0), 4)
            record.signalDelta = delta
            if delta > 0:
                record.deltaNote = BilingualText(tr=f"İvme artışı {delta:.2f}.", en=f"Momentum up {delta:.2f}.")
        stars = record.signals.github.totalStars if record.signals.github and record.signals.github.totalStars else 0
        fresh[record.id] = {
            "momentum": record.signals.momentum,
            "grants": len(record.signals.grantPrograms),
            "stars": stars,
        }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"startups": fresh}, ensure_ascii=False), encoding="utf-8")


def _too_mature(raw: RawStartup) -> bool:
    stage = (raw.stage or "").casefold()
    if stage == "growth":
        return True
    return raw.team_size is not None and raw.team_size > 60


def _log(message: str) -> None:
    print(message, flush=True)


async def _run() -> int:
    CACHE.mkdir(parents=True, exist_ok=True)
    dropped: list[tuple[str, str, str]] = []
    notes: list[str] = []
    pii_hits = 0
    timeout = httpx.Timeout(90.0, connect=20.0)
    async with httpx.AsyncClient(
        transport=GuardedTransport(),
        timeout=timeout,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        yc_connector = YcConnector()
        yc_rows, yc_fetch = await yc_connector.collect(client)
        eu_connector = EuDeeptechConnector(yc_connector.payload, yc_connector.fetched_at)
        eu_rows, eu_fetch = await eu_connector.collect(client)
        metu_rows, metu_fetch = await Metu70Connector().collect(client)
        tr_connector = TrDeeptechConnector()
        tr_rows, tr_fetch = await tr_connector.collect(client)
        park_rows, park_fetch = await tr_connector.collect_cyberpark(client)
        fetches = [yc_fetch, eu_fetch, metu_fetch, tr_fetch, park_fetch]
        notes.extend(fetch.note for fetch in fetches if fetch.note)
        raw_rows = _dedupe(yc_rows + eu_rows + metu_rows + tr_rows + park_rows, dropped)
        _log(
            "fetched "
            + ", ".join(f"{fetch.name}={fetch.record_count}" for fetch in fetches)
            + f"; unique domains {len(raw_rows)}"
        )
        verifier = UrlVerifier(CACHE / "pages")
        prepared = await _prepare_all(raw_rows, verifier, dropped)
        pii_hits += prepared[1]
        ready: list[Prepared] = prepared[0]
        _log("verified " + _count_line(ready))
        reason_counts = Counter(reason for _, _, reason in dropped)
        _log("drop reasons " + ", ".join(f"{reason}={count}" for reason, count in reason_counts.most_common(8)))

        ready = await _expand_if_needed(
            ready,
            dropped,
            client,
            verifier,
            yc_connector,
            tr_connector,
        )
        capped = _cap(ready)
        _log("capped " + _count_line(capped))
        if not _meets_quota(capped):
            _write_failure(fetches, dropped, notes, pii_hits, capped)
            _log("quota not met; audit written, dataset not replaced")
            return 1

        enricher = GithubSignalEnricher(CACHE / "github.json")
        orgs = [row.github_org for row in capped if row.github_org]
        github_map = await enricher.enrich(client, orgs) if orgs else {}
        for row in capped:
            if row.github_org and row.github_org in github_map:
                payload = github_map[row.github_org]
                if payload.get("metricsStatus") != "not_found":
                    row.github_payload = payload

        texts = [
            build_embedding_text(
                display_name=row.display_name,
                vertical=row.vertical,
                tags=row.tags,
                one_liner=row.one_liner,
                description=row.description,
                concepts=row.concepts,
            )
            for row in capped
        ]
        _log(f"embedding {len(texts)} descriptions")
        vectors = EmbeddingEngine(CACHE).embed(texts)
        if similarity_variance(vectors) <= 1e-8:
            raise RuntimeError("embedding similarities collapsed")
        for index, row in enumerate(capped):
            row.embedding = [round(float(value), 5) for value in vectors[index]]

        _attach_relations(capped, vectors)
        profile_map: dict[str, tuple] = {}
        for row in capped:
            profile = getattr(row, "profile", None)
            if profile is not None:
                profile_map[_record_id(row.domain)] = (profile, row.description)
        await apply_optional_llm(profile_map, CACHE / "enrichment_cache.json")

        coords = project_umap(vectors)
        labels, cluster_dicts = cluster_labels(
            vectors,
            [row.vertical for row in capped],
            [row.raw.role for row in capped],
            [row.concepts or row.tags for row in capped],
        )
        gap_by_id = {item["id"]: float(item.get("gapRatio") or 0) for item in cluster_dicts}
        for index, row in enumerate(capped):
            flags, questions = screening_pack(
                name=row.display_name,
                vertical=row.vertical,
                has_docs=row.has_technical_docs,
                has_github=bool(row.github_org),
                has_grant=bool(row.grant_programs or row.compliance_badges),
                software_first="hardware" not in row.description.casefold() and "donanım" not in row.description.casefold(),
                gap_ratio=gap_by_id.get(labels[index], 0.0),
            )
            row.red_flags = flags
            row.screening_questions = questions
        startups = [_to_record(row, coords[index], labels[index]) for index, row in enumerate(capped)]
        _apply_snapshot(startups)
        encoded = [record.model_dump(mode="json") for record in startups]
        assert_no_pii(encoded)
        clusters = [ClusterRecord.model_validate(item) for item in cluster_dicts]
        sources = [
            SourceAudit(
                name=fetch.name,
                url=fetch.url,
                fetchedAt=fetch.fetched_at,
                httpStatus=fetch.http_status,
                recordCount=fetch.record_count,
            )
            for fetch in fetches
        ]
        write_dataset(
            startups=startups,
            clusters=clusters,
            sources=sources,
            dataset_path=DATASET_PATH,
            audit_path=AUDIT_PATH,
            dropped=dropped,
            notes=notes,
            pii_hits=pii_hits,
        )
    _log(f"wrote {DATASET_PATH}")
    return 0


def _write_failure(fetches: list[SourceFetch], dropped, notes, pii_hits, rows: list[Prepared]) -> None:
    from datetime import UTC, datetime

    from src.models import DatasetMeta, SourceAudit

    counts: dict[str, int] = {role: 0 for role in ROLE_FLOOR}
    for row in rows:
        counts[row.raw.role] = counts.get(row.raw.role, 0) + 1
    counts["total"] = len(rows)
    meta = DatasetMeta(
        generatedAt=datetime.now(UTC).isoformat(),
        pipelineVersion="1.0.0",
        embeddingModel=MODEL_NAME,
        projection="umap",
        counts=counts,
        sources=[
            SourceAudit(
                name=fetch.name,
                url=fetch.url,
                fetchedAt=fetch.fetched_at,
                httpStatus=fetch.http_status,
                recordCount=fetch.record_count,
            )
            for fetch in fetches
        ],
        methodology=__import__("src.compute.export", fromlist=["METHODOLOGY"]).METHODOLOGY,
    )
    from src.compute.export import _audit

    AUDIT_PATH.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_PATH.write_text(_audit(meta, dropped, notes + ["quota not met; dataset.json was not replaced"], pii_hits), encoding="utf-8")


async def _expand_if_needed(ready, dropped, client, verifier, yc_connector: YcConnector, tr_connector: TrDeeptechConnector):
    counts = _counts(ready)
    attempted = {row.domain for row in ready}
    attempted.update(domain for _, domain, _ in dropped if domain)
    if counts["TR_CANDIDATE"] < ROLE_TARGET["TR_CANDIDATE"]:
        extra_raw = await tr_connector.collect_more(client, set(attempted), limit=180)
        _log(f"TR expansion candidates {len(extra_raw)}")
        if extra_raw:
            prepared, hits = await _prepare_all(extra_raw, verifier, dropped)
            ready.extend(prepared)
            _ = hits
    counts = _counts(ready)
    if counts["YC_REF"] < ROLE_TARGET["YC_REF"] or counts["EU_CANDIDATE"] < ROLE_TARGET["EU_CANDIDATE"]:
        parsed = [row for item in yc_connector.payload if (row := parse_yc_company(item, yc_connector.fetched_at))]
        wider = select_yc_records(parsed, minimum_year=2016, limit_per_role=180)
        extra = []
        for row in wider:
            domain = domain_of(row.website)
            if not domain or domain in attempted:
                continue
            if row.role == "EU_CANDIDATE" and counts["EU_CANDIDATE"] >= ROLE_TARGET["EU_CANDIDATE"]:
                continue
            if row.role == "YC_REF" and counts["YC_REF"] >= ROLE_TARGET["YC_REF"]:
                continue
            if row.role == "TR_CANDIDATE" and counts["TR_CANDIDATE"] >= ROLE_TARGET["TR_CANDIDATE"]:
                continue
            attempted.add(domain)
            extra.append(row)
            if len(extra) >= 120:
                break
        _log(f"YC/EU expansion candidates {len(extra)}")
        if extra:
            prepared, _hits = await _prepare_all(extra, verifier, dropped)
            ready.extend(prepared)
    return _dedupe_prepared(ready, dropped)


async def _prepare_all(raw_rows: list[RawStartup], verifier: UrlVerifier, dropped: list[tuple[str, str, str]]) -> tuple[list[Prepared], int]:
    captures = await verifier.verify_many([row.website for row in raw_rows])
    ready: list[Prepared] = []
    pii_hits = 0
    for raw in raw_rows:
        capture = captures[raw.website]
        prepared, hits, reason = _prepare_one(raw, capture)
        pii_hits += hits
        if prepared is None:
            dropped.append((raw.name, domain_of(capture.final_url) or domain_of(raw.website), reason or "dropped"))
            continue
        ready.append(prepared)
    return ready, pii_hits


_SOCIAL_HOSTS = {
    "linkedin.com",
    "twitter.com",
    "x.com",
    "facebook.com",
    "instagram.com",
    "youtube.com",
    "t.me",
    "linktr.ee",
    "cloudflareaccess.com",
    "sites.google.com",
    "notion.site",
    "docs.google.com",
    "forms.gle",
}


def _prepare_one(raw: RawStartup, capture: PageCapture) -> tuple[Prepared | None, int, str | None]:
    clean_name, name_hits = scrub_text(raw.name)
    raw.name = clean_name or raw.name
    source_description, source_hits = scrub_text(raw.description)
    source_hits += name_hits
    keep_blocked = capture.http_status == 403 and len(source_description) >= 40
    if not capture.ok and not keep_blocked:
        reason = capture.note or f"http {capture.http_status or 'unreachable'}"
        return None, source_hits, reason
    description = choose_description(source_description, capture.html)
    description, desc_hits = scrub_text(description)
    hits = source_hits + desc_hits
    if len(description) < 40:
        return None, hits, "description shorter than 40"
    domain = domain_of(capture.final_url if capture.ok else raw.website)
    if not domain:
        return None, hits, "missing domain"
    if domain in _SOCIAL_HOSTS or any(domain.endswith(f".{host}") for host in _SOCIAL_HOSTS):
        return None, hits, "social host is not a corporate website"
    if looks_like_incumbent(description, domain):
        return None, hits, "incumbent or government host"
    if raw.role in {"TR_CANDIDATE", "EU_CANDIDATE"} and _too_mature(raw):
        return None, hits, "not early stage"
    if raw.role != "METU70_PORTFOLIO" and is_off_thesis(raw.name, raw.one_liner or "", description, raw.tags):
        return None, hits, "off thesis"
    if looks_like_agency(raw.name, description) and raw.role != "METU70_PORTFOLIO":
        return None, hits, "non-product consultancy"
    page_vertical = classify_vertical(description, raw.tags)
    # Teknokent rows ship a legal name only. The company site has to carry the vertical,
    # otherwise a cookie banner under an aerospace name would pass.
    if raw.role == "TR_CANDIDATE" and len(source_description) < 40:
        vertical = page_vertical
    else:
        vertical = classify_vertical(f"{raw.name} {description} {' '.join(raw.tags)}", raw.tags)
    if vertical is None and raw.role == "METU70_PORTFOLIO":
        vertical = classify_vertical(f"{raw.name} {description}", raw.tags, minimum=1)
    if vertical is None:
        return None, hits, "outside target verticals"
    source_line = raw.one_liner if raw.one_liner and len(raw.one_liner) >= 24 else one_liner_from_text(description)
    one_liner, one_hits = scrub_text(source_line or description[:160])
    hits += one_hits
    if len(one_liner) < 12:
        one_liner = description[:160]
    description = strip_founder_clause(description)
    one_liner = strip_founder_clause(one_liner)
    programs = grant_programs(description, visible_text(capture.html))
    orgs = github_orgs(capture.html)
    page_signals = extract_webpage_signals(capture.html or "", raw.website)
    concepts = extract_concepts(raw.name, description, one_liner)
    note = capture.note
    if keep_blocked:
        note = note or "GET 403 with a source description"
    display_name, legal_name = normalize_company_name(raw.name)
    return (
        Prepared(
            raw=raw,
            domain=domain,
            vertical=vertical,
            display_name=display_name,
            legal_name=legal_name,
            description=description[:800],
            one_liner=one_liner[:180],
            tags=_tags(raw, description, vertical),
            website=capture.final_url if capture.final_url.startswith(("http://", "https://")) else raw.website,
            http_status=capture.http_status,
            verified_at=capture.fetched_at,
            verification_note=note,
            grant_programs=programs,
            github_org=orgs[0] if orgs else None,
            concepts=concepts,
            evidence_signals=list(page_signals["evidenceSignals"]),
            has_technical_docs=bool(page_signals["hasTechnicalDocs"]),
            has_pricing=bool(page_signals["hasPricingOrSelfServe"]),
            has_hiring_page=bool(page_signals["hasHiringSignal"]),
            compliance_badges=list(page_signals["complianceAndGrantBadges"]),
        ),
        hits,
        None,
    )


def _tags(raw: RawStartup, description: str, vertical: str) -> list[str]:
    values = [vertical, *raw.tags, *matched_terms(f"{raw.name} {description}")]
    cleaned: list[str] = []
    for value in values:
        text, hits = scrub_text(str(value))
        text = text.strip(" ,;/-")
        if hits or len(text) < 2 or len(text) > 48 or text in cleaned:
            continue
        cleaned.append(text)
    return cleaned[:8]


def _dedupe(rows: list[RawStartup], dropped: list[tuple[str, str, str]]) -> list[RawStartup]:
    chosen: dict[str, RawStartup] = {}
    for row in rows:
        domain = domain_of(row.website)
        if not domain:
            dropped.append((row.name, "", "invalid website"))
            continue
        current = chosen.get(domain)
        if current is None or _better(row, current):
            if current is not None:
                dropped.append((current.name, domain, f"duplicate of {row.role}"))
            chosen[domain] = row
        else:
            dropped.append((row.name, domain, f"duplicate of {current.role}"))
    return list(chosen.values())


def _dedupe_prepared(rows: list[Prepared], dropped: list[tuple[str, str, str]]) -> list[Prepared]:
    chosen: dict[str, Prepared] = {}
    for row in rows:
        current = chosen.get(row.domain)
        if current is None or _better(row.raw, current.raw):
            if current is not None:
                dropped.append((current.raw.name, current.domain, f"duplicate of {row.raw.role}"))
            chosen[row.domain] = row
        else:
            dropped.append((row.raw.name, row.domain, f"duplicate of {current.raw.role}"))
    return list(chosen.values())


def _better(candidate: RawStartup, current: RawStartup) -> bool:
    candidate_rank = PRIORITY[candidate.role]
    current_rank = PRIORITY[current.role]
    if candidate_rank != current_rank:
        return candidate_rank < current_rank
    return len(candidate.description) > len(current.description)


def _cap(rows: list[Prepared]) -> list[Prepared]:
    grouped: dict[str, list[Prepared]] = defaultdict(list)
    for row in rows:
        grouped[row.raw.role].append(row)
    picked: list[Prepared] = []
    for role, cap in ROLE_CAP.items():
        picked.extend(_stratify(grouped.get(role, []), cap))
    return picked


def _stratify(rows: list[Prepared], cap: int) -> list[Prepared]:
    buckets: dict[str, list[Prepared]] = {vertical: [] for vertical in VERTICALS}
    for row in rows:
        buckets.setdefault(row.vertical, []).append(row)
    for bucket in buckets.values():
        bucket.sort(key=lambda item: (len(item.grant_programs), len(item.description)), reverse=True)
    picked: list[Prepared] = []
    while len(picked) < cap and any(buckets.values()):
        for vertical in VERTICALS:
            bucket = buckets.get(vertical) or []
            if bucket:
                picked.append(bucket.pop(0))
            if len(picked) >= cap:
                break
    return picked


def _counts(rows: list[Prepared]) -> dict[str, int]:
    counts = {role: 0 for role in ROLE_FLOOR}
    for row in rows:
        counts[row.raw.role] = counts.get(row.raw.role, 0) + 1
    return counts


def _count_line(rows: list[Prepared]) -> str:
    counts = _counts(rows)
    return ", ".join(f"{role}={counts[role]}" for role in ROLE_FLOOR) + f", total={len(rows)}"


def _meets_quota(rows: list[Prepared]) -> bool:
    counts = _counts(rows)
    if any(counts[role] < floor for role, floor in ROLE_FLOOR.items()):
        return False
    return 120 <= len(rows) <= 160


def _technical_depth(description: str) -> float:
    blob = description.casefold()
    hits = sum(1 for term in _DEPTH_TERMS if term in blob)
    return round(min(1.0, hits / 4), 4)


def _founder_depth(description: str, team_size: int | None, github: float) -> float:
    score = _technical_depth(description)
    if team_size is not None and 2 <= team_size <= 30:
        score += 0.15
    score += 0.2 * github
    return round(min(1.0, score), 4)


def _attach_relations(rows: list[Prepared], vectors: np.ndarray) -> None:
    index_by_id = {id(row): index for index, row in enumerate(rows)}
    portfolio = [row for row in rows if row.raw.role == "METU70_PORTFOLIO"]
    candidates = [row for row in rows if row.raw.role in {"TR_CANDIDATE", "EU_CANDIDATE"}]
    references = [row for row in rows if row.raw.role == "YC_REF"]
    portfolio_vecs = _stack(vectors, portfolio, index_by_id)
    candidate_vecs = _stack(vectors, candidates, index_by_id)
    reference_vecs = _stack(vectors, references, index_by_id)

    if len(candidates) and len(portfolio):
        matrix = _bounded_matrix(candidate_vecs, portfolio_vecs)
        for local_index, candidate in enumerate(candidates):
            scores = matrix[local_index]
            best = int(np.argmax(scores))
            score = float(scores[best])
            portfolio_row = portfolio[best]
            status = overlap_status(score, candidate.vertical == portfolio_row.vertical)
            explanation_tr, explanation_en = portfolio_explanation(status, portfolio_row.display_name, score)
            candidate.overlap = OverlapInfo(
                status=status,
                closestPortfolioName=portfolio_row.display_name,
                closestPortfolioId=_record_id(portfolio_row.domain),
                closestPortfolioScore=round(score, 6),
                sameVertical=candidate.vertical == portfolio_row.vertical,
                sharedConcepts=shared_concepts(candidate.concepts, portfolio_row.concepts),
                explanationTr=explanation_tr,
                explanationEn=explanation_en,
            )
    else:
        for candidate in candidates:
            explanation_tr, explanation_en = portfolio_explanation("NEW_THESIS_EXPANSION", None, 0.0)
            candidate.overlap = OverlapInfo(
                status="NEW_THESIS_EXPANSION",
                closestPortfolioName=None,
                closestPortfolioId=None,
                closestPortfolioScore=None,
                sameVertical=False,
                explanationTr=explanation_tr,
                explanationEn=explanation_en,
            )

    if len(references) and len(candidates):
        matrix = _bounded_matrix(reference_vecs, candidate_vecs)
        for local_index, reference in enumerate(references):
            scores = matrix[local_index]
            order = np.argsort(scores)[::-1][:3]
            rivals = []
            for rival_index in order:
                rival = candidates[int(rival_index)]
                rival_score = float(scores[int(rival_index)])
                rivals.append(
                    {
                        "id": _record_id(rival.domain),
                        "displayName": rival.display_name,
                        "country": rival.raw.country,
                        "website": rival.website,
                        "similarity": round(rival_score, 6),
                        "sharedConcepts": shared_concepts(reference.concepts, rival.concepts),
                    }
                )
            local = candidates[int(order[0])]
            score = float(scores[int(order[0])])
            reference.profile = build_profile(
                name=reference.display_name,
                vertical=reference.vertical,
                one_liner=reference.one_liner,
                description=reference.description,
                closest_name=local.display_name,
                closest_id=_record_id(local.domain),
                closest_website=local.website,
                closest_country=local.raw.country,
                closest_similarity=score,
                rivals=rivals,
                concepts=reference.concepts,
            )
    else:
        for reference in references:
            reference.profile = build_profile(
                name=reference.display_name,
                vertical=reference.vertical,
                one_liner=reference.one_liner,
                description=reference.description,
                closest_name=None,
                closest_id=None,
                closest_website=None,
                closest_country=None,
                closest_similarity=0.0,
                concepts=reference.concepts,
            )


def _stack(vectors: np.ndarray, rows: list[Prepared], index_by_id: dict[int, int]) -> np.ndarray:
    if not rows:
        return np.zeros((0, vectors.shape[1]))
    return np.stack([vectors[index_by_id[id(row)]] for row in rows])


def _bounded_matrix(left: np.ndarray, right: np.ndarray) -> np.ndarray:
    left_norm = np.linalg.norm(left, axis=1, keepdims=True)
    right_norm = np.linalg.norm(right, axis=1, keepdims=True)
    left_norm[left_norm == 0] = 1.0
    right_norm[right_norm == 0] = 1.0
    return np.clip((left / left_norm) @ (right / right_norm).T, 0.0, 1.0)


def _record_id(domain: str) -> str:
    return domain.replace(".", "-")


def _to_record(row: Prepared, coord: np.ndarray, cluster_id: str) -> StartupRecord:
    payload = row.github_payload
    github_score = momentum_from_github(payload)
    grant = grant_score(row.grant_programs)
    technical = _technical_depth(row.description)
    stage = stage_fit(row.raw.stage)
    momentum = composite_momentum(
        github=github_score,
        grant=grant,
        technical=technical,
        team_size=row.raw.team_size,
        stage=stage,
        hiring=row.raw.is_hiring,
    )
    github = None
    if payload and payload.get("metricsStatus") != "not_found":
        github = GithubSignal(
            org=str(payload.get("org") or row.github_org or ""),
            profileUrl=str(payload.get("profileUrl") or f"https://github.com/{payload.get('org')}"),
            publicRepoCount=payload.get("publicRepoCount"),
            totalStars=payload.get("totalStars"),
            lastPushAt=payload.get("lastPushAt"),
            languages=[str(item) for item in payload.get("languages") or [] if isinstance(item, str)][:6],
            metricsStatus=payload.get("metricsStatus") or "link_only",
        )
    evidence = list(row.evidence_signals)
    if github and github.metricsStatus in {"ok", "link_only", "rate_limited"}:
        evidence.append({"label": "GitHub", "sourceUrl": github.profileUrl, "category": "github"})
    for program in row.grant_programs:
        if not any(item.get("label") == program for item in evidence):
            evidence.append({"label": program, "sourceUrl": row.website, "category": "compliance"})
    overlap = getattr(row, "overlap", None)
    profile = getattr(row, "profile", None)
    return StartupRecord(
        id=_record_id(row.domain),
        name=row.display_name,
        displayName=row.display_name,
        legalName=row.legal_name,
        role=row.raw.role,  # type: ignore[arg-type]
        website=row.website,
        domain=row.domain,
        country=row.raw.country,
        region=row.raw.region,  # type: ignore[arg-type]
        vertical=row.vertical,  # type: ignore[arg-type]
        tags=row.tags,
        oneLiner=row.one_liner,
        description=row.description,
        batch=row.raw.batch,
        stage=row.raw.stage,
        teamSize=row.raw.team_size,
        sourceName=row.raw.source_name,
        sourceUrl=row.raw.source_url,
        fetchedAt=row.raw.fetched_at,
        verifiedAt=row.verified_at,
        httpStatus=row.http_status,
        verificationNote=row.verification_note,
        signals=Signals(
            grantTraction=grant,
            githubMomentum=github_score,
            momentum=momentum,
            founderDepth=_founder_depth(row.description, row.raw.team_size, github_score),
            stageFit=stage,
            grantPrograms=row.grant_programs,
            github=github,
        ),
        coordinates={"x": round(float(coord[0]), 2), "y": round(float(coord[1]), 2)},
        clusterId=cluster_id,
        embedding=row.embedding,
        concepts=row.concepts,
        evidenceSignals=evidence,
        hasTechnicalDocs=row.has_technical_docs,
        hasPricingOrSelfServe=row.has_pricing,
        hasHiringSignal=row.has_hiring_page or bool(row.raw.is_hiring),
        complianceAndGrantBadges=row.compliance_badges,
        redFlags=[BilingualText.model_validate(item) for item in row.red_flags],
        screeningQuestions=[BilingualText.model_validate(item) for item in row.screening_questions],
        overlap=overlap,
        ventureStudio=profile,
    )


def main() -> None:
    try:
        code = asyncio.run(_run())
    except Exception as exc:  # noqa: BLE001
        _log(f"pipeline failed: {type(exc).__name__}: {exc}")
        raise
    sys.exit(code)


if __name__ == "__main__":
    main()
