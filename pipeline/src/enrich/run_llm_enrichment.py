"""Write bilingual studio copy into the local enrichment cache.

Uses OPENAI_API_KEY and OPENAI_BASE_URL, so the same command works with OpenAI,
a Gemini OpenAI-compatible endpoint, or a local Ollama / LM Studio server.
Without a key the cache is left unchanged.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[3]
DATASET = ROOT / "web" / "public" / "data" / "dataset.json"
CACHE = ROOT / "pipeline" / "cache" / "enrichment_cache.json"


def main() -> None:
    api_key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not api_key:
        print("OPENAI_API_KEY unset; enrichment cache unchanged")
        return
    if not DATASET.exists():
        raise SystemExit("dataset.json is missing; run the pipeline first")
    payload = json.loads(DATASET.read_text(encoding="utf-8"))
    cache: dict[str, dict] = {}
    if CACHE.exists():
        try:
            loaded = json.loads(CACHE.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                cache = loaded
        except (OSError, json.JSONDecodeError):
            cache = {}
    base_url = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    pending = []
    for row in payload.get("startups", []):
        if row.get("role") != "YC_REF":
            continue
        description = str(row.get("description") or "")
        digest = hashlib.sha256(f"{model}|{description}".encode()).hexdigest()
        if digest not in cache:
            pending.append((digest, row.get("displayName") or row.get("name"), description, row.get("vertical")))
    if not pending:
        print(f"enrichment cache already covers the YC rows ({len(cache)} entries)")
        return

    async def _run() -> None:
        async with httpx.AsyncClient(timeout=40) as client:
            for digest, name, description, vertical in pending:
                result = await _complete(client, base_url, api_key, model, name, vertical, description)
                if result is None:
                    print(f"skipped {name}")
                    continue
                cache[digest] = result
                print(f"enriched {name}")
                CACHE.parent.mkdir(parents=True, exist_ok=True)
                CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")

    asyncio.run(_run())
    print(f"wrote {CACHE}")


async def _complete(
    client: httpx.AsyncClient,
    base_url: str,
    api_key: str,
    model: str,
    name: str,
    vertical: str,
    description: str,
) -> dict | None:
    instruction = {
        "company": name,
        "vertical": vertical,
        "publicDescription": description[:700],
        "instruction": (
            "Return JSON only. Fields localizationAngle, wedgeMvp, and firstTenCustomers "
            "must each be an object with tr and en strings. Do not paste the source sentence "
            "unchanged into the Turkish text. Do not invent customers, emails, phones, or metrics. "
            "gapReason must be one of: Untapped Opportunity, Heavy B2G/Enterprise Cycle, "
            "Data/Integration Barrier, High CapEx Hardware."
        ),
    }
    try:
        response = await client.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "temperature": 0,
                "messages": [
                    {"role": "system", "content": "You write concise bilingual venture notes. Reply with JSON only."},
                    {"role": "user", "content": json.dumps(instruction, ensure_ascii=False)},
                ],
            },
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        parsed = json.loads(content)
    except (httpx.HTTPError, KeyError, IndexError, json.JSONDecodeError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


if __name__ == "__main__":
    main()
