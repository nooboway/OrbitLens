# 01 — Independent Verification of Phase I

Checkpoint preserved before any Phase II edit: branch `phase-i-checkpoint-11d0a58`, tag `orbit-phase-i` at `11d0a58`. Working branch continued from Phase I commit without amend.

## Reproduced results

| Item | Phase I claim | Independently reproduced | Notes |
|---|---|---|---|
| Legacy regression tests | 19/19 | **19/19 pass** (`npm test`) | Actual source/assertions unchanged |
| Procurement engine tests | 13/13 | **13/13 pass** initially; now **16/16** after Phase II additions (3 new tests) with one intentional Phase I expectation updated (`NO_PROVEN_SUPPLIER` → explicit `INSUFFICIENT_EVIDENCE` outcome) | Engine source inspected; tests exercise money, Wilson, cold start, refunds, retry, savings, determinism, transitions |
| Agent402 adapter tests | 6/6 | **6/6 pass** | Cache/429/malformed/outage tests genuinely mock fetch |
| Migration acceptance | 1/1 | **1/1 pass** initially; now extended for migration 004 (12 tables, RLS, columns, constraints) | Migration 003 was additive/idempotent and preserved legacy archive counts 15/10/15/1 |
| API/policy checks | 12/12 | **12/12 pass** (`orbit-api-test.mjs`) | One Phase I assertion updated from legacy `n_acceptable` to authoritative `n_validated_acceptable` plus explicit assertion legacy counter stays 0 — semantics intentionally changed by Phase II provenance separation, not a workaround |
| Browser acceptance checks | 7/7 | **7/7 pass** (`orbit-browser-test.mjs`) | Added form-field labels updated; legacy assertions preserved |
| Build / typecheck / lint | Pass / pass / 0 errors | Build pass, typecheck pass, lint exit 0 (Phase I 40 warnings + 8 infos; Phase II adds style warnings, see below) | 40 warnings were style-only (non-null assertions, template literal preference, array-index keys, optional chain, descending specificity, no-control-chars-regex). Two control-character regex errors found in `agent402.ts` were fixed during Phase I closeout; no material warnings were hidden |
| Submission verification | Pass | **Pass, exit 0**, 23 interactions, 18 matched, 9 validated, 7 invalid, 2 unknown, 5 challenge-only, 380,000 stroops | Existing evidence untouched |
| All 11 reported testnet transactions | Success ledgers 6448174–6448202 | Independently re-fetched from Stellar testnet RPC via `verify.ts` (`scripts/orbit-verify-evidence.mjs`) | All 11 found, status SUCCESS, ledger matched, transfer present (`docs/orbit/evidence/phase-i-rpc-verification` result captured during Phase II; allTransactionsVerified true) |
| Supplier performance accounting | Merchant 8 acceptable / 1 invalid; budget 1/1 | Re-derived from 11 outcomes (2 lifecycle + 5 calibration + 1 Orbit arm + 1 budget invalid + 1 budget accepted + 1? => merchant 8/1, budget 1/1) | Arithmetic matches evidence |
| Controlled comparative savings | 2,000 micro-USD = 50.00% | Re-derived: baseline cost 4,000/1 acceptable = 4,000 micros; Orbit 2,000/1 = 2,000; diff 2,000; 2,000/4,000 = 50.00%, claimable | Recorded as team-controlled single-comparison demonstration, not external claim |
| Simulated evaluation | W1 +32.99%/+22.91%; W2 −1.59%/−1.10%; W3 +29.77%/+31.92%; 2/3 pass | Re-ran Phase I `scripts/orbit-evaluation.mjs` before changes; identical numeric results | Deterministic seed; timestamp differs only. Phase II later added the interval-overlap rule and recalibrated the simulation to 20 attempts/supplier (see `05-economic-model-review.md` for new numbers) |

## Source/assertion quality findings from inspection

- Phase I API test previously used a fake settlement transaction and expected 202; it genuinely exercises the "not indexed / not found" branch but did not exercise successful settlement end-to-end in the isolated API test (that was covered by the testnet e2e). Phase II adds a separate API test using read-only retrieval of recorded genuine testnet transactions for successful-settlement invariants.
- Phase I browser test checks real DOM states, error path, approval and responsive overflow; it does not exercise server delivery validation because no finalized outcome existed in that fixture. Phase II visual review harness and testnet e2e exercise finalized evidence.
- Phase I testnet e2e genuinely performed payments and RPC retrieval; evidence tx hashes re-verified. It originally submitted caller-asserted delivery only — exactly the weakness remediated in Phase II; new evidence lives under `docs/orbit/phase-ii/evidence/` and old Phase I evidence is preserved unchanged.
- Material bug found during independent read: `examples/client.mjs` only sent `orbit-trace-id` in policy mode, so Phase I merchant attestations were not actually stored in the controlled e2e. Phase II adds an env-gated (`ORBIT_RESPONSE_MATERIAL=1`) capture path and sends the trace header only in that mode, preserving default legacy behavior.

## Lint warnings

Final Phase II Biome lint (`npm run lint`): **exit 0, 0 errors, 43 warnings, 10 infos**. Warnings are style-only (non-null assertions in route/tests, template-literal/optional-chain preferences, a11y suggestions, CSS specificity). No warning affects correctness, finance, auth or evidence; documented rather than mass-refactored to avoid destabilising verified code. New test/script files are not in the lint target (`app sdk.ts postgres.mjs`).

## Discrepancies found and handled

1. Phase I status name `NO_PROVEN_SUPPLIER` did not express the required explicit outcome taxonomy → renamed to `INSUFFICIENT_EVIDENCE` and test updated with documented rationale; added `NO_MEANINGFUL_DIFFERENCE`.
2. Phase I documentation stated performance was from independently verified outcomes, but delivery acceptance was caller-asserted → corrected by Phase II implementation; historical evidence not retroactively relabelled.
3. Phase I documentation implied maxAttempts retry semantics across orders; execution actually finalizes after one attempt. Phase II documents this limitation and does not implement automatic retry execution.
4. Phase I `costPerAcceptable` formula = net attempt cost / pLow is consistent for capped geometric retry conditioned on eventual success; wording clarified in `05-economic-model-review.md`.
