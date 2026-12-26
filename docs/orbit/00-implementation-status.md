# 00 — Orbit Phase I Implementation Status

Date: 2026-12-26 (UTC). Branch: `feature/orbit-procurement`, created from production baseline `7c1ce0e4ad0a7da3ceae3eaba714fbab95d04616`. Nothing has been merged, pushed, deployed, or paid for on mainnet. No Agent402 paid request was made.

## Verdict

**CONDITIONAL RELEASE CANDIDATE — READY FOR OWNER ACCEPTANCE within the conditions below.** The four Phase I mechanisms are implemented and verified end-to-end on Stellar testnet and isolated Postgres-compatible infrastructure. The external Agent402 market pilot is blocked pending explicit mainnet expenditure authorization and was not run. No external-market savings claim is made.

## Capability classification

| Capability | Classification | Evidence |
|---|---|---|
| Outcome-adjusted supplier selection engine (integer micro-USD, Wilson lower/upper bounds, cold-start discipline, eligibility filters, explanations, deterministic decision hash, Baselines A/B) | **IMPLEMENTED AND VERIFIED** | `app/orbit-lib/engine.ts`; `orbit-engine-test.mjs` 13/13 pass; API decision tests; browser decision view |
| Evidence-backed, capability-specific supplier performance | **IMPLEMENTED AND VERIFIED** | Migration `003.sql`; API outcome recording; testnet lifecycle updated merchant to 8 acceptable / 1 invalid from genuine verified tx; budget supplier 1 acceptable / 1 invalid |
| Agent402 read-only discovery adapter (free `/api/find` + `/api/route`, caching, timeout, 429/stale fallback, provenance, untrusted-text handling) | **IMPLEMENTED AND VERIFIED** (mocked/fixture tests) + live probes recorded; live calls inside API are cache-tolerant | `app/orbit-lib/agent402.ts`; `orbit-agent402-test.mjs` 6/6; `docs/orbit/evidence/agent402/` |
| Policy-controlled purchase orders, scoped one-time approvals, atomic daily budget reservations, idempotent orders | **IMPLEMENTED AND VERIFIED** | `app/api/procurement/[...path]/route.ts`; `orbit-api-test.mjs` 12 checks; migration test |
| Stellar settlement verification and delivery-outcome linkage (x402 + MPP testnet) | **IMPLEMENTED AND VERIFIED on Stellar testnet with controlled team merchant** | 11 genuine testnet transactions in `docs/orbit/evidence/testnet-lifecycle.json`; verification reuses `verify.ts` RPC retrieval |
| Realized savings from executed baseline and Orbit outcomes | **IMPLEMENTED AND VERIFIED in controlled testnet comparative run + simulated evaluation** | `POST /orders/:id/savings`; testnet combined realized savings 2,000 micro-USD (50.00%) on controlled arms; `docs/orbit/evidence/controlled-evaluation.json` |
| Orbit product experience: landing `/`, workspace `/orbit` with five consolidated areas | **IMPLEMENTED AND VERIFIED** at 1440px and 390px | `orbit-browser-test.mjs`; screenshots in `docs/orbit/evidence/screenshots/` |
| Legacy OrbitLens routes, evidence, archive, collector | **PRESERVED / VERIFIED** | `npm test` 19/19; `app-test`, `browser-test`, `collector-test`, `submission/verify.mjs` all pass |
| External Agent402 paid comparative experiment on Stellar mainnet | **BLOCKED — OWNER AUTHORIZATION REQUIRED** | Not executed; $0 mainnet; $0 paid Agent402 |
| Feature flag for production default-off deployment | **PARTIAL / DEFERRED** | Procurement routes are additive under `/api/procurement` and `/orbit`; no flag wiring added to production env since nothing is deployed. Owner decision needed before deployment. |
| Per-supplier/day budget cap, server-side acceptance validator execution, merchant corroboration on procurement attempts, automatic retries across orders | **DEFERRED (documented gaps)** | See `06-security-and-policy.md` and `11-release-readiness.md` |

## Owner checkpoints still required

1. Mainnet expenditure decision: approve a capped external pilot (proposed ≤ $5) or accept the Phase I result as controlled-testnet + simulation only.
2. Hackathon/BUIDL modification eligibility: resolve whether the existing OrbitLens submission may present Orbit as a Phase I addition; until then the existing production deployment and submission are untouched.
3. Permission to merge/push/deploy; no such action was taken.
4. Review of residual warnings/limitations (lint reports 0 errors, 40 style warnings; see `10-test-and-acceptance.md`).

## Key files

- Engine: `app/orbit-lib/engine.ts`
- Agent402 adapter: `app/orbit-lib/agent402.ts`
- Additive schema: `migrations/003.sql` (also applied by `migrate.mjs`)
- Procurement API: `app/api/procurement/[...path]/route.ts`
- Orbit UI: `app/orbit/orbit-landing.tsx`, `app/orbit/orbit-workspace.tsx`, `app/orbit/orbit.css`, `app/orbit/page.tsx`, `app/[[...slug]]/page.tsx` (renders Orbit landing at `/`), `app/session.tsx` (Orbit owns shell for `/` and `/orbit`)
- Operator scripts: `scripts/orbit-provision.mjs`, `scripts/orbit-seed-offers.mjs`, `scripts/orbit-e2e-testnet.mjs`, `scripts/orbit-evaluation.mjs`
- Docs: `docs/orbit/00`–`12`; sanitized evidence: `docs/orbit/evidence/`
