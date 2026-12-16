"""Async liveness checks with retries, redirect limits, and body caps."""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from src.verify.page_extract import clean_product_text, subpage_url
from src.verify.url_safety import (
    MAX_BODY_BYTES,
    MAX_REDIRECTS,
    MAX_TIMEOUT_SECONDS,
    USER_AGENT,
    GuardedTransport,
    UnsafeUrlError,
    validate_request_url,
)

_CACHE_VERSION = 2


@dataclass(slots=True)
class PageCapture:
    requested_url: str
    final_url: str
    http_status: int
    head_status: int | None
    note: str | None
    html: str
    fetched_at: str
    ok: bool


class DomainLimiter:
    def __init__(self, delay_seconds: float = 0.35) -> None:
        self.delay_seconds = delay_seconds
        self._locks: dict[str, asyncio.Lock] = {}
        self._next_at: dict[str, float] = {}

    async def wait(self, host: str) -> None:
        lock = self._locks.setdefault(host, asyncio.Lock())
        async with lock:
            now = time.monotonic()
            scheduled = self._next_at.get(host, 0.0)
            if now < scheduled:
                await asyncio.sleep(scheduled - now)
            self._next_at[host] = time.monotonic() + self.delay_seconds


class UrlVerifier:
    def __init__(self, cache_dir: Path, concurrency: int = 8) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.concurrency = concurrency
        self.limiter = DomainLimiter()

    def _cache_path(self, url: str) -> Path:
        digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.json"

    def _read_cache(self, url: str) -> PageCapture | None:
        path = self._cache_path(url)
        if not path.exists():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        if payload.get("version") != _CACHE_VERSION:
            return None
        fetched = datetime.fromisoformat(payload["fetchedAt"])
        age = datetime.now(UTC) - fetched
        if age.total_seconds() > 6 * 3600:
            return None
        return PageCapture(
            requested_url=url,
            final_url=payload["finalUrl"],
            http_status=int(payload["httpStatus"]),
            head_status=payload.get("headStatus"),
            note=payload.get("note"),
            html=payload.get("html") or "",
            fetched_at=payload["fetchedAt"],
            ok=bool(payload["ok"]),
        )

    def _write_cache(self, capture: PageCapture) -> None:
        path = self._cache_path(capture.requested_url)
        payload = {
            "version": _CACHE_VERSION,
            "finalUrl": capture.final_url,
            "httpStatus": capture.http_status,
            "headStatus": capture.head_status,
            "note": capture.note,
            "html": capture.html[:150_000],
            "fetchedAt": capture.fetched_at,
            "ok": capture.ok,
        }
        path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    async def verify_many(self, urls: list[str]) -> dict[str, PageCapture]:
        unique = list(dict.fromkeys(urls))
        results: dict[str, PageCapture] = {}
        timeout = httpx.Timeout(MAX_TIMEOUT_SECONDS, connect=MAX_TIMEOUT_SECONDS)
        limits = httpx.Limits(max_connections=self.concurrency, max_keepalive_connections=self.concurrency)
        async with httpx.AsyncClient(
            transport=GuardedTransport(),
            timeout=timeout,
            follow_redirects=False,
            max_redirects=MAX_REDIRECTS,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"},
            limits=limits,
        ) as client:
            semaphore = asyncio.Semaphore(self.concurrency)
            done = 0

            async def _one(url: str) -> None:
                nonlocal done
                cached = self._read_cache(url)
                if cached is not None:
                    results[url] = cached
                else:
                    async with semaphore:
                        capture = await self._verify(client, url)
                    results[url] = capture
                    self._write_cache(capture)
                done += 1
                if done % 20 == 0 or done == len(unique):
                    print(f"verified {done}/{len(unique)}", flush=True)

            await asyncio.gather(*[_one(url) for url in unique])
        return results

    async def _verify(self, client: httpx.AsyncClient, url: str) -> PageCapture:
        fetched_at = datetime.now(UTC).isoformat()
        try:
            current = validate_request_url(url)
        except UnsafeUrlError as exc:
            return PageCapture(url, url, 0, None, f"blocked: {exc}", "", fetched_at, False)

        head_status: int | None = None
        try:
            host = httpx.URL(current).host or ""
            await self.limiter.wait(host)
            head_response = await _request(client, "HEAD", current)
            head_status = head_response.status_code
            if head_response.is_redirect:
                head_status = head_response.status_code
        except (httpx.HTTPError, UnsafeUrlError):
            head_status = None

        try:
            response, final_url, body = await self._get_limited(client, current)
        except UnsafeUrlError as exc:
            return PageCapture(url, current, 0, head_status, f"blocked: {exc}", "", fetched_at, False)
        except httpx.HTTPError as exc:
            return PageCapture(url, current, 0, head_status, f"unreachable: {type(exc).__name__}", "", fetched_at, False)

        note = None
        if head_status == 403 and response.status_code < 400:
            note = "HEAD 403; GET reachable"
        ok = 200 <= response.status_code < 400 and bool(body.strip() or response.status_code < 300)
        if response.status_code == 403:
            note = note or "GET 403"
            ok = False
        if response.status_code >= 400:
            ok = False
        html = body if "html" in response.headers.get("content-type", "text/html") or body.lstrip().startswith("<") else ""
        if not html and body and response.status_code < 400:
            html = body
        if ok and html and len(clean_product_text(html)) < 60:
            extra = subpage_url(html, final_url)
            if extra:
                try:
                    sub_response, sub_url, sub_body = await self._get_limited(client, extra)
                except (httpx.HTTPError, UnsafeUrlError):
                    sub_response = None
                    sub_url = extra
                    sub_body = ""
                if sub_response is not None and sub_response.status_code < 400 and len(clean_product_text(sub_body)) >= 60:
                    html = sub_body
                    final_url = sub_url
                    note = (note + "; " if note else "") + "product subpage"
        return PageCapture(url, final_url, response.status_code, head_status, note, html[:150_000], fetched_at, ok)

    async def _get_limited(
        self, client: httpx.AsyncClient, url: str
    ) -> tuple[httpx.Response, str, str]:
        current = url
        response: httpx.Response | None = None
        for hop in range(MAX_REDIRECTS + 1):
            current = validate_request_url(current)
            host = httpx.URL(current).host or ""
            await self.limiter.wait(host)
            response = await _request(client, "GET", current)
            if response.status_code in {301, 302, 303, 307, 308} and hop < MAX_REDIRECTS:
                location = response.headers.get("location")
                if not location:
                    break
                current = str(httpx.URL(current).join(location))
                continue
            if response.status_code in {301, 302, 303, 307, 308}:
                raise httpx.HTTPError("too many redirects")
            break
        if response is None:
            raise httpx.HTTPError("no response")
        raw = response.content[: MAX_BODY_BYTES + 1]
        if len(raw) > MAX_BODY_BYTES:
            raw = raw[:MAX_BODY_BYTES]
        encoding = response.encoding or "utf-8"
        text = raw.decode(encoding, errors="replace")
        return response, current, text


@retry(
    retry=retry_if_exception_type(httpx.TransportError),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.4, max=3),
    reraise=True,
)
async def _request(client: httpx.AsyncClient, method: str, url: str) -> httpx.Response:
    validate_request_url(url)
    return await client.request(method, url)
