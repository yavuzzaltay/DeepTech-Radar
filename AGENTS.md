# DeepTech Deal Sourcing Terminal

Production monorepo for an early-stage DeepTech VC workstation (METU70 Ventures thesis, Y Combinator benchmark). The UI reads one verified file, `web/public/data/dataset.json`. That file is produced only by the Python pipeline. Do not hand-edit it and do not add fictional startups.

## Layout

- `pipeline/` — ingestion, liveness checks, embeddings, overlap, UMAP, export
- `web/` — Next.js terminal. Pure domain math lives in `web/src/domain/` and must not import React
- `.agents/skills/` — design, architecture, data, test, and KVKK rules
- `.github/workflows/` — `ci.yml` and `refresh-data.yml`

## Commands

```text
cd pipeline && uv sync && uv run python -m src.run_pipeline
cd pipeline && uv run ruff check src tests && uv run pytest -v
cd web && npm run typecheck && npm run lint && npm test -- --run && npm run build
```

## Data rules

- Every startup comes from a live public response in the same run that wrote `dataset.json`.
- Required provenance on every record: `sourceName`, `sourceUrl`, `fetchedAt`, `httpStatus`.
- Entity roles: `YC_REF`, `METU70_PORTFOLIO`, `TR_CANDIDATE`, `EU_CANDIDATE`.
- No personal data. The PII guard must pass before export.
- Optional `GITHUB_TOKEN` and `OPENAI_API_KEY` / `OPENAI_BASE_URL`. The pipeline must succeed when both are unset.
- Names in code are English. UI copy is Turkish, with English VC/tech terms and monospace status tags.

## UI rules

Bloomberg-density workstation. Canvas `#09090B`, hairline `#27272A`, semantic accents only (emerald, amber, red, cyan). No gradients, glass, hero banners, or emoji chrome. Scores are tabular JetBrains Mono and every composite score has a per-factor breakdown.

## Verification

Do not claim the dataset or the build is ready until the pipeline, `pytest`, and the web typecheck, lint, vitest, and `next build` have been run in this workspace.
