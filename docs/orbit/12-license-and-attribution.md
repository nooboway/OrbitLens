# 12 — License and Attribution

## OrbitLens foundation

Orbit builds on the existing OrbitLens repository, which is **MIT licensed** (`LICENSE` retained unchanged). Existing source, evidence, submission materials, routes and tests were preserved; no license headers were removed.

## New Orbit code

All Phase I procurement code (engine, Agent402 HTTP adapter, migration 003, procurement API route, Orbit UI, operator scripts, tests) was written in this repository for this branch. It is contributed under the repository's existing MIT license.

## Agent402

- No Agent402 source code — server, client, MCP, facilitator or adapters — was copied, vendored, or linked as a dependency. The adapter calls the hosted public HTTP endpoints `https://agent402.tools/api/find` and `/api/route` as an external service.
- Phase 0 review recorded the Agent402 server as AGPL-3.0-or-later and client/adapters as MIT. Because Orbit contains no Agent402 code, no AGPL source obligations are triggered by the current adapter; using the hosted service remains subject to Agent402's service terms, and any future paid execution through Agent402 should be reviewed by the owner before deployment.
- Provider ranking, scores, health, and seller text are attributed to Agent402 as external provider metadata and are not presented as Orbit's own measurements.

## Referenced projects from Phase 0 (not copied)

- Enterprise Agent Procurement (MIT) and tryx402 (MIT) were inspected in Phase 0 and are not copied or used at runtime; Orbit's policy/approval/budget design is original to this branch, informed by the Phase 0 assessment.
- No Brace branch code, assets, or ticketing UI was reused.

## Fonts, icons, dependencies

- UI uses fonts already loaded by the existing app (`@fontsource-variable/source-serif-4`, `@fontsource/ibm-plex-sans`, Geist) and the existing Next/React dependencies. The Orbit mark is an inline SVG authored for this branch (no third-party logo/asset).
- No new third-party packages were added in Phase I.

## Evidence and sanitization

- Evidence under `docs/orbit/evidence/` contains public testnet transaction hashes, public keys of disposable friendbot accounts, order/decision ids, public Agent402 response data, and screenshots without access tokens.
- No secret keys, seed phrases, bearer tokens, database URLs, or production credentials are stored in evidence or docs. Actor and approval tokens in tests are generated in memory and only hashes are persisted.
- Existing OrbitLens evidence and submission files were not modified; `node submission/verify.mjs` passes with the original counts.

## Third-party notices

See repository root `THIRD_PARTY_NOTICES.md` for the consolidated notice list and the Orbit-specific statement.
