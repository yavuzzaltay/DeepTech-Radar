"""Continuous momentum in [0.12, 0.96] so the matrix does not pin to the edges."""

from __future__ import annotations


def composite_momentum(
    *,
    github: float,
    grant: float,
    technical: float,
    team_size: int | None,
    stage: float,
    hiring: bool,
) -> float:
    if team_size is None:
        team = 0.35
    elif 2 <= team_size <= 12:
        team = 0.72
    elif team_size <= 40:
        team = 0.55
    else:
        team = 0.28
    if hiring:
        team = min(1.0, team + 0.18)
    blended = (
        0.34 * _unit(github)
        + 0.22 * _unit(grant)
        + 0.20 * _unit(technical)
        + 0.12 * team
        + 0.12 * _unit(stage)
    )
    scaled = 12.0 + blended * 84.0
    return round(min(96.0, max(12.0, scaled)) / 100.0, 4)


def _unit(value: float) -> float:
    return min(1.0, max(0.0, value))
