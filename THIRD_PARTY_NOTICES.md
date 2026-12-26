# Third-Party Notices

## OrbitLens

Copyright and license: see `LICENSE` (MIT). Orbit Phase I additions are contributed under the same MIT license.

## Orbit Phase I (procurement intelligence)

Orbit's procurement engine, Agent402 read-only HTTP adapter, migration `003.sql`, `/api/procurement` route, Orbit UI, scripts and tests are original to this repository. No third-party source files were copied and no new npm dependencies were added.

External services referenced:

- **Agent402** (`https://agent402.tools`) — only its public read-only HTTP discovery endpoints (`/api/find`, `/api/route`) are called at runtime. No Agent402 server or client source code is included. Phase 0 review recorded the Agent402 server as AGPL-3.0-or-later and client/adapters as MIT; the hosted service remains subject to Agent402's own terms. Any paid use requires owner review. Agent402 provider metadata is attributed in decision output and documentation.
- **Stellar / x402 / MPP** — existing repository dependencies and public Stellar testnet RPC/friendbot are used for settlement verification and testnet evidence only. No mainnet funds or keys are used.

Phase II added no new dependencies and copied no third-party source. It adds an original deterministic delivery validator, migration 004, server-side evidence validation and UI refinements. Public Agent402 discovery and free seller HTTP 402 quote reads were used read-only in preflight; no paid API calls were made. Detailed Phase II review: `docs/orbit/phase-ii/03-security-findings.md`, `09-hackathon-eligibility.md`, `10-release-readiness.md`.

Projects inspected during Phase 0 but not copied or used at runtime: Enterprise Agent Procurement (MIT), tryx402 (MIT), and Agent402 source (server AGPL-3.0-or-later; client/adapters MIT). No Brace branch code or assets are included.

## Existing dependencies

See `package.json` / `package-lock.json` for the pre-existing dependency tree and their licenses. Fonts already bundled by the app: Source Serif 4 and IBM Plex Sans (`@fontsource`), Geist.
