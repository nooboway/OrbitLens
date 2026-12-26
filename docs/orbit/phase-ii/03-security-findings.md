# 03 — Security Findings and Remediation

Scope: Phase II focused internal review of `app/orbit-lib/*`, `app/api/procurement/**`, `migrations/003.sql`, `004.sql`, operator scripts, UI credential handling, and external integration surface. This is **not** an independent professional security audit. Severity uses standard impact/likelihood judgement within the Orbit scope.

## Findings

| ID | Severity | Component | Status |
|---|---|---|---|
| F-01 | High | Delivery acceptance / performance / savings | Fixed + regression tests |
| F-02 | High | Attempt evidence settlement terms | Fixed + regression test |
| F-03 | High | Settlement transaction attribution | Fixed + regression test |
| F-04 | Medium | Approval scope | Fixed + regression test |
| F-05 | Medium | Daily budget accounting / supplier limits | Fixed + regression tests |
| F-06 | Medium | Refund handling | Fixed + regression test |
| F-07 | Medium | Validation input bounds / response substitution | Fixed + tests |
| F-08 | Medium | Network mismatch execution | Fixed + test |
| F-09 | Medium | Merchant corroboration absent | Implemented (supplemental only) + testnet evidence |
| F-10 | Low | Overlapping uncertainty presented as conclusive ranking | Fixed + engine tests |
| F-11 | Low | Phase I regression in trace header for merchant attestation | Fixed (env-gated capture) |
| F-12 | Low | Procurement API rate limiting absent | Accepted residual / deferred |
| F-13 | Low | Offer origin URL not validated | Accepted residual (no server fetch of offer origin); preflight quote fetch has SSRF guards |
| F-14 | Low | Legacy dependency advisories | Pre-existing, documented for owner |
| F-15 | Info | Response authenticity still depends on caller bytes | Residual risk documented |

### F-01 — Caller-asserted delivery drove authoritative supplier performance and savings (High)
- **Root cause:** Phase I `POST /orders/:id/attempts` computed acceptance from caller-provided `delivery.result` and `checks.passed`, incremented supplier performance unconditionally and allowed claimed savings from such outcomes.
- **Reproduction (Phase I):** submit genuine settlement tx with `delivery:{result:"validated", checks:{passed:true, validatorId:"weather-json-v1"}}` for an empty `{}` response; supplier acceptable count increases.
- **Impact:** A requesting agent or compromised client could fabricate delivery success and manipulate supplier rankings and savings.
- **Remediation:** allowlisted deterministic server validator; frozen criteria snapshot; provenance and `authoritative` flag; authoritative counters only from non-simulated `SERVER_VALIDATED` outcomes; savings endpoint requires server-validated authoritative target and baseline; legacy counters excluded from engine; historical rows not relabelled.
- **Regression:** `orbit-validator-test.mjs` 11/11; `orbit-phase2-api-test.mjs` checks 4, 5, 7, 8, 9, 10; testnet evidence all 11 `SERVER_VALIDATED`.
- **Residual:** caller-submitted bytes authenticity (F-15); optional merchant attestation mitigates.

### F-02 — Caller could override frozen settlement terms at evidence submission (High)
- **Root cause:** `const expected = body.expectedSettlement ?? meta.expectedSettlement` allowed a caller to submit alternate recipient/asset/atomic.
- **Reproduction (Phase I):** execute order, POST attempt with a different `expectedSettlement` corresponding to another transfer; Phase I would accept the substituted terms if RPC matched them, bypassing the authorized offer terms.
- **Impact:** Payment could be redirected/attributed with terms not authorized at order creation.
- **Remediation:** expected terms always from frozen `offer_snapshot.metadata.expectedSettlement`; if body supplies expectedSettlement and differs → 409 `SETTLEMENT_TERMS_CHANGED`, attempt stays executing for manual reconciliation. Also evidence.network must equal offer.network.
- **Regression:** Phase II API check 3.
- **Residual:** none identified for this path; real mainnet unsupported.

### F-03 — Same Stellar transaction could be attributed to multiple orders/suppliers (High)
- **Root cause:** outcomes stored tx only inside JSONB evidence; uniqueness only `(attempt_id)` and attempts `(order_id, tx_hash)`. Reusing a genuine tx hash with matching expected terms could finalize unrelated orders.
- **Impact:** Replay of one settlement to manufacture multiple accepted outcomes/performance/savings.
- **Remediation:** `settlement_tx_hash` column with global unique partial index; global unique attempts `tx_hash` partial index; explicit pre-check returns 409 `SETTLEMENT_TX_ALREADY_ATTRIBUTED`; audit event.
- **Regression:** migration 004 test; API check 6.
- **Residual:** none in scope; a failed-mismatch attempt also retains its tx and blocks reuse.

### F-04 — Approval scope lacked executing actor/supplier binding (Medium)
- **Root cause:** approval scope stored order/offer/maxMicros only; any requester in the org could use the token, and scope did not record supplierId/actorId. Approver could approve own order if same actor possessed approver role.
- **Impact:** Token handed to a different requester than intended could execute; weak accountability.
- **Remediation:** approval scope includes `orgId, actorId (order created_by), orderId, offerId, supplierId, maxMicros`; execute requires exact match on actor and offer snapshot; approver cannot approve own order; scope returned in approval response and audit.
- **Regression:** API check 2 plus existing Phase I approval tests (requester role denied, expired/used/wrong token).
- **Residual:** intentional same-actor requester/approver via two tokens is role-separated; admin can approve others' orders.

### F-05 — Reservation release used current UTC day; no atomic supplier budget (Medium)
- **Root cause:** Phase I stored no reservation day; finalization updated today's budget row, so an attempt reserved before midnight and settled after midnight leaked old reservation and consumed new day's budget; only org/day budget existed, no supplier/day cap.
- **Impact:** Potential budget bypass across day boundary; supplier spending unbounded beyond per-order cap.
- **Remediation:** migration adds `budget_day`, `supplier_budget_reserved` on attempts, `procurement_supplier_budgets` with CHECK; execute reserves both org and supplier atomically inside one transaction; release/convert uses stored `budget_day`; supplier reservation failure rolls back org reservation. Policy `dailySupplierBudgetUsd` and `maxPerPurchaseUsd` supported.
- **Regression:** API checks 11, 12, 13; migration test constraints/RLS.
- **Residual:** daily boundary still UTC date; limit row uses `GREATEST` across policies on same day (documented).

### F-06 — Refund claims unbounded / unverified (Medium)
- **Root cause:** Phase I accepted `refund.confirmed === true && amountMicros` from caller without checking amount ≤ attempt cost, uniqueness or on-chain existence; could reduce effective cost arbitrarily.
- **Remediation:** refund must be object; amount micros integer 0..attempt cost (else 422); confirmed refund requires distinct 64-hex Stellar tx; `retrieve` verifies transfer of expected asset to the original settlement payer with atomic amount ratio to attempt cost; failure rejects whole submission 422 without finalizing; confirmed refund counted only for authoritative outcomes; replay idempotent; outcome unique per attempt prevents double counting.
- **Regression:** API check 8 rejects amount over cost and fake confirmed refund (reverted tx hash fails verification). A positive genuine refund transfer was not executed on testnet in Phase II (not required by authorization; refund code path positive branch covered by construction, not end-to-end tx test — documented residual test gap).
- **Residual:** refund transfer verification relies on RPC retrieval; asset mapping uses integer ratio floor; complex partial refunds not modeled.

### F-07 — Unbounded/malicious response material (Medium)
- **Remediation:** bounded bytes, strict base64, JSON.parse try/catch, schema subset size/depth bounds, no regex/code/network, excerpt sanitised and truncated, NUL rejection, missing/invalid fields fail closed. Digest mismatch rejected.
- **Regression:** validator tests 2, 7, 10; API checks 9, 10.

### F-08 — Non-testnet network handling (Medium)
- **Remediation:** `execute` rejects any offer whose snapshot network ≠ `stellar:testnet` with 422 before reservation; outcome requires `evidence.network === offer.network`. Existing `verify.ts` endpoint is testnet RPC (hardcoded); mainnet is intentionally unsupported.
- **Regression:** API check 13.

### F-09 — Merchant corroboration not linked (Medium, P1)
- **Implemented:** optional scoped corroboration against collector `orbit.responses` by trace, with digest, bytes, transaction, resource and protocol checks; stored separately. Testnet run: 11/11 outcomes matched merchant observation.
- **Residual:** requires both merchant and buyer collector sources and trace in offer metadata + submission; not independent validation; absent attestation never blocks purchase.

### F-10 — Overlapping uncertainty intervals (Low)
- **Remediation:** engine computes optimistic lower cost from Wilson upper bound; if best proven offer from a different supplier has optimistic lower bound ≤ top conservative upper bound, status becomes `NO_MEANINGFUL_DIFFERENCE`, no automatic recommendation, order requires approval; UI explains. Same-supplier endpoints are not compared as different suppliers.
- **Regression:** engine tests 14–16; UI code handles outcome.

### F-11 — Merchant trace header not sent in default client flow (Low)
- **Remediation:** `examples/client.mjs` sends `orbit-trace-id` when policy mode OR `ORBIT_RESPONSE_MATERIAL=1`; capture material output gated; legacy default unchanged. Regression: legacy tests + e2e merchant attestations.

### F-12 — No procurement API rate limiting (Low, residual)
- Bearer tokens are high-entropy operator-provisioned secrets (SHA-256 stored); no online guessing feasible; no rate limit middleware added. If deployed publicly, add gateway/WAF rate limiting and token rotation. Accepted residual for Phase II local/testnet acceptance.

### F-13 — External URL / SSRF surface (Low, residual)
- Orbit server does not fetch offer URLs; only Agent402 discovery base URL is used (operator env `AGENT402_BASE_URL`, default constant). Preflight quote checker `scripts/orbit-pilot-preflight.mjs` enforces HTTPS, credentials rejection, DNS private/reserved address refusal, `redirect: "manual"`, 12 s timeout and does not read response bodies.
- Agent402 adapter ignores `sellerProvided` URLs as instructions; no redirects/fetches to them. If future server-side supplier fetching is added, must reuse the public-URL guard for every redirect hop and pin resolved IP to mitigate DNS rebinding. Residual risk documented.

### F-14 — Dependency advisories (Low/pre-existing)
`npm audit --omit=dev` reports 4 advisories: 1 moderate, 3 high, 0 critical — `toml` (uncontrolled recursion/prototype pollution/DoS) via `@stellar/stellar-sdk`, and `@stellar/mpp`/`mppx` transitively. Phase 0 already recorded 3 high/1 moderate residual advisories; Phase II added no dependencies. Fixes may require upgrading legacy Stellar/payment packages across the production OrbitLens codebase; not done without owner approval. Risk limited in Orbit server: server-side validator does not parse TOML; collector/legacy paths may. Owner decision required before deployment.

### F-15 — Response authenticity depends on submitting client (Info/residual)
Server-side validation improves integrity relative to caller-asserted verdicts but cannot prove a paid response was actually emitted by the supplier; merchant attestation corroborates when available. Stronger options (merchant signed receipts, trusted execution, server-held session keys) are out of scope. Users should treat authoritative performance as "server-validated evidence bound to settlement", not cryptographic proof of supplier origin.

## Other invariants reviewed

- Authorization/tenant isolation: all procurement queries scoped by actor org_id from DB; cross-org order/requisition/supplier/savings access returns 404; tests verify. RLS is enabled on all procurement tables but application connects as owner role, so RLS alone is **not** tenant isolation; isolation is enforced in every query plus tests. Direct DB access must remain restricted to server credentials.
- Browser credentials: token held in React memory for tab only, sent as Authorization header; not localStorage/cookie; invalid token error; no wallet keys in browser. XSS would be able to read in-memory token; React escaping used, no dangerouslySetInnerHTML, CSP not configured (existing app). Residual low risk.
- Prompt injection: Agent402 seller fields bounded and displayed as text; no instructions executed; tests cover injection-like description.
- Unsafe logging: no bearer tokens/keys logged; API errors generic in production; evidence no tokens; `scripts/orbit-provision.mjs` prints only id/org/actor/role.
- Delete/update endpoints for requisitions/orders/policies do not exist, so policies/baselines/decisions cannot be mutated through the API.
