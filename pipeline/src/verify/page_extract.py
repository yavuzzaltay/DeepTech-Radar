"""Pull corporate description, grant names, and GitHub org links from public HTML."""

from __future__ import annotations

import json
import re
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

_GITHUB_RE = re.compile(
    r"https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)(?:/([A-Za-z0-9_.-]+))?",
    re.I,
)
_GITHUB_SKIP = {
    "features",
    "topics",
    "site",
    "about",
    "pricing",
    "collections",
    "marketplace",
    "orgs",
    "users",
    "login",
    "signup",
    "settings",
    "pull",
    "issues",
    "blob",
    "tree",
    "raw",
    "sponsors",
    "explore",
    "apps",
    "account",
    "security",
    "enterprise",
    "team",
    "solutions",
    "resources",
    "events",
    "new",
    "codespaces",
    "readme",
    "customer-stories",
    "org",
}
_GRANT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("TÜBİTAK 1812 BİGG", re.compile(r"t[uü]b[iı]tak\s*1812|\b1812\b|\bb[iİı]gg\b", re.I)),
    ("TÜBİTAK 1501 / 1507", re.compile(r"t[uü]b[iı]tak\s*(?:1501|1507|1509|1707)", re.I)),
    ("TÜBİTAK", re.compile(r"t[uü]b[iı]tak|tubitak", re.I)),
    ("KOSGEB", re.compile(r"\bkosgeb\b", re.I)),
    ("EIC Accelerator", re.compile(r"\beic\s+accelerator\b|\beic\b", re.I)),
    ("Horizon Europe", re.compile(r"horizon europe|horizon 2020", re.I)),
)
_JUNK = (
    "cookie",
    "çerez",
    "cerez",
    "enable javascript",
    "javascript is disabled",
    "privacy policy",
    "accept all",
    "kabul et",
)


def _soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "html.parser")


def meta_description(html: str) -> str:
    soup = _soup(html)
    for attrs in (
        {"property": "og:description"},
        {"name": "description"},
        {"name": "twitter:description"},
    ):
        node = soup.find("meta", attrs=attrs)
        if node and node.get("content"):
            text = str(node["content"]).strip()
            if text:
                return re.sub(r"\s+", " ", text)
    return ""


_CHROME = (
    "skip to content",
    "içeriğe geç",
    "icerige gec",
    "içeriğe atla",
    "icerige atla",
    "menu düğmesi",
    "menu dugmesi",
    "anasayfa",
    "hakkımızda",
    "hakkimizda",
    "demo iste",
    "demo i̇ste",
    "loading...",
    "cookie",
    "çerez",
    "cerez",
    "enable javascript",
    "javascript is disabled",
    "privacy policy",
    "accept all",
    "kabul et",
    "[email protected]",
)
_SUBPAGE_HINTS = (
    "/about",
    "/hakkimizda",
    "/hakkımızda",
    "/kurumsal",
    "/products",
    "/urunler",
    "/ürünler",
    "/technology",
    "/teknoloji",
    "/solutions",
    "/cozumler",
    "/çözümler",
)


def visible_text(html: str, limit: int = 6000) -> str:
    soup = _soup(html)
    for tag in soup(["script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "button", "form", "dialog"]):
        tag.decompose()
    text = soup.get_text(" ", strip=True)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def _clean_piece(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    low = cleaned.casefold()
    if any(token in low for token in _CHROME):
        return ""
    if "[email" in low or "protected]" in low:
        return ""
    return cleaned


def jsonld_description(html: str) -> str:
    soup = _soup(html)
    for node in soup.find_all("script", attrs={"type": "application/ld+json"}):
        raw = node.string or node.get_text() or ""
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            continue
        text = _jsonld_text(payload)
        if len(text) >= 40:
            return text[:700]
    return ""


def _jsonld_text(payload: object) -> str:
    if isinstance(payload, list):
        return max((_jsonld_text(item) for item in payload), key=len, default="")
    if not isinstance(payload, dict):
        return ""
    kind = str(payload.get("@type") or "")
    if any(token in kind for token in ("Organization", "SoftwareApplication", "Product", "Corporation")):
        text = _clean_piece(str(payload.get("description") or ""))
        if len(text) >= 40:
            return text
    graph = payload.get("@graph")
    if graph is not None:
        nested = _jsonld_text(graph)
        if nested:
            return nested
    return ""


def main_paragraphs(html: str) -> str:
    soup = _soup(html)
    for tag in soup(["script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "button", "form", "dialog"]):
        tag.decompose()
    root = soup.find("main") or soup.find("article") or soup.body
    if root is None:
        return ""
    parts: list[str] = []
    for node in root.find_all(["h1", "h2", "p"]):
        text = _clean_piece(node.get_text(" ", strip=True))
        if len(text) < 40:
            continue
        parts.append(text)
        if sum(len(part) for part in parts) >= 700:
            break
    return " ".join(parts)[:700].strip()


def blurb_from_visible(text: str) -> str:
    parts = re.split(r"(?<=[.!?])\s+|\s+\|\s+", text)
    chosen: list[str] = []
    total = 0
    for part in parts:
        cleaned = _clean_piece(part)
        if len(cleaned) < 40:
            continue
        chosen.append(cleaned)
        total += len(cleaned)
        if total >= 500:
            break
    return " ".join(chosen)[:700].strip()


def clean_product_text(html: str) -> str:
    for candidate in (jsonld_description(html), meta_description(html), main_paragraphs(html), blurb_from_visible(visible_text(html))):
        text = _clean_piece(candidate)
        if len(text) >= 60:
            return text[:700]
    return _clean_piece(meta_description(html) or blurb_from_visible(visible_text(html)))[:700]


def strip_founder_clause(text: str) -> str:
    cleaned = re.sub(r".{0,80}?tarafından kurulmuştur\.?", " ", text or "", flags=re.I)
    return re.sub(r"\s+", " ", cleaned).strip()


_ABBREV_DOT_RE = re.compile(
    r"\b(Ltd|Şti|Sti|San|Tic|Müh|Muh|Dan|İml|Paz|Med|Inc|Corp|Co|Dr|Prof|vb|vs|A\.Ş|A\.S)\.",
    re.I,
)
_LEADING_DATE_RE = re.compile(r"^\s*\d{1,4}[./-]\d{1,2}[./-]\d{2,4}\s*[-–—:|]?\s*")


def one_liner_from_text(text: str) -> str:
    cleaned = _LEADING_DATE_RE.sub("", _clean_piece(text)).strip()
    if not cleaned:
        return ""
    protected = _ABBREV_DOT_RE.sub(r"\1§", cleaned)
    parts = [part.replace("§", ".").strip() for part in re.split(r"(?<=[.!?])\s+", protected) if part.strip()]
    if not parts:
        return cleaned[:180].strip()
    sentence = parts[0]
    if len(sentence) < 36 and len(parts) > 1:
        sentence = f"{sentence} {parts[1]}".strip()
    return sentence[:180].strip()


def subpage_url(html: str, page_url: str) -> str | None:
    soup = _soup(html)
    host = domain_of(page_url)
    for anchor in soup.find_all("a", href=True):
        href = str(anchor.get("href") or "")
        low = href.casefold()
        if not any(hint in low for hint in _SUBPAGE_HINTS):
            continue
        absolute = str(httpx_url_join(page_url, href))
        if domain_of(absolute) != host:
            continue
        if absolute.rstrip("/") == page_url.rstrip("/"):
            continue
        return absolute
    return None


def httpx_url_join(base: str, href: str) -> str:
    from urllib.parse import urljoin

    return urljoin(base, href)


def choose_description(source_text: str, html: str) -> str:
    source = _clean_piece(source_text)
    page = clean_product_text(html)
    if len(source) >= 80 and not any(token in source.casefold() for token in _CHROME):
        return source[:700]
    if len(page) >= 60:
        return page[:700]
    usable = [item for item in (source, page) if len(item) >= 40]
    if usable:
        return max(usable, key=len)[:700]
    return max((source, page), key=len, default="")[:700]


def github_orgs(html: str) -> list[str]:
    found: list[str] = []
    for match in _GITHUB_RE.finditer(html):
        org = match.group(1)
        if org.casefold() in _GITHUB_SKIP or org.endswith(".png") or org.endswith(".svg"):
            continue
        if org not in found:
            found.append(org)
    return found[:5]


def grant_programs(*texts: str) -> list[str]:
    blob = "\n".join(texts)
    names: list[str] = []
    for name, pattern in _GRANT_PATTERNS:
        if pattern.search(blob) and name not in names:
            names.append(name)
    if ("TÜBİTAK 1812 BİGG" in names or "TÜBİTAK 1501 / 1507" in names) and "TÜBİTAK" in names:
        names = [name for name in names if name != "TÜBİTAK"]
    return names


def grant_score(programs: list[str]) -> float:
    if not programs:
        return 0.0
    score = min(1.0, 0.4 * len(programs))
    if any(name.startswith("TÜBİTAK") or name.startswith("EIC") or name.startswith("Horizon") for name in programs):
        score = max(score, 0.7)
    if len(programs) >= 2:
        score = max(score, 0.85)
    return round(min(1.0, score), 4)


def domain_of(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def looks_like_agency(name: str, description: str) -> bool:
    blob = f"{name} {description}".casefold()
    consultancy = re.search(r"danışmanlık|danismanlik|consultancy|consulting firm|beratung", blob)
    agency = re.search(
        r"\b(law firm|marketing agency|creative agency|staffing agency|reklam ajansı|hukuk bürosu)\b",
        blob,
    )
    product = re.search(
        r"siber|savunma|robot|enerji|drone|sensor|platform|battery|cyber|defense|aerospace|"
        r"firmware|algorithm|yazılım ürün|industrial|iklim|climate",
        blob,
    )
    if consultancy and product is None:
        return True
    return agency is not None and product is None


# Hosts whose own public pages show a state affiliate or an established vendor catalog.
_INCUMBENT_DOMAINS = {
    "tusas.com",
    "netas.com.tr",
    "sdt.com.tr",
    "atos.ai",
    "esensi.com.tr",
    "milsoft.com.tr",
    "stm.com.tr",
}
_INCUMBENT_HOST_PARTS = ("havelsan", "aselsan", "roketsan")


def looks_like_incumbent(description: str, domain: str) -> bool:
    host = domain.lower()
    if host in _INCUMBENT_DOMAINS or any(part in host for part in _INCUMBENT_HOST_PARTS):
        return True
    if host.endswith(".gov.tr") or host.endswith(".mil") or host.endswith(".mil.tr") or host.endswith(".edu.tr"):
        return True
    if re.search(r"iştirakidir|bagli ortakligi|bağlı ortaklığı|tskgv", description, re.I):
        return True
    if re.search(
        r"country sites|offices worldwide|subsidiaries in \d+|fortune\s*\d+|since 19\d{2}|founded in 19\d{2}|established in 19\d{2}|"
        r"borsa istanbul|\bbist\b|halka açık|halka acik|halka arz|\b19\d{2}\s*yılında|\b19\d{2}\s*yilinda",
        description,
        re.I,
    ):
        return True
    match = re.search(r"\b(\d{3,})\s*\+?\s+employees\b", description, re.I)
    if match and int(match.group(1)) >= 250:
        return True
    staff = re.search(r"\b([2-9]\d{2}|\d{4,})\+?\s*çalışan", description, re.I)
    if staff:
        return True
    if re.search(r"\b(19\d{2}|200\d)\s*['’]?(den|dan|ten|tan)\s+bu\s+yana", description, re.I):
        return True
    if re.search(r"\b([2-9]\d)\s*\+?\s*yıllık\s+(deneyim|tecrübe)", description, re.I):
        return True
    return bool(re.search(r"\b([2-9]\d)\s+years\s+of\s+experience", description, re.I))
