# Terminal UI design

Institutional workstation. Bloomberg density, Linear restraint, Palantir seriousness. The product is a sourcing terminal, not a marketing site.

## Palette

- Canvas `#09090B`
- Panel `#111114`
- Elevated `#18181B`
- Hairline `1px solid #27272A`
- Primary text `#F4F4F5`
- Muted `#71717A`
- Emerald `#10B981` — Fast-Track, synergy, viable
- Amber `#F59E0B` — watchlist, caution
- Red `#EF4444` — portfolio overlap risk, tarpit
- Cyan `#38BDF8` — active selection, YC benchmark

No purple or blue gradients. No glassmorphism. No glow blobs. No hero banners. No giant `rounded-2xl` or `rounded-3xl` cards. No emoji in chrome. No filler copy.

## Type

- UI: IBM Plex Sans or Inter, loaded with `next/font` so the font is self-hosted at build time.
- Every number, score, percent, coordinate, date, status tag, and table cell: JetBrains Mono with `font-variant-numeric: tabular-nums`.

## Geometry

- Corners: `rounded-sm`, maximum 4px.
- Top command bar: 44px.
- Split pane: analytical canvas plus a collapsible right inspector.
- Dense tables with sticky headers via `@tanstack/react-table`.
- Icons: `lucide-react` only, `size={14}`, `strokeWidth={1.5}`.

## Keys

- `1` Deal Sourcing
- `2` White-Space
- `/` focus thesis search
- `Esc` close the drawer, then the modal

Ignore shortcuts while an input is focused, except `Esc`.

## Copy

Turkish UI labels. Keep standard English VC and tech terms (`FAST-TRACK`, `OVERLAP RISK`, `YC_REF`, batch codes, vertical names). Monospace brand line stays `DEEPTECH.TERM // VC SOURCING & WHITE-SPACE`.
