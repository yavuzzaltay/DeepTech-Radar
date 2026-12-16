"""Product-maturity signals from a corporate homepage. No personal data is stored."""

from __future__ import annotations

import re
from urllib.parse import urlsplit

_DOC_HINTS = ("/docs", "/developers", "/developer", "/api", "docs.", "/dokuman", "/dokumantasyon", "/sdk")
_PRICE_HINTS = ("/pricing", "/demo", "/trial", "/signup", "/sign-up", "/fiyat", "/teklif", "/deneme")
_HIRING_HINTS = ("/careers", "/jobs", "/job", "/hiring", "/kariyer", "/insan-kaynaklari", "/acik-pozisyon")
_BADGES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("ISO 27001", re.compile(r"iso\s*27001", re.I)),
    ("SOC 2", re.compile(r"soc\s*2", re.I)),
    ("KVKK", re.compile(r"\bkvkk\b", re.I)),
    ("GDPR", re.compile(r"\bgdpr\b", re.I)),
    ("NIS2", re.compile(r"\bnis\s*2\b", re.I)),
    ("TÜBİTAK", re.compile(r"t[üu]bitak", re.I)),
    ("Horizon Europe", re.compile(r"horizon europe", re.I)),
    ("EIC", re.compile(r"\beic\b", re.I)),
    ("KOSGEB", re.compile(r"\bkosgeb\b", re.I)),
    ("NATO", re.compile(r"\bnato\b", re.I)),
)


def extract_webpage_signals(html: str, page_url: str) -> dict:
    """Return booleans, public badge names, and evidence rows tied to the page URL."""
    blob = html or ""
    lowered = blob.casefold()
    hrefs = _hrefs(blob)
    docs = _hit(lowered, hrefs, _DOC_HINTS)
    pricing = _hit(lowered, hrefs, _PRICE_HINTS)
    hiring = _hit(lowered, hrefs, _HIRING_HINTS)
    badges = [name for name, pattern in _BADGES if pattern.search(blob)]
    evidence: list[dict[str, str]] = []
    if docs:
        evidence.append({"label": "Technical docs", "sourceUrl": page_url, "category": "docs"})
    if pricing:
        evidence.append({"label": "Pricing or self-serve", "sourceUrl": page_url, "category": "pricing"})
    if hiring:
        evidence.append({"label": "Hiring page", "sourceUrl": page_url, "category": "hiring"})
    for badge in badges:
        evidence.append({"label": badge, "sourceUrl": page_url, "category": "compliance"})
    return {
        "hasTechnicalDocs": docs,
        "hasPricingOrSelfServe": pricing,
        "hasHiringSignal": hiring,
        "complianceAndGrantBadges": badges,
        "evidenceSignals": evidence,
    }


def _hrefs(html: str) -> str:
    return " ".join(re.findall(r"""href=["']([^"']+)["']""", html, flags=re.I))


def _hit(blob: str, hrefs: str, hints: tuple[str, ...]) -> bool:
    haystack = f"{hrefs}\n{blob[:8000]}"
    return any(hint in haystack for hint in hints)


def same_site(url: str, page_url: str) -> bool:
    left = (urlsplit(url).hostname or "").removeprefix("www.")
    right = (urlsplit(page_url).hostname or "").removeprefix("www.")
    return bool(left) and left == right
