# Testing standards

## Python

`pytest` from `pipeline/`:

- Connector parsers against saved fixtures from real public responses
- Cosine similarity bounds
- Overlap thresholds (`0.80`, `0.55`)
- Inverse-gap math `1 - closestLocalSimilarity`
- Dataset integrity on `web/public/data/dataset.json`: minimum counts per role, http(s) URLs, non-empty 384-d embeddings, coordinates in `[0, 100]`, zero duplicate domains, zero PII
- Similarity values are not a constant

## Web

`vitest` and `@testing-library/react`:

- Pure domain strategies
- Thesis search
- Weight changes re-rank rows
- Founder constraints filter and re-score
- Shortlist Markdown export escapes HTML
- Mode switching via the `1` and `2` keys

## Gate

Do not call the terminal production-ready until `ruff`, `pytest`, `typecheck`, `lint`, `vitest`, and `next build` have been executed and the failures fixed.
