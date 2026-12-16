"""Glossary concepts shared by two product descriptions."""

from __future__ import annotations

import re

_GLOSSARY: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("edge-inference", (r"edge inference", r"edge ai", r"on-device", r"uçta", r"jetson", r"onboard autonomous")),
    ("anomaly-detection", (r"\banomaly\b", r"\banomali\b", r"outlier detection", r"threat detection", r"tehdit tespit")),
    ("zero-trust", (r"zero trust", r"zero-trust", r"\bvault\b", r"least privilege", r"privileged access")),
    ("ot-ics", (r"\bscada\b", r"\bics\b", r"ot security", r"operational technology")),
    ("cloud-security", (r"cloud security", r"\bcspm\b", r"\bcnapp\b", r"\bappsec\b", r"devsecops", r"vulnerability", r"zafiyet")),
    ("identity", (r"\bidentity\b", r"\bsso\b", r"authentication", r"kimlik", r"access to saas")),
    ("cryptography", (r"cryptograph", r"kriptograf", r"\bmpc\b", r"post-quantum", r"şifreleme")),
    ("ai-security", (r"agent security", r"ai security", r"prompt injection", r"runtime security", r"social engineering", r"siber güvenlik")),
    ("drone-autonomy", (r"\bdrone\b", r"\buav\b", r"\biha\b", r"autonomous flight", r"unmanned", r"insansız", r"airship")),
    ("electronic-warfare", (r"electronic warfare", r"elektronik harp", r"\bpnt\b", r"\bgnss\b", r"\bahrs\b", r"avionics", r"aviyonik")),
    ("space-satcom", (r"\bsatellite\b", r"\buydu\b", r"\bradom\b", r"antenna", r"anten", r"satcom", r"\borbit\b")),
    ("radar-sensing", (r"\bradar\b", r"\blidar\b", r"sensor fusion", r"hyperspectral", r"elektro-\s*optik", r"electro-optic", r"acoustic metamaterial")),
    ("grid-optimization", (r"\bgrid\b", r"şebeke", r"load forecast", r"energy management", r"enerji yönetim", r"smart meter", r"utilities")),
    ("battery-storage", (r"\bbattery\b", r"batarya", r"storage system", r"ev charging", r"enerji depolama")),
    ("solar-hydrogen", (r"\bsolar\b", r"güneş", r"wind turbine", r"rüzgar", r"\bhydrogen\b", r"hidrojen", r"electrolyzer", r"elektroliz", r"yenilenebilir", r"renewable")),
    ("climate-materials", (r"mycelium", r"\bcarbon\b", r"\bmaterials\b", r"iklim", r"nanoteknoloji", r"nanotechnology", r"graphene", r"grafen", r"fermentation", r"kompozit")),
    ("industrial-vision", (r"computer vision", r"machine vision", r"görüntü", r"\binspection\b", r"yapay görme", r"video ai", r"3d imager")),
    ("robotics", (r"\brobot\b", r"robotic", r"manipulator", r"humanoid")),
    ("digital-twin", (r"digital twin", r"dijital ikiz", r"simulation", r"simülasyon", r"physics-based")),
    ("embedded-silicon", (r"\bfpga\b", r"semiconductor", r"yarı iletken", r"custom silicon", r"gömülü", r"\bembedded\b", r"power electronics")),
    ("predictive-maintenance", (r"predictive maintenance", r"predictive maintanance", r"kestirimci bakım", r"prevent downtime", r"condition monitoring")),
    ("ai-infrastructure", (r"\binference\b", r"\bgpu\b", r"model serving", r"\bmlops\b", r"neocloud", r"world models")),
    ("erp-integration", (r"\berp\b", r"\bmes\b", r"scada integration")),
    ("grant-rd", (r"tübitak", r"tubitak", r"\bhorizon\b", r"\beic\b", r"\bkosgeb\b")),
)


def extract_concepts(*texts: str, limit: int = 6) -> list[str]:
    blob = " ".join(texts).casefold()
    found: list[str] = []
    for concept, needles in _GLOSSARY:
        if any(re.search(needle, blob) for needle in needles):
            found.append(concept)
        if len(found) >= limit:
            break
    return found


def shared_concepts(left: list[str], right: list[str], limit: int = 4) -> list[str]:
    shared = [item for item in left if item in right]
    return shared[:limit]
