"""Validate the payload and write dataset.json plus the audit report."""

from __future__ import annotations

import json
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from src.models import (
    ClusterRecord,
    DatasetFile,
    DatasetMeta,
    Methodology,
    SourceAudit,
    StartupRecord,
)

PIPELINE_VERSION = "1.0.0"
METHODOLOGY = Methodology(
    similarity="max(0, cosine(l2(e_a), l2(e_b)))",
    composite="sum(weight_i * factor_i) * 100, with weights normalized to 1",
    overlap=(
        ">=0.80 OVERLAP_RISK; >=0.40 and <0.80 and same vertical TECH_OR_CUSTOMER_SYNERGY; "
        "else NEW_THESIS_EXPANSION"
    ),
    gapScore="1 - closestLocalSimilarity, similarity clamped to [0, 1]",
    founderFit=(
        "50*gapScore + 30*localizationFitScore + capitalFit(0..12) + gtmFit(0..8) "
        "+ mvpSlack(0..8) + optionalSkillOverlap(0|18), proportionally scaled to 100 when raw sum > 100"
    ),
    pii="Emails, phone numbers, checksum-valid TCKN values, and personal social profile URLs are stripped before export.",
    tracking="The terminal sets no analytics cookies and loads no third-party trackers. Fonts are self-hosted at build time.",
)


def write_dataset(
    *,
    startups: list[StartupRecord],
    clusters: list[ClusterRecord],
    sources: list[SourceAudit],
    dataset_path: Path,
    audit_path: Path,
    dropped: list[tuple[str, str, str]],
    notes: list[str],
    pii_hits: int,
) -> DatasetFile:
    counts = Counter(record.role for record in startups)
    meta = DatasetMeta(
        generatedAt=datetime.now(UTC).isoformat(),
        pipelineVersion=PIPELINE_VERSION,
        embeddingModel="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
        projection="umap",
        counts={
            "total": len(startups),
            "YC_REF": counts.get("YC_REF", 0),
            "METU70_PORTFOLIO": counts.get("METU70_PORTFOLIO", 0),
            "TR_CANDIDATE": counts.get("TR_CANDIDATE", 0),
            "EU_CANDIDATE": counts.get("EU_CANDIDATE", 0),
        },
        sources=sources,
        methodology=METHODOLOGY,
    )
    payload = DatasetFile(meta=meta, clusters=clusters, startups=startups)
    dataset_path.parent.mkdir(parents=True, exist_ok=True)
    encoded = payload.model_dump(mode="json")
    temporary = dataset_path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(encoded, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(dataset_path)
    audit_path.parent.mkdir(parents=True, exist_ok=True)
    audit_path.write_text(_audit(meta, dropped, notes, pii_hits), encoding="utf-8")
    return payload


def _audit(meta: DatasetMeta, dropped: list[tuple[str, str, str]], notes: list[str], pii_hits: int) -> str:
    lines = [
        "# DeepTech dataset audit",
        "",
        f"- Generated: `{meta.generatedAt}`",
        f"- Pipeline: `{meta.pipelineVersion}`",
        f"- Embeddings: `{meta.embeddingModel}`",
        f"- Projection: `{meta.projection}`",
        f"- PII tokens stripped during prepare: `{pii_hits}`",
        "",
        "## Counts",
        "",
        f"- Total: {meta.counts.get('total', 0)}",
        f"- YC_REF: {meta.counts.get('YC_REF', 0)}",
        f"- METU70_PORTFOLIO: {meta.counts.get('METU70_PORTFOLIO', 0)}",
        f"- TR_CANDIDATE: {meta.counts.get('TR_CANDIDATE', 0)}",
        f"- EU_CANDIDATE: {meta.counts.get('EU_CANDIDATE', 0)}",
        "",
        "## Sources",
        "",
    ]
    for source in meta.sources:
        lines.append(
            f"- {source.name}: HTTP {source.httpStatus}, records {source.recordCount}, "
            f"fetched {source.fetchedAt}, `{source.url}`"
        )
    lines.extend(["", "## Connector notes", ""])
    lines.extend(f"- {note}" for note in notes) if notes else lines.append("- none")
    lines.extend(["", "## Dropped", ""])
    reason_counts = Counter(reason for _, _, reason in dropped)
    for reason, count in reason_counts.most_common():
        lines.append(f"- {reason}: {count}")
    lines.append("")
    for name, domain, reason in dropped[:120]:
        safe_name = name.replace("|", "/")[:80]
        lines.append(f"- `{domain or '-'}` {safe_name} — {reason}")
    lines.extend(
        [
            "",
            "## Rules",
            "",
            "- No invented companies. Rows without a live public source were not filled in.",
            "- Website checks use http/https only, block private addresses, cap the body at 2MB, and allow at most 3 redirects.",
            "- METU70 count matches companies with a public description and website on the portfolio page.",
            "- Venture-studio prose is a deterministic heuristic unless `copySource` is `llm`.",
            "",
        ]
    )
    return "\n".join(lines)
