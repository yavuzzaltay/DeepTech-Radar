"""Connector adapter shared by every public startup source."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

import httpx


@dataclass(slots=True)
class RawStartup:
    name: str
    role: str
    website: str
    country: str
    region: str
    one_liner: str
    description: str
    tags: list[str] = field(default_factory=list)
    batch: str | None = None
    stage: str | None = None
    team_size: int | None = None
    source_name: str = ""
    source_url: str = ""
    fetched_at: str = ""
    status: str | None = None
    vertical_hint: str | None = None
    is_hiring: bool = False


@dataclass(slots=True)
class SourceFetch:
    name: str
    url: str
    fetched_at: str
    http_status: int
    record_count: int
    note: str = ""


class BaseStartupConnector(ABC):
    source_name: str
    source_url: str

    @abstractmethod
    async def collect(self, client: httpx.AsyncClient) -> tuple[list[RawStartup], SourceFetch]:
        """Fetch a live public source and return parsed corporate records."""
