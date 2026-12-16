"""Turn Turkish legal titles into short brand names. The legal title is kept separately."""

from __future__ import annotations

import re

_DROP = {
    "anonim",
    "sirketi",
    "şirketi",
    "limited",
    "ltd",
    "şti",
    "sti",
    "aş",
    "as",
    "a.ş",
    "a.ş.",
    "a.s",
    "a.s.",
    "şubesi",
    "subesi",
    "sanayi",
    "ticaret",
    "san",
    "tic",
    "müh",
    "muh",
    "med",
    "iml",
    "dan",
    "paz",
    "a",
    "ş",
    "s",
    "ve",
    "and",
    "muhendislik",
    "mühendislik",
    "danismanlik",
    "danışmanlık",
    "hizmetleri",
    "hizmet",
    "yazilim",
    "yazılım",
    "bilisim",
    "bilişim",
    "teknolojileri",
    "teknoloji",
    "arastirma",
    "araştırma",
    "gelistirme",
    "geliştirme",
    "arge",
    "ithalat",
    "ihracat",
    "egitim",
    "eğitim",
    "bilgisayar",
    "elektronik",
    "bilgi",
    "iletisim",
    "iletişim",
    "sistemleri",
    "faaliyetleri",
}
_KEEP_SECOND = {
    "siber",
    "robot",
    "robotik",
    "enerji",
    "savunma",
    "aero",
    "quantum",
    "kuantum",
    "cyber",
    "ai",
    "kompozit",
    "makina",
    "makine",
    "tech",
    "optik",
    "aviyonik",
    "uzay",
    "havacılık",
    "havacilik",
    "otomasyon",
}
_KEEP_THIRD = {"guvenlik", "güvenlik", "labs", "lab"}


def _fold_token(token: str) -> str:
    return token.casefold().replace("i̇", "i").strip(".").replace("ı", "i")


_TURKISH_LETTERS = set("ÇĞİÖŞÜçğıöşü")


def _lower_token(token: str) -> str:
    """ASCII brands keep English i. Tokens that already use Turkish letters follow İ/I rules."""
    if any(char in token for char in _TURKISH_LETTERS):
        return token.replace("İ", "i").replace("I", "ı").lower()
    return token.lower()


def _title_tr(token: str) -> str:
    if token.isupper() and len(token) <= 4 and token.isascii():
        return token
    lowered = _lower_token(token)
    if not lowered:
        return token
    first = {"i": "İ", "ı": "I"}.get(lowered[0], lowered[0].upper())
    return first + lowered[1:]


_LEGAL_RE = re.compile(
    r"(?i)(?<![0-9a-zçğıöşü])(?:"
    r"a\.?\s*ş\.?|a\.?\s*s\.?|ltd\.?|şti\.?|sti\.?|san\.?|tic\.?|"
    r"müh\.?|muh\.?|dan\.?|paz\.?|iml\.?|med\.?|"
    r"anonim|limited|şirketi|sirketi|sanayi|ticaret|şubesi"
    r")(?![0-9a-zçğıöşü])"
)


def _has_legal_marker(name: str) -> bool:
    folded = name.casefold().replace("i̇", "i")
    return _LEGAL_RE.search(folded) is not None


def normalize_company_name(legal_name: str) -> tuple[str, str]:
    """Return (display_name, legal_name). English product names stay intact."""
    legal = re.sub(r"\s+", " ", legal_name).strip()
    if not _has_legal_marker(legal):
        cleaned = re.sub(r"\s+", " ", legal.replace(" | ", "-")).strip()
        if "(" in cleaned and ")" not in cleaned:
            cleaned = re.sub(r"\s*\([^)]*$", "", cleaned).strip() or cleaned
        if cleaned.isupper():
            cleaned = " ".join(_title_tr(part) for part in cleaned.split())
        return cleaned or legal, legal
    tokens = re.findall(r"[0-9A-Za-zÀ-ÿİıŞşĞğÜüÖöÇç&.+-]+", legal)
    kept = [token for token in tokens if _fold_token(token) not in _DROP]
    if not kept:
        kept = tokens[:1]
    chosen = [kept[0]]
    if len(kept) > 1 and _fold_token(kept[1]) in _KEEP_SECOND:
        chosen.append(kept[1])
        if len(kept) > 2 and _fold_token(kept[2]) in _KEEP_THIRD:
            chosen.append(kept[2])
    display = " ".join(_title_tr(token) for token in chosen)
    return display or legal, legal
