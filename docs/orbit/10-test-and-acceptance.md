# 10 — Test and Acceptance Record

Run on 2026-12-26 on branch `feature/orbit-procurement` from baseline `7c1ce0e`. Commands assume `npm run build` has been run for server-based tests.

## Regression (existing OrbitLens)

| Check | Command | Result |
|---|---|---|
| Core unit/archive/API/phase2/migration/sprint suite | `npm test` | **19/19 pass** |
| Type check | `npm run typecheck` | **pass** |
| Production build | `npm run build` | **pass** (routes: `/`, `[[...slug]]`, `/about`, `/api/procurement/[...path]`, `/api/v1/[...path]`, `/orbit`) |
| Lint | `npm run lint` | **exit 0, 0 errors**, 40 style warnings + 8 infos (non-null assertions, template literals, array-index keys resolved; warnings remain non-blocking) |
| App shell test | `node app-test.mjs` | pass 1280/390 |
| Legacy browser investigation test | `node browser-test.mjs` | pass 1280/390 |
| Legacy design test | `node design-test.mjs` (server on 3483) | pass (replay, evidence link, clipboard, network reset, fixture refresh, sign-out) |
| Collector test | `node collector-test.mjs` | pass |
| Submission evidence verification | `node submission/verify.mjs` | pass, exit 0; existing counts preserved (23 interactions, 18 matched, 9 validated, 7 invalid, 2 unknown, 380,000 stroops) |

## New Orbit tests

| Suite | Command | Result | Coverage |
|---|---|---|---|
| Engine | `node --test orbit-engine-test.mjs` (part of `npm run test:orbit`) | **13/13 pass** | Money invariants, Wilson bounds, cold start 0/1/n-1, unknown-heavy, no-acceptable, proven vs cheap unproven, refunds, retry cap, savings positive/negative/unclaimable, determinism, lifecycle |
| Agent402 adapter | `node --test orbit-agent402-test.mjs` | **6/6 pass** | Supplier identity normalization, mapping/provenance/rank, prompt-injection-as-data, cache hit, 429 stale fallback warning, malformed JSON/schema/outage degradation |
| Migration 003 | `node --test orbit-migration-test.mjs` | **1/1 pass** | Additive/idempotent 003, legacy counts preserved, all 11 procurement tables RLS-enabled, no seeded rows, CHECK constraints reject bad price/budget/maxAttempts, archive re-import after 003 |
| Procurement API / policy | `node orbit-api-test.mjs` (`npm run test:orbit`) | **12/12 checks pass**: auth required/scoped, validation, decision recommends proven over cheaper unproven with baselines/explanations, cross-org 404, approval required above threshold + order idempotency, approver role/transition, scoped approval token/budget reservation/executing, fake settlement not accepted (202, order remains executing), daily budget blocks second reservation (409), expired approval refused (403), invalid transition 409, overview/suppliers/savings org-scoped | PGlite PostgreSQL-compatible socket + built Next server |
| Browser UX | `node orbit-browser-test.mjs` (`npm run test:orbit:browser`) | **7/7 checks pass** (landing desktop+mobile, requisition/decision states, pending approval without requester approve, approver authorization, suppliers/policies/savings, mobile responsive) | Playwright Chrome, isolated PGlite, saves screenshots |
| Genuine Stellar testnet lifecycle + controlled comparative | `node scripts/orbit-e2e-testnet.mjs` (`npm run test:orbit:testnet`) | **ORBIT TESTNET LIFECYCLE PASSED**; 11 genuine testnet txs all retrieved/verified, performance counters updated (merchant 8 acceptable / 1 invalid; budget 1/1), exactly one claimable realized savings record (2,000 micros, 50.00%), 10 unclaimable | Stellar testnet, friendbot disposable accounts, existing merchant/client, isolated PGlite + built Next |
| Simulated evaluation | `node scripts/orbit-evaluation.mjs` (`npm run eval:orbit`) | pass; deterministic JSON at `docs/orbit/evidence/controlled-evaluation.json` | 3 synthetic workloads, 400 trials/arm, Baselines A/B vs Orbit; explicitly labelled simulated |

## Acceptance gates (Phase 0 `10-acceptance-criteria.md`)

| Gate | Status | Notes |
|---|---|---|
| A1 Requisition → rankable decision with eligibility/explanations, no payment | PASS | API + browser tests |
| A2 Price normalization (fixed/metered, atomic/asset/currency, fees, execute markup, unbounded rejection) | PARTIAL | Engine handles integer micro-USD price + fees + confirmed refunds; adapter rejects non-positive/malformed USD; `executeVia` markup kept separately as metadata. No FX/atomic-to-USD conversion, metered ceilings, or outlier/currency conversion implemented. |
| A3 Expected cost per acceptable outcome (invalid/unknown/failed/refunds/retry cap/correlation caveat) | PASS for engine math/tested cases | Correlation only communicated as caveat; no separate outage model. |
| A4 Cold-start discipline | PASS | `INSUFFICIENT_EVIDENCE` at 0..n-1, no invented percentage; exploration requires policy/cap and approval (API/browser/testnet tests). |
| A5 Uncertainty displayed (n, interval, unknown share) | PASS | Decision JSON + UI show n counts, p low/high, unknown share, expected cost. |
| A6 Explanation + frozen snapshot | PASS | Explanations, baselines, hashes, snapshots stored; decision failure reasons per offer. |
| A7 Ranking distinguishes price vs outcome cost | PASS | Unit/API tests with cheaper unproven and with cheaper proven. |
| A8 Idempotent outcome update + invariant | PASS (partial invariant wording) | Outcomes unique per attempt, performance columns updated in one transaction, replay returns existing; `nTotal` is sum of the four counters by construction; no concurrent duplicate test beyond unique constraint + transaction lock (`FOR UPDATE`). |
| B1 Execute impossible before authorized; policy checks | PASS | API tests; requesters cannot execute pending orders; only `authorized` passes. |
| B2 Budget/approval/network/protocol/supplier/retry/exploration caps | PARTIAL | Per-order cap, daily org budget, networks/protocols/supplier allowlist, approval threshold, exploration cap, attempt count limit enforced. Per-supplier/day cap and separate task cap not implemented. |
| B3 One-time scoped authenticated expiring approval | PASS | API tests: role, wrong/missing token, reuse/duplicate execute, expiry; audit rows. |
| B4 Changed 402 terms stop execution before payment | PARTIAL | The agent's existing client validates terms; the procurement API verifies settled asset/recipient/atomic and rejects mismatch, but does not intercept/sign the 402 challenge itself (it holds no keys). No pre-signature API hook. |
| B5 Retry idempotency / ambiguous timeout | PARTIAL | Duplicate order idempotency key; duplicate outcome replay idempotent; unverifiable tx returns 202 leaving state for reconciliation; no automatic retry loop or timeout-driven state recovery endpoint. |
| B6 Auth/tenant scoping/secrets | PASS | 401/403/404 tests; digest-only storage; evidence has no tokens/keys. |
| B7 DB unavailable fails closed | PASS for procurement | Pool null → 503 before auth/action; transactions roll back. `/api/v1/health` contract preserved (procurement readiness not added to health). |
| C1 Attempt links genuine settlement, independent retrieval matching asset/recipient/atomic | PASS | 11 testnet txs; fake tx 202; mismatch branch implemented (not exercised against a real mismatched tx). |
| C2 Delivery acceptance separate, explicit unknown | PASS | accepted/invalid from testnet; unknown path implemented; browser/API labels separate settlement and delivery. |
| C3 Merchant corroboration stored separately | PARTIAL / DEFERRED | Legacy OrbitLens pairing untouched; procurement attempts do not store/link merchant corroboration separately. |
| C4 Existing counts/evidence unchanged, submission verify passes | PASS | `npm test`, `submission/verify.mjs` pass; counts unchanged. |
| C5 Simulated/fixture labeled, excluded from real claims | PASS | `simulated` flag on outcomes; evidence labels; simulation separate JSON; testnet controlled merchants labelled. |
| D1 Baselines A/B recorded; realized vs projected separated | PASS | Decision snapshot; savings API/UI separates; Baseline B null with reason when no eligible Agent402 offer. |
| D2 Realized savings only from executed/verified orders; formula tested | PASS | `computeRealizedSavings` tests + API baseline aggregation from finalized orders + testnet comparative. |
| D3 External pilot per preregistered design | **BLOCKED** | No mainnet authorization; controlled testnet run + simulation documented instead. |
| D4 Decision gate ≥15% better than both on ≥2/3 workloads | CONDITIONAL / NOT APPLICABLE to external market | Simulation meets 2/3 (W1, W3) with no advantage on W2; controlled testnet is n=1 demonstration only. No external-market advantage claim is made. |
| E1 Five consolidated IA areas | PASS | Overview; Requests and sourcing; Suppliers and performance; Purchase orders and evidence; Policies and savings. |
| E2 States covered | PASS | Browser test covers landing/replay, invalid token, empty, cold-start, ineligible, pending approval, authorized, suppliers, savings; unknown delivery/settlement failure/provider unavailable rendered through same components/API warnings but not all browser-exercised. |
| E3 Responsive/no overflow/accessibility | PASS | 1440 & 390 landing/workspace overflow assertions, no page errors, labels/focus styles. |
| E4 Existing tests unaffected | PASS | All listed legacy checks pass. `design-test.mjs` run once; final UI touched only Orbit routes/session root branch and API, legacy app-test/browser-test/collector re-run after final build and pass. |
| E5 No deploy/merge/push; rollback documented | PASS | Branch only; rollback in `11-release-readiness.md`; feature flag not wired (deferred). |
| F1 Honest README/run instructions | PARTIAL | This doc set + evidence complete; README Orbit section added; submission modification still needs owner decision. |
| F2 License/attribution | PASS | See `12-license-and-attribution.md` + `THIRD_PARTY_NOTICES.md`. |
| F3 Deadline/preserve production & submission | PARTIAL | Production/submission untouched; existing-BUIDL modification eligibility remains owner action. |
| F4 No paid tx without authorization | PASS | $0 mainnet; $0 paid Agent402; testnet via friendbot; existing testnet wallet controls respected. |
| F5 Health/ops coverage | PARTIAL | Existing `/api/v1/health` preserved; procurement readiness error is explicit 503 but not added to health payload/monitoring; runbook notes in `11`. |
