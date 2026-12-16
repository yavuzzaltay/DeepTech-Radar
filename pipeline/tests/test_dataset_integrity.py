import json
import re
from collections import Counter
from pathlib import Path

import numpy as np
from src.compute.similarity_and_overlap import bounded_similarity
from src.verify.pii_guard import FORBIDDEN_KEYS, scrub_text

DATASET = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "dataset.json"
ROLES = ("YC_REF", "METU70_PORTFOLIO", "TR_CANDIDATE", "EU_CANDIDATE")
FLOORS = {"YC_REF": 35, "METU70_PORTFOLIO": 1, "TR_CANDIDATE": 30, "EU_CANDIDATE": 35}


def _walk(value, visit):
    if isinstance(value, dict):
        for key, item in value.items():
            visit(key, item)
            _walk(item, visit)
    elif isinstance(value, list):
        for item in value:
            _walk(item, visit)


def test_generated_dataset_is_real_and_clean() -> None:
    assert DATASET.exists(), "run python -m src.run_pipeline before the integrity test"
    payload = json.loads(DATASET.read_text(encoding="utf-8"))
    startups = payload["startups"]
    counts = Counter(row["role"] for row in startups)
    assert 120 <= len(startups) <= 160
    for role, floor in FLOORS.items():
        assert counts[role] >= floor, f"{role}={counts[role]}"
    domains = [row["domain"] for row in startups]
    assert len(domains) == len(set(domains))
    similarities = []
    for row in startups:
        assert row["website"].startswith(("http://", "https://"))
        assert row["sourceUrl"].startswith(("http://", "https://"))
        assert row["sourceName"] and row["fetchedAt"]
        assert 100 <= row["httpStatus"] <= 599
        assert len(row["description"]) >= 40
        assert len(row["embedding"]) == 384
        assert any(abs(value) > 1e-6 for value in row["embedding"])
        assert 0 <= row["coordinates"]["x"] <= 100
        assert 0 <= row["coordinates"]["y"] <= 100
        assert row["domain"]
        blob, hits = scrub_text(json.dumps(row, ensure_ascii=False))
        assert hits == 0, blob[:180]
        if row["role"] in {"TR_CANDIDATE", "EU_CANDIDATE"}:
            assert row["overlap"] is not None
        if row["role"] == "YC_REF":
            studio = row["ventureStudio"]
            assert studio is not None
            assert abs(studio["gapScore"] - (1 - studio["closestLocalSimilarity"])) < 1e-4
            similarities.append(studio["closestLocalSimilarity"])
    assert len(set(round(value, 3) for value in similarities)) > 1
    assert all("Tire Swing" not in row["displayName"] for row in startups)
    for row in startups:
        shown = row["displayName"].upper()
        assert "LİMİTED ŞİRKETİ" not in shown
        assert "SANAYİ VE TİCARET" not in shown
        assert 0.12 <= row["signals"]["momentum"] <= 0.96
    tr = [row for row in startups if row["role"] == "TR_CANDIDATE"]
    yc = [row for row in startups if row["role"] == "YC_REF"]
    tr_vecs = np.asarray([row["embedding"] for row in tr], dtype=np.float64)
    yc_vecs = np.asarray([row["embedding"] for row in yc], dtype=np.float64)
    best = 0.0
    for left in tr_vecs:
        for right in yc_vecs:
            best = max(best, bounded_similarity(left, right))
    assert best > 0.45

    def _visit(key, item):
        assert str(key).casefold().replace("_", "") not in FORBIDDEN_KEYS
        if isinstance(item, str):
            assert not re.search(r"linkedin\.com/in/", item, re.I)

    clusters = payload["clusters"]
    assert len({c["clusterLabelTr"] for c in clusters}) == len(clusters)
    assert len({c["clusterLabelEn"] for c in clusters}) == len(clusters)
    assert all("cloudflareaccess.com" not in row["domain"] for row in startups)
    assert all(len(row["country"]) > 2 for row in startups)
    _walk(payload, _visit)
