"""Sentence-transformer embeddings for product text."""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np

MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


class EmbeddingEngine:
    model_name = MODEL_NAME

    def __init__(self, cache_dir: Path) -> None:
        cache_dir.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("HF_HOME", str(cache_dir / "hf"))
        os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
        os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

    def embed(self, texts: list[str]) -> np.ndarray:
        from sentence_transformers import SentenceTransformer

        model = SentenceTransformer(MODEL_NAME)
        vectors = model.encode(
            texts,
            normalize_embeddings=True,
            show_progress_bar=False,
            convert_to_numpy=True,
        )
        array = np.asarray(vectors, dtype=np.float64)
        if array.ndim != 2 or array.shape[1] != 384:
            raise RuntimeError(f"expected 384-d embeddings, got {array.shape}")
        return array


def build_embedding_text(
    *,
    display_name: str,
    vertical: str,
    tags: list[str],
    one_liner: str,
    description: str,
    concepts: list[str] | None = None,
) -> str:
    """English concept tokens first so TR and EN rows meet on technology, not language."""
    concept_line = " ".join(concepts or [])
    subsector = next((tag for tag in tags if tag and tag != vertical), "")
    clean = " ".join(description.split())
    lead = " ".join(one_liner.split())
    return f"{concept_line}. {vertical}. {subsector}. {display_name}. {lead}. {clean}"[:900]
