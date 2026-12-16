"""Corporate GitHub organization metrics from the public REST API."""

from __future__ import annotations

import json
import math
import os
from datetime import UTC, datetime
from pathlib import Path

import httpx

from src.verify.page_extract import github_orgs

_API = "https://api.github.com"


class GithubSignalEnricher:
    def __init__(self, cache_path: Path) -> None:
        self.cache_path = cache_path
        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        self.cache: dict[str, dict] = {}
        if cache_path.exists():
            try:
                loaded = json.loads(cache_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    self.cache = loaded
            except (OSError, json.JSONDecodeError):
                self.cache = {}
        self._remaining = 50

    def orgs_from_html(self, html: str) -> list[str]:
        return github_orgs(html)

    async def enrich(self, client: httpx.AsyncClient, orgs: list[str]) -> dict[str, dict]:
        token = os.environ.get("GITHUB_TOKEN", "").strip()
        headers = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "DeepTechRadar",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if token:
            headers["Authorization"] = f"Bearer {token}"
        results: dict[str, dict] = {}
        for org in orgs:
            cached = self.cache.get(org.casefold())
            if cached:
                results[org] = cached
                continue
            if self._remaining < 3:
                results[org] = {"org": org, "metricsStatus": "rate_limited", "profileUrl": f"https://github.com/{org}"}
                continue
            payload = await self._fetch_org(client, org, headers)
            self.cache[org.casefold()] = payload
            results[org] = payload
        self.cache_path.write_text(json.dumps(self.cache, ensure_ascii=False), encoding="utf-8")
        return results

    async def _fetch_org(self, client: httpx.AsyncClient, org: str, headers: dict[str, str]) -> dict:
        profile_url = f"https://github.com/{org}"
        try:
            response = await client.get(f"{_API}/orgs/{org}", headers=headers, timeout=8, follow_redirects=False)
        except httpx.HTTPError:
            return {"org": org, "profileUrl": profile_url, "metricsStatus": "error"}
        self._remember_limit(response)
        if response.status_code == 404:
            return {"org": org, "profileUrl": profile_url, "metricsStatus": "not_found"}
        if response.status_code == 403:
            return {"org": org, "profileUrl": profile_url, "metricsStatus": "rate_limited"}
        if response.status_code >= 400:
            return {"org": org, "profileUrl": profile_url, "metricsStatus": "error"}
        body = response.json()
        if str(body.get("type") or "") != "Organization":
            # Personal profiles are out of scope for KVKK.
            return {"org": org, "profileUrl": profile_url, "metricsStatus": "not_found"}
        repo_count = body.get("public_repos")
        stars = None
        last_push = None
        languages: list[str] = []
        status = "ok"
        if self._remaining >= 2:
            try:
                repos = await client.get(
                    f"{_API}/orgs/{org}/repos",
                    headers=headers,
                    timeout=8,
                    params={"per_page": 100, "type": "public", "sort": "pushed"},
                )
                self._remember_limit(repos)
                if repos.status_code == 200:
                    rows = repos.json()
                    if isinstance(rows, list):
                        stars = sum(int(item.get("stargazers_count") or 0) for item in rows if isinstance(item, dict))
                        pushes = [str(item.get("pushed_at")) for item in rows if isinstance(item, dict) and item.get("pushed_at")]
                        last_push = max(pushes) if pushes else None
                        languages = []
                        for item in rows:
                            if not isinstance(item, dict):
                                continue
                            language = str(item.get("language") or "").strip()
                            if language and language not in languages:
                                languages.append(language)
                        languages = languages[:6]
                elif repos.status_code == 403:
                    status = "rate_limited"
            except httpx.HTTPError:
                status = "error"
        return {
            "org": org,
            "profileUrl": profile_url,
            "publicRepoCount": int(repo_count) if isinstance(repo_count, int) else None,
            "totalStars": stars,
            "lastPushAt": last_push,
            "languages": languages if status == "ok" else [],
            "metricsStatus": status,
            "fetchedAt": datetime.now(UTC).isoformat(),
        }

    def _remember_limit(self, response: httpx.Response) -> None:
        remaining = response.headers.get("X-RateLimit-Remaining")
        if remaining is not None and remaining.isdigit():
            self._remaining = int(remaining)


def momentum_from_github(payload: dict | None) -> float:
    if not payload:
        return 0.0
    status = payload.get("metricsStatus")
    if status == "link_only":
        return 0.2
    stars = payload.get("totalStars")
    repos = payload.get("publicRepoCount")
    pushed = payload.get("lastPushAt")
    if not isinstance(stars, int) and not isinstance(repos, int):
        return 0.2 if status in {"rate_limited", "error"} else 0.0
    star_component = min(1.0, math.log1p(stars or 0) / math.log1p(400))
    repo_component = min(1.0, (repos or 0) / 20)
    recency = 0.15
    if isinstance(pushed, str) and pushed:
        try:
            when = datetime.fromisoformat(pushed.replace("Z", "+00:00"))
            age_days = (datetime.now(UTC) - when).days
            recency = 1.0 if age_days <= 180 else 0.45 if age_days <= 365 else 0.15
        except ValueError:
            recency = 0.15
    return round(min(1.0, 0.5 * star_component + 0.2 * repo_component + 0.3 * recency), 4)
