# Clean architecture

All file, class, interface, method, and variable names are English.

## Python

- Connector / adapter: `BaseStartupConnector` in `pipeline/src/ingest/`. One module per public source. A source can be added without rewriting the others.
- Pipeline chain: `ingest` -> `verify` -> `enrich` -> `embed` -> `export`. Do not skip a stage inside a connector.
- Contracts: Pydantic v2 models in `pipeline/src/models.py`.
- Tooling: `uv`, `pyproject.toml`, `ruff`.
- Parsing functions stay pure and fixture-testable. HTTP stays at the edge.

## Web

- Repository: `StartupDatasetRepository` validates `dataset.json` with Zod before the UI reads it.
- Strategy: `DealScoringStrategy`, `FounderFitScoringStrategy`, `ThesisSearchStrategy` are replaceable pure functions.
- Domain: `web/src/domain/` holds scoring, normalization, quadrant classification, overlap, inverse-gap ranking, URL sanitizing, and Markdown export. Zero React imports. `strict: true`. No `any`.

## Boundaries

React components call domain functions. They do not reimplement cosine similarity, overlap thresholds, or brief escaping.
