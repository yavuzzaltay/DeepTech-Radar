"""UMAP projection and sub-sector density."""

from __future__ import annotations

import re

import numpy as np

from src.classify import VERTICALS


def project_umap(vectors: np.ndarray) -> np.ndarray:
    import umap

    neighbors = min(15, max(2, len(vectors) - 1))
    reducer = umap.UMAP(
        n_components=2,
        n_neighbors=neighbors,
        min_dist=0.1,
        metric="cosine",
        random_state=42,
        init="random",
        n_jobs=1,
        compatibility_layout=True,
    )
    coords = np.asarray(reducer.fit_transform(vectors), dtype=np.float64)
    scaled = np.column_stack([_scale(coords[:, 0]), _scale(coords[:, 1])])
    return np.clip(scaled, 0.0, 100.0)


def cluster_labels(vectors: np.ndarray, verticals: list[str], roles: list[str], tags: list[list[str]]) -> tuple[list[str], list[dict]]:
    from sklearn.cluster import KMeans

    count = min(12, max(4, len(vectors) // 11))
    count = min(count, len(vectors))
    model = KMeans(n_clusters=count, random_state=42, n_init=10)
    assignments = [int(value) for value in model.fit_predict(vectors)]

    # Merge tiny micro-clusters (<3 members) into their nearest cosine neighbor when dataset is large.
    if len(vectors) >= 12:
        assignments = _merge_small_clusters(vectors, assignments, min_size=3)

    active_ids = sorted(set(assignments))
    # Assign larger clusters first so primary sub-sector names go to the main clusters.
    ordered_ids = sorted(
        active_ids,
        key=lambda cid: sum(1 for assigned in assignments if assigned == cid),
        reverse=True,
    )
    used_en: set[str] = set()
    chosen_labels: dict[int, tuple[str, str, str]] = {}
    for cid in ordered_ids:
        members = [i for i, assigned in enumerate(assignments) if assigned == cid]
        vertical = _majority([verticals[i] for i in members]) or VERTICALS[0]
        tag = _top_tag(members, tags, vertical)
        label_en, label_tr = _unique_subsector(vertical, tag, [tags[i] for i in members], used_en)
        used_en.add(label_en)
        chosen_labels[cid] = (vertical, label_en, label_tr)

    clusters: list[dict] = []
    labels: list[str] = [""] * len(vectors)
    for new_index, cid in enumerate(active_ids):
        members = [i for i, assigned in enumerate(assignments) if assigned == cid]
        vertical, label_en, label_tr = chosen_labels[cid]
        cluster_id = f"c{new_index}"
        yc_count = sum(1 for i in members if roles[i] == "YC_REF")
        eu_count = sum(1 for i in members if roles[i] == "EU_CANDIDATE")
        tr_side = sum(1 for i in members if roles[i] in {"TR_CANDIDATE", "METU70_PORTFOLIO"})
        yc_eu = yc_count + eu_count
        density = (yc_eu - tr_side) / max(1, yc_eu + tr_side)
        gap_ratio = round(float(density), 4)
        clusters.append(
            {
                "id": cluster_id,
                "label": label_en,
                "vertical": vertical,
                "ycEuCount": yc_eu,
                "trCount": tr_side,
                "densityGap": gap_ratio,
                "clusterLabelTr": label_tr,
                "clusterLabelEn": label_en,
                "ycCount": yc_count,
                "euCount": eu_count,
                "gapRatio": gap_ratio,
            }
        )
        for index in members:
            labels[index] = cluster_id
    return labels, clusters


def _merge_small_clusters(vectors: np.ndarray, assignments: list[int], *, min_size: int = 3) -> list[int]:
    merged = list(assignments)
    while True:
        counts: dict[int, int] = {}
        for cid in merged:
            counts[cid] = counts.get(cid, 0) + 1
        if len(counts) <= 4:
            break
        small = [cid for cid, size in counts.items() if size < min_size]
        if not small:
            break
        target_small = min(small, key=lambda cid: (counts[cid], cid))
        large = [cid for cid in counts if cid != target_small]
        small_vec = vectors[[i for i, cid in enumerate(merged) if cid == target_small]].mean(axis=0)
        small_norm = float(np.linalg.norm(small_vec)) or 1.0
        best_cid = large[0]
        best_sim = -2.0
        for candidate_cid in large:
            cand_vec = vectors[[i for i, cid in enumerate(merged) if cid == candidate_cid]].mean(axis=0)
            cand_norm = float(np.linalg.norm(cand_vec)) or 1.0
            sim = float(np.dot(small_vec, cand_vec) / (small_norm * cand_norm))
            if sim > best_sim:
                best_sim = sim
                best_cid = candidate_cid
        merged = [best_cid if cid == target_small else cid for cid in merged]
    return merged


def _scale(values: np.ndarray) -> np.ndarray:
    low = float(values.min())
    high = float(values.max())
    if high - low < 1e-9:
        return np.full(values.shape, 50.0)
    return (values - low) / (high - low) * 100.0


def _majority(values: list[str]) -> str | None:
    if not values:
        return None
    return max(set(values), key=values.count)


_SUBSECTORS: dict[str, tuple[tuple[tuple[str, ...], str, str], ...]] = {
    "Cybersecurity": (
        ((r"\bot-ics\b", r"\bscada\b", r"\bics\b"), "OT/ICS Security", "OT/ICS Güvenliği"),
        ((r"cryptograph", r"kriptograf", r"post-quantum"), "Cryptography & Post-Quantum", "Kriptografi ve Kuantum Sonrası"),
        ((r"ai-security", r"agent security", r"runtime security"), "AI & Runtime Security", "Yapay Zekâ ve Çalışma Zamanı Güvenliği"),
        ((r"zero-trust", r"\bidentity\b"), "Zero Trust & Identity", "Zero Trust ve Kimlik"),
        ((r"cloud-security", r"\bappsec\b"), "Cloud & Application Security", "Bulut ve Uygulama Güvenliği"),
    ),
    "Defense/Dual-Use": (
        ((r"drone", r"\buav\b", r"\biha\b"), "Autonomous Systems & Drones", "Otonom Sistemler ve İHA"),
        ((r"electronic-warfare", r"avionics", r"elektronik harp", r"aviyonik"), "Avionics & Electronic Warfare", "Aviyonik ve Elektronik Harp"),
        ((r"space-satcom", r"\bradar\b", r"\blidar\b", r"satellite", r"uydu"), "Sensing & Space Systems", "Algılama ve Uzay Sistemleri"),
        ((r"climate-materials", r"kompozit", r"metamaterial"), "Defense Materials & Structures", "Savunma Malzemeleri ve Yapılar"),
    ),
    "Energy & Climate Tech": (
        ((r"solar-hydrogen", r"solar", r"güneş", r"hydrogen", r"hidrojen", r"wind", r"rüzgar"), "Solar, Wind & Hydrogen", "Güneş, Rüzgâr ve Hidrojen"),
        ((r"battery-storage", r"battery", r"batarya"), "Battery & Energy Storage", "Batarya ve Enerji Depolama"),
        ((r"embedded-silicon", r"electrolyzer", r"smart-grid", r"akıllı şebeke"), "Smart Grid & Power Electronics", "Akıllı Şebeke ve Güç Elektroniği"),
        ((r"grid-optimization", r"grid", r"şebeke"), "Grid Operations & Flexibility", "Şebeke Operasyonu ve Esneklik"),
        ((r"climate-materials", r"mycelium", r"carbon"), "Climate & Bio-Materials", "İklim ve Biyo-Malzemeler"),
    ),
    "Industrial AI": (
        ((r"industrial-vision", r"\bvision\b", r"görüntü"), "Industrial Vision", "Endüstriyel Görüntü"),
        ((r"\brobotics\b", r"robot"), "Robotics & Motion", "Robotik ve Hareket"),
        ((r"digital-twin", r"simulation", r"simülasyon"), "Digital Twin & Simulation", "Dijital İkiz ve Simülasyon"),
        ((r"embedded-silicon", r"edge-inference", r"\bfpga\b", r"semiconductor"), "Edge AI & Embedded Silicon", "Uç Yapay Zekâ ve Yarı İletken"),
        ((r"predictive-maintenance", r"ai-infrastructure"), "Plant AI & Maintenance", "Tesis Yapay Zekâsı ve Bakım"),
    ),
}

_DEFAULTS: dict[str, tuple[str, str]] = {
    "Cybersecurity": ("Application Security", "Uygulama Güvenliği"),
    "Defense/Dual-Use": ("Dual-Use Systems", "Çift Kullanım Sistemleri"),
    "Energy & Climate Tech": ("Climate Systems", "İklim Sistemleri"),
    "Industrial AI": ("Industrial Software", "Endüstriyel Yazılım"),
}


def _ranked_subsectors(vertical: str, tag: str, member_tags: list[list[str]]) -> list[tuple[str, str]]:
    tokens = [tag.casefold(), *[item.casefold() for group in member_tags for item in group]]
    scored: list[tuple[int, int, str, str]] = []
    for order, (patterns, english, turkish) in enumerate(_SUBSECTORS.get(vertical, ())):
        hits = sum(1 for tok in tokens if any(re.search(pattern, tok) for pattern in patterns))
        if hits > 0:
            scored.append((hits, -order, english, turkish))
    scored.sort(reverse=True)
    ranked = [(en, tr) for _, _, en, tr in scored]
    default_pair = _DEFAULTS.get(vertical, (vertical, vertical))
    if default_pair not in ranked:
        ranked.append(default_pair)
    for _, english, turkish in _SUBSECTORS.get(vertical, ()):
        if (english, turkish) not in ranked:
            ranked.append((english, turkish))
    return ranked


def _subsector(vertical: str, tag: str, member_tags: list[list[str]]) -> tuple[str, str]:
    return _ranked_subsectors(vertical, tag, member_tags)[0]


def _unique_subsector(
    vertical: str,
    tag: str,
    member_tags: list[list[str]],
    used_en: set[str],
) -> tuple[str, str]:
    candidates = _ranked_subsectors(vertical, tag, member_tags)
    for english, turkish in candidates:
        if english not in used_en:
            return english, turkish
    base_en, base_tr = candidates[0]
    suffix = 2
    while f"{base_en} {suffix}" in used_en:
        suffix += 1
    return f"{base_en} {suffix}", f"{base_tr} {suffix}"


def _top_tag(members: list[int], tags: list[list[str]], vertical: str) -> str:
    counts: dict[str, int] = {}
    for index in members:
        for tag in tags[index]:
            if tag == vertical or len(tag) < 3:
                continue
            counts[tag] = counts.get(tag, 0) + 1
    if not counts:
        return ""
    return max(counts, key=counts.get)
