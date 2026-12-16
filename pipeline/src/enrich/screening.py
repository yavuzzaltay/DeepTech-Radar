"""Deterministic red flags and first-call questions. Wording stays free of personal data."""

from __future__ import annotations


def screening_pack(
    *,
    name: str,
    vertical: str,
    has_docs: bool,
    has_github: bool,
    has_grant: bool,
    software_first: bool,
    gap_ratio: float,
) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    flags: list[dict[str, str]] = []
    if not has_docs and not has_github:
        flags.append(
            {
                "tr": f"{name} sitesinde kamuya açık teknik doküman veya kurumsal GitHub görünmüyor.",
                "en": f"{name} shows no public technical docs or corporate GitHub organization.",
            }
        )
    if gap_ratio >= 0.45:
        flags.append(
            {
                "tr": "Bulunduğu alt alan Avrupa tarafında kalabalık, TR tarafında seyrek.",
                "en": "Its sub-sector is crowded on the European side and thin on the TR side.",
            }
        )
    if not software_first and not has_grant:
        flags.append(
            {
                "tr": "Donanım veya saha maliyeti var ve doğrulanmış hibe izi yok.",
                "en": "Hardware or field cost is present and no verified grant trace was found.",
            }
        )
    if not flags:
        flags.append(
            {
                "tr": "Kamuya açık sayfada sert bir eksik görünmüyor. İlk görüşme yine de müşteri kanıtı istemeli.",
                "en": "The public page has no hard gap. The first call should still ask for customer proof.",
            }
        )
    questions = [
        {
            "tr": f"{vertical} ürününde ilk pilot hangi müşteri ortamında ve kaç haftada kapandı?",
            "en": f"In which customer environment did the first {vertical} pilot close, and in how many weeks?",
        },
        {
            "tr": "Kamuya açık doküman veya repo iddiayı hangi sürümle doğruluyor?"
            if has_docs or has_github
            else "Teknik iddia hangi müşteri artefaktıyla doğrulanır?",
            "en": "Which public doc or repository version supports the claim?"
            if has_docs or has_github
            else "Which customer artifact verifies the technical claim?",
        },
        {
            "tr": "En yakın METU70 komşusuyla örtüşen ve ayrışan özellik nedir?",
            "en": "Which feature overlaps the nearest METU70 company, and which feature diverges?",
        },
        {
            "tr": "Veri erişimi ve entegrasyon kapsamı sözleşmeden önce mi sonra mı kapanıyor?",
            "en": "Does data access and integration scope close before or after the contract?",
        },
        {
            "tr": "Hibe veya uyum rozeti bir karar mı, yoksa yalnızca sayfada geçen bir ifade mi?",
            "en": "Is a grant or compliance badge a decision, or only a phrase on the page?",
        },
    ]
    return flags[:4], questions
