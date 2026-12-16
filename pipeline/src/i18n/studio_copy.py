"""Locale-specific venture-studio sentences. The export stores the Turkish heuristic."""

from __future__ import annotations


def tr_channel(vertical: str, friction: str) -> str:
    if vertical == "Cybersecurity":
        return "Alıcı kanalı: TR SaaS ve fintech CTO'ları ile banka SOC ekipleri."
    if vertical == "Defense/Dual-Use":
        return "Alıcı kanalı: yerli savunma entegratörleri ve ikili kullanım program ofisleri."
    if vertical == "Energy & Climate Tech":
        return "Alıcı kanalı: TR şebeke operatörleri ve AB enerji şirketlerinin pilot masaları."
    if friction == "Low-Touch SME":
        return "Alıcı kanalı: Ankara OSB ve ODTÜ Teknokent KOBİ üretim müdürleri."
    return "Alıcı kanalı: orta ölçekli sanayi tesislerinin operasyon müdürleri."


def tr_angle(vertical: str, problem: str) -> str:
    lead = problem[:110]
    if vertical == "Cybersecurity":
        return f"KVKK, NIS2 ve AI Act kontrollerini '{lead}' akışına yerleştirmek."
    if vertical == "Defense/Dual-Use":
        return f"'{lead}' yeteneğini yerli entegratör ve ihale dışı pilot sözleşmesine indirmek."
    if vertical == "Energy & Climate Tech":
        return f"'{lead}' modelini yerel şebeke verisi ve sanayi tarife yapısına bağlamak."
    return f"'{lead}' akışını mevcut MES/ERP hattına tek konnektörle bağlamak."


def tr_wedge(name: str, wedge_weeks: int, problem: str) -> str:
    return (
        f"{name} için {wedge_weeks} haftalık kama: yalnızca '{problem[:90]}' akışının tek entegrasyonu. "
        "Tam platform bu MVP'nin dışında."
    )


def tr_customers(channel: str, name: str, problem: str) -> str:
    return f"{channel} İlk iş paketi {name} ürününden gelir: {problem[:100]}"


def tr_grant(name: str, *, hardware: bool) -> str:
    if hardware:
        return (
            f"{name} donanım CapEx taşıdığı için TÜBİTAK 1812 BİGG ön uyumu zayıf. "
            "Bu bir uygunluk kararı değildir."
        )
    return (
        f"{name} yazılım ağırlıklı erken TR pilotuyla TÜBİTAK 1812 BİGG ön elemesine uyumlu görünür. "
        "Bu bir uygunluk kararı değildir."
    )


def en_channel(vertical: str, friction: str) -> str:
    if vertical == "Cybersecurity":
        return "Buyer channel: CTOs at SaaS and fintech firms in Turkey, and bank SOC teams."
    if vertical == "Defense/Dual-Use":
        return "Buyer channel: domestic defense integrators and dual-use program offices."
    if vertical == "Energy & Climate Tech":
        return "Buyer channel: grid operators in Turkey and pilot desks at EU energy companies."
    if friction == "Low-Touch SME":
        return "Buyer channel: SME plant managers in the Ankara industrial zone and at METU Technopark."
    return "Buyer channel: operations managers at mid-sized industrial plants."


def en_grant(name: str, *, hardware: bool) -> str:
    if hardware:
        return (
            f"{name} carries hardware capital cost, so a first-pass TUBITAK 1812 BIGG screen looks weak. "
            "This is not an eligibility decision."
        )
    return (
        f"{name} looks aligned with a first-pass TUBITAK 1812 BIGG screen for an early software pilot in Turkey. "
        "This is not an eligibility decision."
    )
