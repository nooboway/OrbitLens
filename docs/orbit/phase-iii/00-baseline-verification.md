# 00 — Baseline Verification and Preservation

Date: 2026-12-26. New branch: `feature/orbit-phase-iii-validation` (local only, not pushed). Phase II checkpoint preserved as branch `phase-ii-checkpoint-fafaaf1` and tag `orbit-phase-ii` at `fafaaf1`; Phase I checkpoint remains `phase-i-checkpoint-11d0a58` / tag `orbit-phase-i` at `11d0a58`. Production baseline `7c1ce0e` and branches `main`, `feature/orbit-procurement`, `migration/brace-frontend` were not modified. Working tree had one unrelated untracked directory `docs/migration/` from a prior review; left untouched. No secrets inspected or printed. Environment configuration names only: `DATABASE_URL`, optional `ORBIT_CA_BASE64`, optional `AGENT402_BASE_URL`, collector `ORBIT_*`, procurement provisioning `ORBIT_PROCUREMENT_*`; no values printed.

## Repository instructions / skills

`AGENTS.md` read: preserve existing work, prove official SDK flows on testnet before expanding interface, atomic quantities, isolate sources, distinguish assertions/ledger/allocation, keep signing material out of telemetry, never sign on mainnet, record reproducible commands/results/limitations. All Phase III work respects these; no mainnet signing code was executed; pilot runner is disabled/dry-run and contains no signing implementation.

Phase I/II docs (`docs/orbit/00`–`12`, `docs/orbit/phase-ii/00`–`10`, evidence and visual manifest) and Phase 0 (`C:\Users\dev\OrbitLens-Phase0`, especially 07 experimental design, 08 licensing/eligibility, 09 implementation plan, 10 acceptance criteria, sources and evidence) were read before implementation. Skills available in the environment were considered; no design skill was needed because Phase III freezes the frontend (only targeted rate limiting, evidence and pilot infrastructure were implemented; no redesign).

## Reproduced Phase II baseline (before Phase III edits)

| Check | Command | Result |
|---|---|---|
| Legacy OrbitLens suite | `npm test` | 19/19 pass |
| Type check | `npm run typecheck` | pass (exit 0) |
| Production build | `npm run build` | pass (exit 0) |
| Lint | `npm run lint` | exit 0, 0 errors, 43 style warnings, 10 infos |
| Engine / Agent402 / validator / migration unit tests | `npm run test:orbit` first part | pass (16 engine, 6 adapter, 12 validator, 1 migration) |
| Phase I API checks | `npm run test:orbit` | 12/12 pass |
| Phase II API/policy/financial checks | `npm run test:orbit` | 14/14 pass |
| Degraded dependency checks | `npm run test:orbit` | 3/3 pass |
| Browser acceptance | `node orbit-browser-test.mjs` | 7/7 pass (1440/390, no overflow/page errors) |
| Historical submission verification | `node submission/verify.mjs` | pass exit 0; counts preserved |
| Read-only Stellar testnet tx verification | `node scripts/orbit-verify-evidence.mjs docs/orbit/phase-ii/evidence/testnet-lifecycle.json` | 11/11 found SUCCESS, ledger matched, savings arithmetic 2,000 micro-USD (50.00%) matched |
| File integrity | `git status --short` | only `docs/migration/` untracked before Phase III edits; no tracked changes |

Historical Phase I evidence (`docs/orbit/evidence/testnet-lifecycle.json`, Phase I simulated evaluation, Phase I screenshots) was restored/preserved at `11d0a58` and not modified by Phase III. Phase II evidence under `docs/orbit/phase-ii/` was copied/read but Phase III writes only under `docs/orbit/phase-iii/` and additive code/tests/scripts. Phase III supplier/preflight evidence is under `docs/orbit/phase-iii/evidence/`.

## Source/trust-boundary reconstruction (summary)

- Public browser UI (`/`, `/orbit`) holds bearer token in memory; calls Next API route `/api/procurement/*`.
- Route authenticates actor digest → org/role scoped DB access. Adds Phase III process-local rate limiter (defence in depth; see security docs). Policy/engine/validator/migrations from Phase II unchanged in semantics except additive rate-limit import.
- External agent (not Orbit) signs/settles Stellar x402/MPP payments; submits tx hash + bounded response material; API verifies settlement on Stellar testnet RPC, recomputes attempt binding digest, runs frozen validator registry, records provenance/authoritative flag, updates performance/savings; optional merchant attestation compares collector response digest.
- Read-only mainnet verification module uses public mainnet RPC and decodes SAC transfer events; disabled pilot runner uses pure controls only (no signing path in this build).
- Evidence chain distinctions: caller-asserted vs server-validated material vs merchant-attested vs oracle/simulated/testnet/public-mainnet-reference. Residual authenticity gap (client-submitted bytes) remains documented.

## Discrepancies found in baseline reproduction

None material. Minor notes: Phase II docs cited final lint 43 warnings/10 infos (matches); Phase II visual review demo uses recorded testnet settlement txs with synthetic response material (labelled in manifest/PDF); `docs/migration/` remains untracked unrelated; Phase II simulation results were updated before Phase III and are clearly labelled synthetic. No tests were weakened to reproduce baseline. The Phase III baseline passed; no human checkpoint stop required.

## Checkpoints

- `phase-ii-checkpoint-fafaaf1` / `orbit-phase-ii` = `fafaaf1` (Phase II)
- `phase-i-checkpoint-11d0a58` / `orbit-phase-i` = `11d0a58` (Phase I)
- Production baseline `7c1ce0e` preserved; no production deployment, submission change or migration run against any production database.
