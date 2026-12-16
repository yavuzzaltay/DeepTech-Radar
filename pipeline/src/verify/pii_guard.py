"""Strip personal data before a record can be embedded or exported."""

from __future__ import annotations

import re
from typing import Any

EMAIL_RE = re.compile(r"\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}\b", re.I)
PHONE_RE = re.compile(
    r"(?:\+\d{1,3}[\s.\-]?)(?:\(?\d{2,4}\)?[\s.\-]?){2,4}\d{2,4}"
    r"|\b0\d{3}[\s.\-]?\d{3}[\s.\-]?\d{2}[\s.\-]?\d{2}\b"
)
TCKN_RE = re.compile(r"(?<!\d)(\d{11})(?!\d)")
PERSONAL_SOCIAL_RE = re.compile(
    r"https?://(?:[\w.]+\.)?linkedin\.com/in/[A-Za-z0-9_%\-/?=&#.]+"
    r"|https?://(?:www\.)?(?:twitter|x)\.com/[A-Za-z0-9_]+",
    re.I,
)
MAILTO_RE = re.compile(r"mailto:[^\s<>\"']+", re.I)

FORBIDDEN_KEYS = {
    "email",
    "emails",
    "phone",
    "telephone",
    "address",
    "street",
    "postalcode",
    "vat",
    "vatnumber",
    "tckn",
    "personalemail",
}


def is_tckn(value: str) -> bool:
    if len(value) != 11 or not value.isdigit() or value[0] == "0":
        return False
    digits = [int(char) for char in value]
    if sum(digits[:10]) % 10 != digits[10]:
        return False
    odd = sum(digits[0:9:2])
    even = sum(digits[1:8:2])
    return (odd * 7 - even) % 10 == digits[9]


def scrub_text(value: str) -> tuple[str, int]:
    hits = 0

    def _sub(pattern: re.Pattern[str], text: str) -> str:
        nonlocal hits
        updated, count = pattern.subn(" ", text)
        hits += count
        return updated

    cleaned = _sub(EMAIL_RE, value)
    cleaned = _sub(MAILTO_RE, cleaned)
    cleaned = _sub(PHONE_RE, cleaned)
    cleaned = _sub(PERSONAL_SOCIAL_RE, cleaned)

    def _tckn(match: re.Match[str]) -> str:
        nonlocal hits
        if is_tckn(match.group(1)):
            hits += 1
            return " "
        return match.group(0)

    cleaned = TCKN_RE.sub(_tckn, cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\s+\n", "\n", cleaned).strip()
    return cleaned, hits


def scrub_obj(value: Any) -> tuple[Any, int]:
    if isinstance(value, str):
        return scrub_text(value)
    if isinstance(value, list):
        total = 0
        cleaned_list = []
        for item in value:
            cleaned, hits = scrub_obj(item)
            total += hits
            cleaned_list.append(cleaned)
        return cleaned_list, total
    if isinstance(value, dict):
        total = 0
        cleaned_dict: dict[str, Any] = {}
        for key, item in value.items():
            if key.casefold().replace("_", "") in FORBIDDEN_KEYS:
                raise ValueError(f"forbidden field: {key}")
            cleaned, hits = scrub_obj(item)
            total += hits
            cleaned_dict[key] = cleaned
        return cleaned_dict, total
    return value, 0


def assert_no_pii(value: Any) -> None:
    if isinstance(value, dict):
        for key in value:
            if str(key).casefold().replace("_", "") in FORBIDDEN_KEYS:
                raise ValueError(f"forbidden field: {key}")
        for item in value.values():
            assert_no_pii(item)
        return
    if isinstance(value, list):
        for item in value:
            assert_no_pii(item)
        return
    if isinstance(value, str):
        _, hits = scrub_text(value)
        if hits:
            raise ValueError("PII pattern remained in exported text")
