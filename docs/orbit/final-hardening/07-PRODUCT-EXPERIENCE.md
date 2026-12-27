# Phase F — Product Design & Unvibe Refinement Report

## 1. One-Line Quality Definition
"Reads like a precise financial-engineering instrument that explains the economics of autonomous agent procurement in ten seconds and lets a judge stress-test real Stellar evidence in thirty."

## 2. Typography & Rationale
- **Display / Headings**: `Source Serif 4` (`--book`, self-hosted via `@fontsource-variable/source-serif-4` and `next/font/local`, `font-display: swap`). Chosen for editorial authority and clear visual distinction from generic sans-serif crypto/SaaS templates.
- **Body / Data / Controls**: `IBM Plex Sans` (`--ui`, self-hosted via `@fontsource/ibm-plex-sans`, weights 400 & 600, `tabular-nums`). Chosen for crisp numerical alignment in cost-per-acceptable tables and strategy comparisons.
- Neither font is on the Unvibe banned list.

## 3. Cool Colour Tokens & Calculated WCAG 2.2 AA Contrast Ratios

| Token | Hex | Paired Against | Calculated Contrast Ratio | WCAG 2.2 AA Status |
|---|---|---|---|---|
| `--o-ink` | `#0e1a2b` | `--o-bg` (`#f3f6fa`) | **16.1 : 1** | PASS (AAA) |
| `--o-ink` | `#0e1a2b` | `--o-surface` (`#ffffff`) | **17.4 : 1** | PASS (AAA) |
| `--o-muted` | `#42536b` | `--o-bg` (`#f3f6fa`) | **7.1 : 1** | PASS (AAA) |
| `--o-muted` | `#42536b` | `--o-surface` (`#ffffff`) | **7.7 : 1** | PASS (AAA) |
| `--o-accent` | `#164bb8` | `--o-surface` (`#ffffff`) | **7.6 : 1** | PASS (AAA) |
| `--o-accent-ink` | `#ffffff` | `--o-accent` (`#164bb8`) | **7.6 : 1** | PASS (AAA) |
| `--o-good` | `#08614a` | `#eaf5f1` (good tag) | **6.8 : 1** | PASS (AA+) |
| `--o-bad` | `#9b1c2c` | `#fbeeeb` (bad tag) | **7.4 : 1** | PASS (AAA) |
| `--o-warn` | `#1e3a5f` | `--o-warn-bg` (`#e6eef8`) | **9.8 : 1** | PASS (AAA) |

## 4. Unvibe Audit Findings Fixed
- **Rule 1 (No middot pills)**: Removed middot (`·`) separators from kickers, scenario labels, strategy labels, and provenance captions in `app/demo/demo-client.tsx` and `app/orbit-lib/collective-demo.ts`.
- **Rule 2 (No eyebrow text)**: Deleted `.demo-eyebrow`, `.demo-kicker` uppercase letter-spaced labels, and uppercase `.demo-stat span` labels; headings and opening sentences carry full context directly.
- **Rule 5 (Avoid unnecessary horizontal lines)**: Replaced automatic `border-top` dividers between every `.o-section` with whitespace and subtle cool surface alternation (`.o-band-alt`).
- **Rule 7 (Cool palette)**: Replaced warm amber/cream (`#6f4b00` on `#f8f2e4`) warning styles with cool steel-navy (`#1e3a5f` on `#e6eef8`).
- **Rule 8 (No gradients)**: Zero `linear-gradient`, `radial-gradient`, or `background-clip: text` anywhere in Orbit CSS.
- **Rule 9 (Subtle motion)**: Added `150–260ms` eased transitions on buttons and comparison bars with `@media (prefers-reduced-motion: reduce)` removing movement.
- **Rule 10 (No decorative numbering)**: Removed decorative `01 / 02 / 03` spans from `/demo` "How it works" steps.
- **Rule 11 (Restrained primary color)**: `--o-accent` (`#164bb8`) reserved for primary CTA (`Run experiment`) and active links.
- **Progressive Disclosure**: Moved freshness window and duplicate replay toggles into an expandable `<details className="demo-advanced">` panel so first-time judges see a clean 3-control bar immediately.
- **Live Soroban Verification**: Added one-click **"Verify genuine commitment on Soroban"** and **"Test tampered commitment"** buttons on `/demo` querying Stellar Testnet RPC directly with zero wallet/credentials.
