# 04 — Financial and Authorization Invariants

Implementation: `app/api/procurement/[...path]/route.ts`, `app/orbit-lib/engine.ts`, migration `004.sql`. Tests: `orbit-api-test.mjs` (12 checks), `orbit-phase2-api-test.mjs` (14 checks), `orbit-engine-test.mjs` (16), `orbit-migration-test.mjs`. All calculations use integer micro-USD strings and BigInt; no floating point for money.

## Financial invariants

| Invariant | Mechanism | Test evidence |
|---|---|---|
| Authorized expenditure cannot exceed applicable budget | Requisition budget cap; per-purchase `maxPerPurchaseMicros`; org daily budget; supplier daily budget; attempt cost must be ≤ authorized cap; policy filters reject offers exceeding budget/per-purchase | Engine tests; API check 13 (`EXCEEDS_MAX_PER_PURCHASE`); API 11/12; browser form |
| Concurrent orders cannot bypass shared ceilings | Reservation in DB transaction with row lock on order and conditional `UPDATE ... WHERE reserved+spent+amount <= limit`; table CHECK; supplier reservation failure rolls back org reservation | API check 12: Promise.all two executions → exactly [201, 409]; check 11 org/supplier counters |
| Reserved funds cannot be counted twice | Order reserved increments on execute; finalize converts reservation to spent (decrement reserved, increment spent) in one transaction; org and supplier rows updated together; mismatch releases reservation; execute refuses non-authorized/used attempts | API check 11; Phase I API checks 9/10; testnet e2e |
| Actual charges cannot exceed authorized amounts | Attempt cost frozen from offer snapshot price+fees; execute checks ≤ cap; outcome amount is attempt.amount_micro; settlement terms must match snapshot atomic/asset/recipient; changed terms rejected 409; non-testnet rejected | API checks 3, 13; testnet evidence transfers match expected terms |
| Refunds cannot exceed attributable expenditure | Refund amount ≤ attemptCost; confirmed refund requires distinct verified on-chain transfer to original payer; only authoritative settled outcomes credit refund; API rejects overage/unverifiable | API check 8 (over refund 422; fake confirmed refund rejected) |
| Refunds cannot be counted multiple times | One outcome per attempt (unique attempt_id); replay returns existing outcome idempotently without any second increment; refund processed only on first finalization | API check 5 replay; attempt finalized-path idempotency |
| Failed execution releases reservations only when appropriate | Settlement mismatch → release org+supplier reservations for stored `budget_day`, order failed; 202 unindexed settlement leaves reservation held; invalid/unknown delivery after settlement consumes spend (no release), because funds left the payer; changed terms 409 holds reservation for manual reconciliation | API checks 3, 8, 9; Phase I API check 8; testnet invalid delivery spent=2000 |
| Ambiguous settlement does not permit uncontrolled re-execution | Order state is terminal after mismatch/invalid/unknown; 202 leaves attempt executing; execute only allowed in `authorized`; no automatic retry executor implemented | Phase I API test #8; code state checks |
| Currency and network mismatches rejected | Settlement requires offer network `stellar:testnet`, `evidence.network` equal, exact asset/recipient/atomic; execute refuses other networks; expected settlement comparisons reject changed terms | API check 3, 13; testnet evidence |
| Consistent units and rounding | Prices/fees/budgets micro-USD strings BigInt; engine ceil division; testnet accounting mapping explicitly labelled 1 testnet XLM = $1 illustrative only; validator numeric tolerance explicit | Engine money tests; docs 05/economic |

## Authorization invariants

| Invariant | Mechanism | Test evidence |
|---|---|---|
| Approval scoped to org, actor, order, supplier, offer, amount | Approval JSON scope includes `orgId, actorId (order.created_by), orderId, offerId, supplierId, maxMicros`; execute requires exact match and unused/unexpired digest; approver ≠ creator | API check 2 (approver actor, other requester rejected; cross-org 404); browser approval flow |
| Expired approval cannot authorize payment | `expires_at <= now` → 403 | Phase I API check 10 |
| Approval cannot be replayed | `used_at` set in same transaction; second execute returns 409/403; execute status check | Phase I API checks 7, 11 |
| Unauthorized actors cannot modify policies | No update/delete endpoints for requisitions/policies/decisions; policy frozen at creation; requisition only created by authenticated actor; no arbitrary code | Source review; API validation tests |
| Unauthorized actors cannot execute another organization's orders | Org scope query on every order fetch; outsider 404 | Phase I API check 4; Phase II check 14 |
| Supplier substitution requires renewed authorization | Order snapshot frozen; execute uses snapshot; approval includes supplierId/offerId; body cannot change offer/supplier | API check 2; source review |
| Material payment challenge changes require renewed authorization | Client validates 402 terms via `checkTerms`; API expected terms immutable; changed expectedSettlement 409; settlement mismatch fails and releases reservation | API check 3; source review of examples/client.mjs (existing checkTerms) |
| Browser-accessible credentials cannot grant unintended spending authority | Bearer token in memory only; no wallet keys in UI; approver role required for approval; requester cannot self-approve; proof-of-possession absent (bearer semantics) documented | Browser tests; API role tests |

`POST /execute` returns the binding object (including attemptId, supplierId, route, criteriaValidatorId) so a conforming agent can compute `requestDigest`; the server never trusts it without recomputation.

## Evidence invariants

| Invariant | Mechanism | Test evidence |
|---|---|---|
| Transaction cannot be attributed to unrelated orders | Global unique `settlement_tx_hash` partial index, global unique attempts `tx_hash`; explicit 409 `SETTLEMENT_TX_ALREADY_ATTRIBUTED`; only finalized once | API check 6 |
| Settlement amount, asset, recipient, network match authorized purchase | retrieve(txHash) RPC check against frozen expected terms + network; evidence stored; mismatch fails | Testnet 11 txs; API check 3; mismatch branch code |
| Evidence cannot be reassigned to another supplier | Order/attempt/supplier binding embedded in outcome; requestDigest includes org/supplier/order/attempt/offer/route; approval binds supplier; global tx uniqueness | API check 10 substitution; check 2 supplier scope; check 6 |
| Performance observations idempotent | Outcome unique per attempt; replay returns existing; FOR UPDATE locks order/attempt; unique tx; performance updated once per finalized outcome | API check 5 |
| Baselines cannot be manipulated after evaluation | Decision snapshot frozen on requisition and order; baselines from engine at decision time; baseline savings endpoint derives totals only from finalized org orders matching recorded baseline supplier/capability, unit cost ≤ baseline arm cost, authoritative non-simulated server-validated | Phase I API baseline tests; engine tests; source review |
| Savings exclude unsupported/incomparable observations | Savings endpoint requires target and every baseline order to have SERVER_VALIDATED authoritative non-simulated outcomes; computeRealizedSavings requires acceptable >0 on both sides; caller-asserted/simulated claimable false; projected never claimable | API check 7; testnet comparative; Phase I API tests |
| Caller assertions cannot override verified evidence | When material provided, delivery.checks ignored for acceptance (stored supplemental); caller-asserted path authoritative=false; legacy counters excluded from engine | API checks 7, 8; validator tests |

## Financial reasoning notes

- Attempt cost accounting is micro-USD; on-chain settlement atomic units are verified independently against frozen `expectedSettlement.atomic`. Phase II testnet harness continues illustrative 1 testnet XLM = $1 mapping; real external pilot would use USDC atomic 7-decimals mapping (0.004 USDC = 40000 atomic) and must map prices honestly before authorizing orders.
- Order `spent_micro` accumulates finalized attempts; order terminal after first finalized attempt in current API, so maxAttempts currently limits authorization attempts (e.g. retries after 202/manual) rather than auto-retrying across orders. Documented limitation; no automatic retry execution implemented as instructed.
- No double-refund path exists; future multi-refund support would require additional idempotency key and cumulative cap check (documented residual).
