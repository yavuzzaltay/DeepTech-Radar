"""Cosine similarity, portfolio overlap, and inverse-gap math."""

from __future__ import annotations

import numpy as np

OVERLAP_RISK = "OVERLAP_RISK"
TECH_OR_CUSTOMER_SYNERGY = "TECH_OR_CUSTOMER_SYNERGY"
NEW_THESIS_EXPANSION = "NEW_THESIS_EXPANSION"
ECOSYSTEM_SYNERGY = TECH_OR_CUSTOMER_SYNERGY
NEUTRAL = NEW_THESIS_EXPANSION


def cosine_similarity(left: np.ndarray, right: np.ndarray) -> float:
    left_norm = float(np.linalg.norm(left))
    right_norm = float(np.linalg.norm(right))
    if left_norm == 0.0 or right_norm == 0.0:
        return 0.0
    value = float(np.dot(left, right) / (left_norm * right_norm))
    if value > 1.0:
        return 1.0
    if value < -1.0:
        return -1.0
    return value


def bounded_similarity(left: np.ndarray, right: np.ndarray) -> float:
    """Display similarity used by overlap and gap math. Negative cosine counts as 0."""
    return max(0.0, cosine_similarity(left, right))


def overlap_status(score: float, same_vertical: bool) -> str:
    if score >= 0.80:
        return OVERLAP_RISK
    if score >= 0.40 and same_vertical:
        return TECH_OR_CUSTOMER_SYNERGY
    return NEW_THESIS_EXPANSION


def portfolio_explanation(status: str, name: str | None, score: float) -> tuple[str, str]:
    company = name or "METU70"
    pct = f"{score * 100:.0f}"
    if status == OVERLAP_RISK:
        return (
            f"{company} ile %{pct} benzerlik doğrudan ürün çakışmasıdır.",
            f"{pct}% similarity to {company} is a direct product overlap.",
        )
    if status == TECH_OR_CUSTOMER_SYNERGY:
        return (
            f"{company} ile aynı dikeyde %{pct} benzerlik tamamlayıcı bir katman olabilir.",
            f"{pct}% similarity to {company} in the same vertical can be a complementary layer.",
        )
    return (
        f"{company} portföyüne göre %{pct} benzerlik yeni bir tez genişlemesidir.",
        f"{pct}% similarity versus {company} is a new thesis expansion.",
    )


def gap_score(closest_local_similarity: float) -> float:
    clamped = min(1.0, max(0.0, closest_local_similarity))
    return round(1.0 - clamped, 6)


def pairwise_max(sources: np.ndarray, targets: np.ndarray) -> np.ndarray:
    """For each source row, the max bounded cosine against target rows."""
    if len(sources) == 0 or len(targets) == 0:
        return np.zeros(len(sources), dtype=np.float64)
    source_norm = np.linalg.norm(sources, axis=1, keepdims=True)
    target_norm = np.linalg.norm(targets, axis=1, keepdims=True)
    source_norm[source_norm == 0] = 1.0
    target_norm[target_norm == 0] = 1.0
    matrix = (sources / source_norm) @ (targets / target_norm).T
    matrix = np.clip(matrix, 0.0, 1.0)
    return matrix.max(axis=1)


def similarity_variance(vectors: np.ndarray) -> float:
    if len(vectors) < 3:
        return 0.0
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    normalized = vectors / norms
    sample = normalized[: min(40, len(normalized))]
    matrix = np.clip(sample @ sample.T, -1.0, 1.0)
    upper = matrix[np.triu_indices(len(sample), k=1)]
    if upper.size == 0:
        return 0.0
    return float(np.var(upper))
