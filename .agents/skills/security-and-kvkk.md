# Security and KVKK

B2B corporate metadata only. The dataset is public-source lineage with no cookies and no third-party analytics.

## Banned fields

Never collect or store personal email, phone number, TCKN, residential address, VAT number, or a personal social profile (`linkedin.com/in`, personal Twitter handles). Company name, corporate domain, public product text, vertical, country, stage, public grant program name, and corporate GitHub organization metrics are allowed.

## PII gate

`pipeline/src/verify/pii_guard.py` scans every string before export. Strip or reject emails, phone numbers, and checksum-valid TCKN values. `pytest` must assert the generated `web/public/data/dataset.json` contains none of these.

## Requests

`url_verifier.py`:

- Allow only `http` and `https`
- Resolve DNS and block loopback, private, link-local, multicast, and reserved addresses via `ipaddress`
- Timeout at most 8 seconds
- At most 3 redirects, re-check each hop
- Response body cap 2MB
- Per-domain delay
- No secrets in logs

## Web

- `sanitizeExternalUrl()` allowlists `http:` and `https:` before any `<a href>`
- Anchors use `rel="noopener noreferrer"`
- Markdown and print views escape HTML and strip control characters
- `next.config` sends `Content-Security-Policy` (no `unsafe-eval`, `default-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`
- Fonts through `next/font` only
- The audit modal states public-source lineage, the KVKK correction path, and that the app sets no tracking cookies

## Secrets and audits

No hardcoded secrets. `.env.example` documents optional variables. `.gitignore` ignores `.env`. CI runs `npm audit --audit-level=high` and `pip-audit`.

## Scores

Every Mode 1 and Mode 2 composite returns a per-factor breakdown from the domain layer and the inspector renders it. No black-box totals.
