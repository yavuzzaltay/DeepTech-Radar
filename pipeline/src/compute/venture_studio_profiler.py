"""Deterministic venture-studio profiles, with an optional cached LLM pass."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import httpx

from src.i18n.studio_copy import tr_grant
from src.models import BilingualText, LocalRival, VentureStudio
from src.verify.pii_guard import scrub_text

_HARDWARE = ("hardware", "satellite", "drone", "battery cell", "manufacturing equipment", "sensor module", "donanım", "robot arm")
_B2G = ("government", "ministry", "defence", "defense", "savunma", "military", "procurement", "kamu", "nato")
_DATA = ("erp", "integration", "on-prem", "legacy", "scada", "entegrasyon", "data warehouse")


def build_profile(
    *,
    name: str,
    vertical: str,
    one_liner: str,
    description: str,
    closest_name: str | None,
    closest_id: str | None,
    closest_website: str | None,
    closest_country: str | None,
    closest_similarity: float,
    rivals: list[dict] | None = None,
    concepts: list[str] | None = None,
) -> VentureStudio:
    text = f"{one_liner} {description}".casefold()
    hardware = any(token in text for token in _HARDWARE)
    b2g = any(token in text for token in _B2G) or vertical == "Defense/Dual-Use"
    data_barrier = any(token in text for token in _DATA)
    software = any(token in text for token in ("software", "saas", "api", "platform", "yazılım", "model", "ai "))
    problem = _problem_sentence(one_liner, description)
    fit = _continuous_fit(problem, vertical, software, hardware, b2g)
    weeks = _mvp_weeks(text, vertical)

    if b2g:
        friction = "Enterprise / B2G"
    elif software and not hardware:
        friction = "Low-Touch SME"
    else:
        friction = "Mid-Market B2B"

    gap = round(1.0 - min(1.0, max(0.0, closest_similarity)), 6)
    if hardware:
        reason = "High CapEx Hardware"
    elif b2g:
        reason = "Heavy B2G/Enterprise Cycle"
    elif data_barrier:
        reason = "Data/Integration Barrier"
    elif gap >= 0.35 and fit >= 0.5:
        reason = "Untapped Opportunity"
    else:
        reason = "Data/Integration Barrier"

    if vertical == "Cybersecurity":
        moats = ["KVKK / NIS2 / AI Act", "Local Infra Integration"]
    else:
        moats = ["Local Infra Integration", "Pricing Arbitrage"]

    software_first = software and not hardware
    concept_list = concepts or []
    angle, wedge, customers = _structured_copy(
        vertical, weeks, software_first, concept_list, closest_name, closest_similarity
    )
    grant = tr_grant(name, hardware=hardware)
    return VentureStudio(
        closestLocalName=closest_name,
        closestLocalId=closest_id,
        closestLocalWebsite=closest_website,
        closestLocalCountry=closest_country,
        closestLocalSimilarity=round(min(1.0, max(0.0, closest_similarity)), 6),
        gapScore=gap,
        localizationFitScore=fit,
        gapReason=reason,
        bootstrapViable=weeks <= 16 and friction != "Enterprise / B2G" and not hardware,
        estimatedMvpWeeks=weeks,
        salesFriction=friction,
        moatTriggers=moats,
        problemSummary=problem,
        localizationAngle=angle,
        wedgeMvp=wedge[:500],
        firstTenCustomers=customers[:500],
        softwareFirst=software_first,
        grantEligibility=grant,
        copySource="heuristic",
        topLocalRivals=[LocalRival.model_validate(item) for item in (rivals or [])[:3]],
        whyGapExists=_gap_code(reason),
        whyGapRationale=_rationale(name, reason),
        localizationMoats=_moat_pairs(vertical),
        wedgeMvpScope=BilingualText(
            tr=wedge,
            en=_structured_copy_en(vertical, weeks, software_first, concept_list, closest_name, closest_similarity)[1],
        ),
        cutFromV1=BilingualText(
            tr="V1'e tam platform, çoklu ülke ve özel donanım hattı alınmaz.",
            en="The full platform, multi-country rollout, and a custom hardware line stay out of V1.",
        ),
        suggestedLeanStack=_stack(software_first),
        estimatedMonthlyInfraUsd=80 if software_first else 900,
        firstTenCustomersPlaybook=BilingualText(
            tr=customers,
            en=_structured_copy_en(vertical, weeks, software_first, concept_list, closest_name, closest_similarity)[2],
        ),
        fundingFit=_funding(software_first, hardware, weeks, friction),
    )


def _gap_code(reason: str) -> str:
    return {
        "Untapped Opportunity": "UNTAPPED_OPPORTUNITY",
        "Heavy B2G/Enterprise Cycle": "HEAVY_B2G_CYCLE",
        "Data/Integration Barrier": "DATA_INTEGRATION_BARRIER",
        "High CapEx Hardware": "HIGH_CAPEX_HARDWARE",
    }.get(reason, "DATA_INTEGRATION_BARRIER")


def _rationale(name: str, reason: str) -> BilingualText:
    if reason == "Untapped Opportunity":
        return BilingualText(
            tr=f"{name} ürününe en yakın yerel kayıt zayıf. Boşluk metin benzerliğinden geliyor.",
            en=f"The nearest local record to {name} is weak. The gap comes from text similarity.",
        )
    if reason == "Heavy B2G/Enterprise Cycle":
        return BilingualText(
            tr=f"{name} kamu veya kurumsal satış döngüsü taşıyor.",
            en=f"{name} carries a public-sector or enterprise sales cycle.",
        )
    if reason == "High CapEx Hardware":
        return BilingualText(
            tr=f"{name} donanım sermayesi gerektiriyor.",
            en=f"{name} requires hardware capital.",
        )
    return BilingualText(
        tr=f"{name} mevcut sistemlere entegrasyon istiyor.",
        en=f"{name} needs integration into existing systems.",
    )


def _moat_pairs(vertical: str) -> list[BilingualText]:
    if vertical == "Cybersecurity":
        return [
            BilingualText(tr="KVKK / NIS2 / AI Act", en="KVKK / NIS2 / AI Act"),
            BilingualText(tr="Yerel altyapı entegrasyonu", en="Local infrastructure integration"),
        ]
    return [
        BilingualText(tr="Yerel sanayi / ERP entegrasyonu", en="Local industry / ERP integration"),
        BilingualText(tr="Fiyat arbitrajı", en="Pricing arbitrage"),
    ]


def _stack(software_first: bool) -> str:
    if software_first:
        return "TypeScript, Postgres, object storage"
    return "Edge gateway, MQTT, time-series database"


_PLATFORM = ("platform", "workflow", "erp", "suite", "operating system")
_HEAVY = (
    "robot",
    "drone",
    "battery",
    "turbine",
    "hardware",
    "satellite",
    "sensor module",
    "manufacturing equipment",
    "donanım",
)


def _mvp_weeks(text: str, vertical: str) -> int:
    """Software tools stay in 4-8 weeks, platforms in 8-14, hardware and field systems in 16-24."""
    software_signal = any(token in text for token in ("software", "saas", "api", "yazılım"))
    heavy_hits = sum(1 for token in _HEAVY if token in text)
    heavy = heavy_hits > 0 or (vertical in {"Energy & Climate Tech", "Defense/Dual-Use"} and not software_signal)
    spread = sum(ord(char) for char in text[:48]) % 5
    if heavy:
        return min(24, 16 + min(3, heavy_hits) + spread)
    if any(token in text for token in _PLATFORM):
        return min(14, 8 + min(2, sum(1 for token in _PLATFORM if token in text)) + (spread % 4))
    tool_hits = sum(1 for token in ("api", "audit", "scanner", "saas") if token in text)
    return min(8, 4 + min(2, tool_hits) + (spread % 3))


_CONCEPT_PHRASES = {
    "edge-inference": ("uçta çıkarım", "on-device inference"),
    "anomaly-detection": ("anomali tespiti", "anomaly detection"),
    "zero-trust": ("sıfır güven", "zero trust"),
    "ot-ics": ("operasyonel teknoloji güvenliği", "operational technology security"),
    "cloud-security": ("bulut güvenliği", "cloud security"),
    "identity": ("kimlik doğrulama", "identity"),
    "cryptography": ("kriptografi", "cryptography"),
    "ai-security": ("yapay zekâ güvenliği", "AI runtime security"),
    "drone-autonomy": ("otonom uçuş", "autonomous flight"),
    "electronic-warfare": ("aviyonik ve elektronik harp", "avionics and electronic warfare"),
    "space-satcom": ("uydu ve RF sistemleri", "satellite and RF systems"),
    "radar-sensing": ("radar ve lidar", "radar and lidar"),
    "grid-optimization": ("şebeke optimizasyonu", "grid optimization"),
    "battery-storage": ("batarya depolama", "battery storage"),
    "solar-hydrogen": ("güneş, rüzgâr ve hidrojen", "solar, wind, and hydrogen"),
    "climate-materials": ("iklim malzemeleri", "climate materials"),
    "industrial-vision": ("endüstriyel görüntü", "industrial vision"),
    "robotics": ("robotik", "robotics"),
    "digital-twin": ("dijital ikiz ve simülasyon", "digital twin and simulation"),
    "embedded-silicon": ("gömülü sistem ve yarı iletken", "embedded systems and silicon"),
    "predictive-maintenance": ("kestirimci bakım", "predictive maintenance"),
    "ai-infrastructure": ("model servisi", "model serving"),
    "erp-integration": ("ERP entegrasyonu", "ERP integration"),
    "grant-rd": ("Ar-Ge hibesi", "R&D grant"),
}


def _delivery_phrase(concept: str, software_first: bool, locale: str) -> str:
    hardware = (not software_first) or concept in {
        "drone-autonomy",
        "radar-sensing",
        "robotics",
        "battery-storage",
        "electronic-warfare",
        "space-satcom",
        "embedded-silicon",
    }
    api = concept in {"ai-infrastructure", "erp-integration", "edge-inference", "cryptography", "ai-security"}
    if locale == "tr":
        if hardware:
            return "saha cihazı"
        return "API veya SDK" if api else "SaaS iş akışı"
    if hardware:
        return "field device"
    return "API or SDK" if api else "SaaS workflow"


def _concept_phrase(concept: str, locale: str) -> str:
    pair = _CONCEPT_PHRASES.get(concept)
    if pair is None:
        return "çekirdek ürün" if locale == "tr" else "core product"
    return pair[0] if locale == "tr" else pair[1]


def _week_band(weeks: int) -> str:
    if weeks <= 8:
        return "4-8"
    if weeks <= 14:
        return "8-14"
    return "16-24"


def _structured_copy(
    vertical: str,
    weeks: int,
    software_first: bool,
    concepts: list[str],
    closest_name: str | None,
    closest_similarity: float,
) -> tuple[str, str, str]:
    key = concepts[0] if concepts else ""
    concept = _concept_phrase(key, "tr")
    rival = closest_name or "yerel kayıt"
    pct = int(round(closest_similarity * 100))
    delivery = _delivery_phrase(key, software_first, "tr")
    angle = f"Hedef kaldıraç: {concept}. En yakın yerel kayıt {rival}, benzerlik %{pct}."
    wedge = (
        f"Önerilen başlangıç: {delivery} için tek modül. Tahmini MVP: {_week_band(weeks)} hafta. "
        f"{rival} ile örtüşmeyen parça: {concept}."
    )
    customers = f"İlk alıcı, {rival} müşterisine yakın olup {concept} için {delivery} isteyen ekipler."
    return angle, wedge, customers


def _structured_copy_en(
    vertical: str,
    weeks: int,
    software_first: bool,
    concepts: list[str],
    closest_name: str | None,
    closest_similarity: float,
) -> tuple[str, str, str]:
    _ = vertical
    key = concepts[0] if concepts else ""
    concept = _concept_phrase(key, "en")
    rival = closest_name or "local record"
    pct = int(round(closest_similarity * 100))
    delivery = _delivery_phrase(key, software_first, "en")
    angle = f"Leverage: {concept}. Nearest local record {rival} at {pct}%."
    wedge = f"Suggested start: one module of the {delivery}. Estimated MVP: {_week_band(weeks)} weeks. Divergence from {rival}: {concept}."
    customers = f"First buyers sit near {rival} and want {concept} as a {delivery}."
    return angle, wedge, customers


def _funding(software_first: bool, hardware: bool, weeks: int, friction: str) -> str:
    if software_first and weeks <= 8 and friction != "Enterprise / B2G" and not hardware:
        return "BOOTSTRAP"
    if hardware or friction == "Enterprise / B2G":
        return "PRE_SEED_VC"
    return "TUBITAK_BIGG"


def _problem_sentence(one_liner: str, description: str) -> str:
    raw, _ = scrub_text(one_liner.strip() or description.strip())
    parts = [part.strip() for part in raw.replace("?", ".").split(".") if part.strip()]
    sentence = parts[0] if parts else raw
    if len(sentence) < 40 and len(parts) > 1:
        sentence = f"{sentence}. {parts[1]}"
    sentence = sentence[:220].strip()
    return sentence or "Kamuya açık ürün cümlesi kısa."


def _continuous_fit(problem: str, vertical: str, software: bool, hardware: bool, b2g: bool) -> float:
    tokens = [token for token in problem.casefold().split() if len(token) > 2]
    density = min(1.0, len(set(tokens)) / 18) if tokens else 0.2
    length = min(1.0, len(problem) / 180)
    vertical_bias = {
        "Cybersecurity": 0.06,
        "Industrial AI": 0.05,
        "Energy & Climate Tech": 0.03,
        "Defense/Dual-Use": 0.0,
    }.get(vertical, 0.0)
    raw = 0.18 + 0.34 * density + 0.22 * length + vertical_bias
    if software:
        raw += 0.14
    if hardware:
        raw -= 0.2
    if b2g:
        raw -= 0.08
    return round(min(0.97, max(0.08, raw)), 4)


async def apply_optional_llm(profiles: dict[str, tuple[VentureStudio, str]], cache_path: Path) -> None:
    """Replace prose fields when an OpenAI-compatible key is configured. Scores stay heuristic."""
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        return
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache: dict[str, dict] = {}
    if cache_path.exists():
        try:
            loaded = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                cache = loaded
        except (OSError, json.JSONDecodeError):
            cache = {}
    base_url = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    async with httpx.AsyncClient(timeout=30) as client:
        for record_id, (profile, description) in profiles.items():
            digest = hashlib.sha256(f"{model}|{description}".encode()).hexdigest()
            cached = cache.get(digest)
            if cached is None:
                cached = await _complete(client, base_url, api_key, model, description, profile.gapReason)
                if cached is None:
                    continue
                cache[digest] = cached
            _apply_copy(profile, cached)
            profile.copySource = "llm"
            _ = record_id
    cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


def _apply_copy(profile: VentureStudio, payload: dict) -> None:
    bilingual_fields = {
        "wedgeMvp": "wedgeMvpScope",
        "firstTenCustomers": "firstTenCustomersPlaybook",
    }
    for field in ("problemSummary", "localizationAngle", "wedgeMvp", "firstTenCustomers", "grantEligibility"):
        value = payload.get(field)
        if isinstance(value, dict):
            turkish = value.get("tr")
            english = value.get("en")
            if isinstance(turkish, str):
                cleaned, _ = scrub_text(turkish)
                if len(cleaned) >= 20:
                    setattr(profile, field, cleaned[:500])
            target = bilingual_fields.get(field)
            if target and isinstance(turkish, str) and isinstance(english, str) and turkish and english:
                setattr(profile, target, BilingualText(tr=turkish[:240], en=english[:240]))
            continue
        if isinstance(value, str):
            cleaned, _ = scrub_text(value)
            if len(cleaned) >= 20:
                setattr(profile, field, cleaned[:500])
    reason = payload.get("gapReason")
    allowed = {
        "Untapped Opportunity",
        "Heavy B2G/Enterprise Cycle",
        "Data/Integration Barrier",
        "High CapEx Hardware",
    }
    if reason in allowed:
        profile.gapReason = reason


async def _complete(client: httpx.AsyncClient, base_url: str, api_key: str, model: str, description: str, reason: str) -> dict | None:
    prompt = {
        "description": description[:700],
        "heuristicGapReason": reason,
        "instruction": (
            "Return JSON with wedgeMvp, firstTenCustomers, grantEligibility, gapReason. "
            "Turkish prose. Do not invent customer names, emails, phone numbers, or metrics. "
            "gapReason must be one of the four known tags."
        ),
    }
    try:
        response = await client.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "temperature": 0,
                "messages": [
                    {"role": "system", "content": "You write concise venture-studio notes. Reply with JSON only."},
                    {"role": "user", "content": json.dumps(prompt, ensure_ascii=False)},
                ],
            },
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        parsed = json.loads(content)
    except (httpx.HTTPError, KeyError, IndexError, json.JSONDecodeError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None
