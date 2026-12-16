# Real data integrity

Never invent a startup, a website, a grant, a GitHub org, or a metric. Never paste a remembered company list into `dataset.json`.

## Provenance

Every exported startup comes from a connector that ran against a live public source in the pipeline process. Persist `sourceName`, `sourceUrl`, and `fetchedAt` (ISO-8601). Website checks persist `httpStatus`.

## Liveness

`url_verifier.py` checks each official website with async `httpx`, retries, and a browser-like User-Agent. Normalize domains and drop duplicates. Drop unreachable sites. If HEAD returns 403 and GET still returns a readable page, keep the row and record that note.

## Quotas

Production dataset size is 60 to 120 verified startups:

- `YC_REF`: 20–35 recent DeepTech YC companies
- `METU70_PORTFOLIO`: every real company parsed from the public METU70 portfolio pages
- `TR_CANDIDATE`: 15–35 early-stage Turkish DeepTech companies
- `EU_CANDIDATE`: 15–35 early-stage European DeepTech companies

Cover Cybersecurity, Defense/Dual-Use, Energy & Climate Tech, and Industrial AI.

## When a source blocks the client

Inspect the failure in the terminal. Switch that connector to a clean open API or another public directory. Do not replace the failure with invented companies. Record the failed URL and the fallback source in `pipeline/data/audit_report.md`.

## Quality

Reject descriptions shorter than 40 characters after PII scrubbing. Reject obvious non-product agencies and consultancies. Similarity scores in the exported set must have non-zero variance.
