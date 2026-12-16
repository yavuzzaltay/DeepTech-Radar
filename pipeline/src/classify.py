"""Vertical, region, and stage classification from public text. No invented labels."""

from __future__ import annotations

import re

CYBER = "Cybersecurity"
DEFENSE = "Defense/Dual-Use"
ENERGY = "Energy & Climate Tech"
INDUSTRIAL = "Industrial AI"
VERTICALS: tuple[str, ...] = (CYBER, DEFENSE, ENERGY, INDUSTRIAL)

_PHRASES: dict[str, tuple[str, ...]] = {
    CYBER: (
        "cybersecurity",
        "cyber security",
        "cyber-security",
        "infosec",
        "siber güvenlik",
        "siber guvenlik",
        "siber",
        "ransomware",
        "devsecops",
        "zero trust",
        "endpoint detection",
        "malware",
        "phishing",
        "cryptography",
        "kriptografi",
        "appsec",
        "cloud security",
        "threat detection",
        "vulnerability management",
        "security operations",
        "identity security",
        "ddos",
        "social engineering",
        "ai security",
        "agent security",
        "runtime security",
        "post-quantum",
        "siem",
        "soar",
        "pentest",
        "sızma testi",
        "sizma testi",
    ),
    DEFENSE: (
        "dual-use",
        "dual use",
        "savunma",
        "defence",
        "defense",
        "military",
        "aerospace",
        "havacılık",
        "havacilik",
        "unmanned",
        "drone",
        "radar",
        "avionics",
        "aviyonik",
        "electronic warfare",
        "elektronik harp",
        "gnss",
        "uav",
        "iha",
        "satellite",
        "uydu",
        "defense satellite",
        "c4isr",
        "battlefield",
        "space systems",
    ),
    ENERGY: (
        "climate tech",
        "climate",
        "iklim",
        "clean energy",
        "renewable",
        "yenilenebilir",
        "energy storage",
        "enerji",
        "battery",
        "batarya",
        "hydrogen",
        "hidrojen",
        "solar",
        "güneş",
        "gunes",
        "wind turbine",
        "rüzgar",
        "ruzgar",
        "power grid",
        "şebeke",
        "sebeke",
        "carbon capture",
        "decarbon",
        "emisyon",
        "sustainability",
        "sürdürülebilir",
        "surdurulebilir",
        "biomaterial",
        "mycelium",
        "geothermal",
        "jeotermal",
        "lithium",
        "smart grid",
        "akıllı şebeke",
        "akilli sebeke",
        "electrolyzer",
        "elektroliz",
    ),
    INDUSTRIAL: (
        "industrial ai",
        "industrial intelligence",
        "robotics",
        "robotik",
        "robot",
        "manufacturing",
        "computer vision",
        "machine vision",
        "predictive maintenance",
        "otomasyon",
        "industrial automation",
        "factory automation",
        "process automation",
        "digital twin",
        "industrial inspection",
        "lidar",
        "endüstriyel",
        "endustriyel",
        "üretim hattı",
        "uretim hatti",
        "ai infrastructure",
        "mlops",
        "model serving",
        "inference infrastructure",
        "quantum",
        "kuantum",
        "photonics",
        "fotonik",
        "semiconductor",
        "yarı iletken",
        "yari iletken",
        "autonomous",
        "otonom",
        "simulation",
        "simülasyon",
        "simulasyon",
        "görüntü işleme",
        "goruntu isleme",
        "image processing",
        "edge ai",
        "additive manufacturing",
        "eklemeli imalat",
        "nanoteknoloji",
        "nanotechnology",
    ),
}

_TAG_MAP: dict[str, str] = {
    "cybersecurity": CYBER,
    "security": CYBER,
    "defense": DEFENSE,
    "defence": DEFENSE,
    "aerospace": DEFENSE,
    "drones": DEFENSE,
    "climate": ENERGY,
    "energy": ENERGY,
    "climatetech": ENERGY,
    "robotics": INDUSTRIAL,
    "manufacturing": INDUSTRIAL,
    "industrial": INDUSTRIAL,
}

_EU_COUNTRIES: tuple[tuple[str, str], ...] = (
    ("united kingdom", "United Kingdom"),
    ("netherlands", "Netherlands"),
    ("switzerland", "Switzerland"),
    ("germany", "Germany"),
    ("france", "France"),
    ("sweden", "Sweden"),
    ("finland", "Finland"),
    ("estonia", "Estonia"),
    ("spain", "Spain"),
    ("italy", "Italy"),
    ("poland", "Poland"),
    ("ireland", "Ireland"),
    ("denmark", "Denmark"),
    ("portugal", "Portugal"),
    ("belgium", "Belgium"),
    ("austria", "Austria"),
    ("norway", "Norway"),
    ("lithuania", "Lithuania"),
    ("latvia", "Latvia"),
    ("czechia", "Czechia"),
    ("czech republic", "Czechia"),
    ("romania", "Romania"),
    ("greece", "Greece"),
    ("hungary", "Hungary"),
    ("luxembourg", "Luxembourg"),
    ("iceland", "Iceland"),
    ("croatia", "Croatia"),
    ("slovakia", "Slovakia"),
    ("slovenia", "Slovenia"),
    ("bulgaria", "Bulgaria"),
    ("ukraine", "Ukraine"),
    ("serbia", "Serbia"),
    ("cyprus", "Cyprus"),
    ("malta", "Malta"),
)

_EU_CITIES: dict[str, str] = {
    "berlin": "Germany",
    "munich": "Germany",
    "paris": "France",
    "amsterdam": "Netherlands",
    "stockholm": "Sweden",
    "helsinki": "Finland",
    "tallinn": "Estonia",
    "london": "United Kingdom",
    "dublin": "Ireland",
    "madrid": "Spain",
    "barcelona": "Spain",
    "lisbon": "Portugal",
    "milan": "Italy",
    "rome": "Italy",
    "vienna": "Austria",
    "zurich": "Switzerland",
    "oslo": "Norway",
    "copenhagen": "Denmark",
    "warsaw": "Poland",
    "prague": "Czechia",
    "brussels": "Belgium",
    "bucharest": "Romania",
    "budapest": "Hungary",
    "athens": "Greece",
    "vilnius": "Lithuania",
    "riga": "Latvia",
}

_TR_TERMS = (
    "türkiye",
    "turkiye",
    "turkey",
    "istanbul",
    "i̇stanbul",
    "ankara",
    "izmir",
    "eskişehir",
    "eskisehir",
)


def _fold(value: str) -> str:
    return value.casefold().replace("i̇", "i")


def _contains(text: str, phrase: str) -> bool:
    needle = _fold(phrase)
    if " " in needle or "-" in needle:
        return needle in text
    return re.search(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", text) is not None


def score_verticals(text: str, tags: list[str] | None = None) -> dict[str, int]:
    blob = _fold(text)
    scores = {vertical: 0 for vertical in VERTICALS}
    for vertical, phrases in _PHRASES.items():
        for phrase in phrases:
            if _contains(blob, phrase):
                scores[vertical] += 3 if " " in phrase or "-" in phrase else 2
                if _contains(_fold(text[:120]), phrase):
                    scores[vertical] += 1
    for tag in tags or []:
        mapped = _TAG_MAP.get(_fold(tag).strip())
        if mapped:
            scores[mapped] += 4
    return scores


_OFF_THESIS = (
    "affordable housing",
    "multifamily",
    "leasing platform",
    "real estate",
    "apartment",
    "marketplace",
    "social network",
    "dating",
    "food delivery",
    "fashion",
    "e-commerce",
    "ecommerce",
    "consumer app",
    "creator economy",
    "crypto wallet",
    "cryptocurrency",
    "web3",
    "defi",
    "legaltech",
    "legal tech",
    "contract lifecycle",
    "law practice",
    "drug discovery",
    "therapeutics",
    "clinical trial",
    "akıllı sağlık",
    "akilli saglik",
    "hasta takip",
    "klinik",
    "hastane",
    "telemedicine",
    "dental",
    "oyun teknolojileri",
    "game studio",
    "e-commerce",
    "ecommerce",
    "retail platform",
    "deney hayvan",
    "laboratory animals",
    "metaverse",
    "vr marketing",
    "b2b outbound",
    "outbound sales",
    "cold email",
    "lead generation",
    "browser automation",
    "no-code browser",
    "product catalog",
    "product catalogs",
    "in-store analytics",
    "retail store",
    "retail stores",
    "moon hotel",
    "for hotels",
)
_CONSUMER_TAGS = {
    "consumer",
    "social",
    "social media",
    "marketplace",
    "e-commerce",
    "ecommerce",
    "entertainment",
    "gaming",
    "games",
    "food",
    "fashion",
    "beauty",
    "travel",
    "real estate",
    "dating",
    "community",
}
_FINANCE_PHRASES = (
    "borrower",
    "borrowers",
    "underwrite",
    "underwriting",
    "lending",
    "fintech",
    "neobank",
    "crypto",
    "cryptocurrency",
    "wallet",
    "insurtech",
    "insurance",
    "payroll",
    "hr software",
    "human resources",
    "accounting",
    "bookkeeping",
    "invoicing",
    "tax filing",
)
_FINANCE_TAGS = {"fintech", "crypto", "cryptocurrency", "banking", "insurtech", "insurance", "lending", "payments"}


def _is_finance(name: str, one_liner: str, description: str, tags: list[str] | None = None) -> bool:
    head = _fold(f"{name} {one_liner} {description[:320]}")
    if any(_contains(head, phrase) for phrase in _FINANCE_PHRASES):
        return True
    folded_tags = [_fold(tag) for tag in tags or []]
    return any(tag == item or tag.startswith(f"{item} ") for tag in folded_tags for item in _FINANCE_TAGS)


_AGRI = (
    "tarim",
    "tarım",
    "gubre",
    "gübre",
    "bitki besleme",
    "precision agriculture",
    "fertilizer",
    "crop ",
    "farming",
    "farmlab",
    "soil",
    "pesticide",
    "pesticides",
    "herbicide",
    "agrochemical",
)
_CLIMATE_KEEP = (
    "power grid",
    "smart grid",
    "carbon capture",
    "carbon",
    "climate tech",
    "climate",
    "renewable",
    "hydrogen",
    "energy storage",
    "clean energy",
    "akilli sebeke",
    "akıllı şebeke",
)


def _is_agriculture(name: str, one_liner: str, description: str) -> bool:
    head = _fold(f"{name} {one_liner} {description[:400]}")
    if not any(_fold(phrase) in head for phrase in _AGRI):
        return False
    return not any(_fold(phrase) in head for phrase in _CLIMATE_KEEP)


def is_off_thesis(name: str, one_liner: str, description: str, tags: list[str] | None = None) -> bool:
    """Drop consumer, finance, farm, lab, and metaverse products even if one word sounds technical."""
    head = _fold(f"{name} {one_liner} {description[:400]}")
    # Single tokens use a word boundary so "defi" does not match "redefining".
    if any(_contains(head, phrase) for phrase in _OFF_THESIS):
        return True
    if _is_agriculture(name, one_liner, description):
        return True
    if _is_finance(name, one_liner, description, tags):
        return True
    folded_tags = [_fold(tag) for tag in tags or []]
    return any(tag == item or tag.startswith(f"{item} ") for tag in folded_tags for item in _CONSUMER_TAGS)


def classify_vertical(text: str, tags: list[str] | None = None, *, minimum: int = 2) -> str | None:
    # Agriculture, labs, and metaverse stay out even when one word such as "satellite" scores Defense.
    if is_off_thesis(text, "", "", tags):
        return None
    scores = score_verticals(text, tags)
    best = max(VERTICALS, key=lambda vertical: (scores[vertical], -VERTICALS.index(vertical)))
    if scores[best] < minimum:
        return None
    return best


def matched_terms(text: str, limit: int = 8) -> list[str]:
    blob = _fold(text)
    found: list[str] = []
    for phrases in _PHRASES.values():
        for phrase in phrases:
            if _contains(blob, phrase) and phrase not in found:
                found.append(phrase)
            if len(found) >= limit:
                return found
    return found


def locate(location: str, regions: list[str] | None = None) -> tuple[str, str]:
    """Return (country, region) where region is TR, EU, US, or OTHER."""
    blob = _fold(" ".join([location or "", " ".join(regions or [])]))
    for term in _TR_TERMS:
        if _contains(blob, term):
            return "Turkey", "TR"
    for phrase, country in _EU_COUNTRIES:
        if _contains(blob, phrase):
            return country, "EU"
    for city, country in _EU_CITIES.items():
        if _contains(blob, city):
            return country, "EU"
    if "europe" in blob:
        return "Europe", "EU"
    us_terms = (
        "united states",
        "usa",
        "u.s.",
        "san francisco",
        "new york",
        "california",
        "boston",
        "austin",
        "seattle",
        "los angeles",
        "chicago",
        "palo alto",
        "mountain view",
        "menlo park",
        "sunnyvale",
        "san mateo",
        "redwood city",
        "berkeley",
        "pittsburgh",
        "denver",
        "atlanta",
        "miami",
        "cambridge, ma",
        "washington, dc",
    )
    loc_only = _fold(location or "")
    canada_terms = ("canada", "toronto", "vancouver", "montreal", "waterloo", "ottawa")
    us_state_re = re.compile(r",\s*(?:ca|ny|tx|ma|wa|il|co|ga|fl|va|pa|nc|nj|oh|mi|az|md|mn|ut|or|ct|de)\b")
    if any(_contains(loc_only, term) for term in canada_terms) and not any(_contains(loc_only, term) for term in us_terms):
        return "Canada", "OTHER"
    if any(_contains(blob, term) for term in us_terms) or "america / canada" in blob or us_state_re.search(loc_only):
        return "United States", "US"
    other_countries: tuple[tuple[tuple[str, ...], str], ...] = (
        (("canada", "toronto", "vancouver", "montreal", "waterloo", "ottawa"), "Canada"),
        (("india", "bengaluru", "bangalore", "mumbai", "hyderabad"), "India"),
        (("singapore",), "Singapore"),
        (("australia", "sydney", "melbourne"), "Australia"),
        (("japan", "tokyo"), "Japan"),
        (("israel", "tel aviv"), "Israel"),
        (("south korea", "seoul"), "South Korea"),
        (("brazil", "sao paulo", "são paulo"), "Brazil"),
    )
    for terms, country_name in other_countries:
        if any(_contains(blob, term) for term in terms):
            return country_name, "OTHER"
    return "Unknown", "OTHER"


def batch_year(batch: str | None) -> int | None:
    if not batch:
        return None
    match = re.search(r"(\d{2})$", batch.strip())
    if not match:
        return None
    year = int(match.group(1))
    return 2000 + year if year < 80 else 1900 + year


def stage_fit(stage: str | None) -> float:
    if not stage:
        return 0.55
    token = stage.strip().casefold()
    if token in {"early", "seed", "pre-seed", "preseed"}:
        return 0.92
    if token in {"growth", "series a", "series b"}:
        return 0.35
    if token in {"public", "acquired", "late", "inactive"}:
        return 0.15
    return 0.55
