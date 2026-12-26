# 02 — Procurement Decision Engine

Implementation: `app/orbit-lib/engine.ts` (`ALGORITHM_VERSION = "orbit-decision-1.0.0"`). Pure TypeScript with no network, database, wallet, or payment dependencies. Tests: `orbit-engine-test.mjs` (13/13 pass).

## 1. Money and determinism

- All monetary values are integer **micro-USD strings** (`1 USD = 1,000,000` micros), parsed by `usdToMicros` with at most 6 decimal places. No floating-point arithmetic is used for prices, fees, caps, or savings; comparisons use `BigInt`.
- `evaluateOffers` returns a deterministic decision id `dec_<first 24 hex of inputsHash>` and full `inputsHash` (SHA-256 over a stable stringification of requisition, offers, performance and timestamp).
- Decision records include `algorithmVersion`, a frozen `policySnapshot`, `acceptanceCriteriaSnapshot`, candidate-level `rawOffer` snapshots, explanations and limitations. The API stores the decision JSON on the requisition and copies the chosen offer, decision, policy and acceptance criteria into the order at creation.

## 2. Offer eligibility (hard filters, applied before ranking)

An offer is ineligible if any of the following holds, with the reason recorded on the candidate and shown in UI/API:

- `OFFER_INACTIVE` or `OFFER_EXPIRED` (expiry ≤ decision time)
- `CAPABILITY_MISMATCH` or `ACCEPTANCE_CRITERIA_MISMATCH`
- `NETWORK_NOT_ALLOWED:<network>` or `PROTOCOL_NOT_ALLOWED:<protocol>`
- `SUPPLIER_NOT_ALLOWED` when policy has an allowlist
- `NON_POSITIVE_PRICE`
- `ATTEMPT_COST_EXCEEDS_REQUISITION_BUDGET`

Normalized attempt cost = advertised price + fees (micro-USD). Agent402 `executeVia` tier data is preserved separately as provider metadata and is not silently merged into the direct price.

## 3. Supplier performance and uncertainty

Performance is keyed by `(org, supplierId, capabilityId)` and only updated by recorded outcomes. States:

- `INSUFFICIENT_EVIDENCE` when `nTotal < policy.minEvidence` (default 5). No numeric probability, expected cost, or reliability percentage is produced; UI displays "no performance percentage is assigned".
- `NO_ACCEPTABLE_EVIDENCE` when there is enough evidence but zero acceptable outcomes; acceptable lower bound is 0 and the supplier is not recommendable by the outcome model.
- `PROVEN` when `nTotal >= minEvidence` and there is at least one acceptable outcome.

For `PROVEN` suppliers:

- Conservative acceptable probability `p_low` = 95% Wilson score lower bound with `successes = nAcceptable`, `total = nAcceptable + nInvalid + nUnknown + nSettlementFailed` (unknown and failed settlement count as non-acceptable). Optimistic upper bound `p_high` = Wilson upper bound on the same total; the unknown share is reported separately (`unknownShareBps`).
- Confirmed refunds are netted per attempt only when `refund.confirmed === true` with an amount; unconfirmed refund text is ignored. `effectiveAttemptCost = max(0, attemptCost - confirmedRefundPerAttempt)`.
- With `K = maxAttempts`, `P_attempt = p_low / 10000`, the engine computes capped-retry completion probability `1 - (1-P)^K`, expected attempts `(1-(1-P)^K)/P`, expected total spend, and conservative upper-bound expected cost per acceptable outcome using integer ceiling division.
- The limitations list always states that retries are modelled as independent attempts and that correlated failures require a fresh assessment.

## 4. Ranking, recommendation and baselines

1. Eligible offers in `PROVEN` state are sorted by conservative expected cost per acceptable outcome (tie: normalized attempt cost, then offer id). Rank 1 is recommended as `proven`.
2. If no eligible offer is `PROVEN` and `policy.allowExploration` is true, eligible offers with attempt cost ≤ `explorationCapMicros` are sorted by normalized attempt cost; the cheapest is recommended as `exploration` and the order requires approval.
3. Otherwise status is `NO_PROVEN_SUPPLIER` (eligible offers exist) or `NO_ELIGIBLE_OFFER`.
4. **Baseline A (`cheapest_eligible`)**: lowest normalized attempt cost among hard-eligible offers, regardless of evidence.
5. **Baseline B (`agent402_native`)**: first hard-eligible offer with `source === "agent402"` in the provider's native result order (`nativeRank`), or null with reason "No eligible Agent402 offer returned."
6. Both baselines are recorded at decision time and frozen in the order's decision snapshot.

Honest limitation: exploration only triggers when **no** proven supplier exists. Once any supplier is proven, unproven candidates receive no automatic traffic. The testnet comparative run bootstrapped the reliable supplier with a narrowly scoped x402-only requisition before running the mixed comparison; the preregistered pilot handles this with an explicit calibration phase.

## 5. Savings

- `projectedSavingsVsBaseline(decision, kind)` compares the recommended offer's expected cost per acceptable outcome with the baseline's advertised attempt cost. It is explicitly labelled an estimate and never claimable.
- `computeRealizedSavings` requires: acceptable Orbit outcome count > 0, observed baseline cost and baseline acceptable count > 0. It computes `diff = baseline cost/acceptable - orbit cost/acceptable`; positive diff is savings, negative is supported and reported as negative. `claimable` is true only when both sides are observed and non-zero.
- The API creates a savings row for every finalized order with `claimable = false` until an aggregate of finalized verified baseline orders is recorded via `POST /api/procurement/orders/:id/savings`.

## 6. Lifecycle transitions

`TRANSITIONS` defines allowed requisition (`draft → deciding → decided`, cancellable) and order transitions (`draft → pending_approval → authorized → executing → settlement_pending/settled/failed`, terminal `accepted/rejected/failed/cancelled/delivery_unknown`). `assertTransition` raises `OrbitTransitionError`, which the API maps to HTTP 409. API handlers also check status explicitly before acting.

## 7. Tests covered

Money parsing/rejection; cold start at 0/1/n-1 observations; unknown-heavy Wilson bounds; no-acceptable-evidence state; proven vs cheap unproven ranking; eligibility rejections; refunds; retry cap and expected spend; correlated-failure caveat; savings positive/negative/unclaimable; decision determinism; lifecycle transitions.
