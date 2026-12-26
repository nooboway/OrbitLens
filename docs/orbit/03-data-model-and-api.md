# 03 — Data Model and API

## Migration `migrations/003.sql` (additive only)

`001.sql` and `002.sql` are untouched. `migrate.mjs` now applies `003.sql` after `002.sql`; the migration is idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, RLS loop). It seeds no rows. Existing `orbit.traces`, `orbit.allocations`, `orbit.history`, `orbit.external`, `orbit.responses` are unchanged (verified by `orbit-migration-test.mjs`: counts 15/10/15/1 preserved after double archive import).

| Table | Purpose / key columns |
|---|---|
| `orbit.procurement_actors` | Org-scoped actor credentials: `id`, `org_id`, `actor`, `role` (`requester`/`approver`/`admin`), SHA-256 `digest` of bearer token, `active` |
| `orbit.procurement_offers` | Operator-registered offer registry: supplier identity, capability/validator, method/route, `price_micro` > 0, `fees_micro` ≥ 0, network, protocol, asset/recipient, source, metadata JSONB |
| `orbit.procurement_requisitions` | Task spec, acceptance criteria, budget, max attempts, policy JSONB, status, frozen decision JSONB + `decision_hash` + `decision_id` |
| `orbit.procurement_orders` | Requisition link, offer/decision/policy/acceptance snapshots, `authorized_cap_micro`, max attempts, status, approval id, reserved/spent micros, unique `(org_id, idempotency_key)` |
| `orbit.procurement_approvals` | One-time approval: order id, approver, scope JSONB (`orderId`, `maxMicros`, `offerId`), `token_digest`, `expires_at`, `used_at`, `revoked_at` |
| `orbit.procurement_attempts` | Attempt per order (`attempt_no` unique), state, protocol/network, amount, tx hash, trace id, delivery result, failure class, evidence JSONB |
| `orbit.procurement_outcomes` | One outcome per attempt (`attempt_id` unique): acceptance (`acceptable`/`invalid`/`unknown`/`failed_settlement`), checks, evidence, `simulated` flag |
| `orbit.procurement_performance` | Org/supplier/capability counters `n_acceptable`, `n_invalid`, `n_unknown`, `n_settlement_failed`, `confirmed_refund_micro` |
| `orbit.procurement_savings` | One row per order: orbit cost/acceptable, baseline kind/offer/cost/acceptable, projected and realized savings, percentage, claimable flag, details JSONB |
| `orbit.procurement_budgets` | Per org/day limit/reserved/spent with `CHECK (reserved_micro + spent_micro <= limit_micro)` |
| `orbit.procurement_audit` | Append-only audit events (entity, event type, actor, payload, timestamp) |

All `procurement_%` tables have row-level security enabled. The application connects as the database owner role, matching the existing OrbitLens pattern; org scoping is enforced in every query by `org_id` from the authenticated actor. No `SECURITY DEFINER` functions or broad grants were added.

Operator scripts (never run automatically):

- `scripts/orbit-provision.mjs` — provisions/updates an actor from env vars (`ORBIT_PROCUREMENT_ORG`, `_ACTOR`, `_ROLE`, `_TOKEN`; token ≥ 24 chars; stores only SHA-256 digest). Prints no secret.
- `scripts/orbit-seed-offers.mjs <offers.json>` — upserts explicit operator-provided offers. Migrations never insert fictional suppliers.

## API: `/api/procurement/[...path]`

Handler: `app/api/procurement/[...path]/route.ts` (GET/POST). All responses `Cache-Control: no-store`. All endpoints require `Authorization: Bearer <token>`; the token is hashed and resolved to an active actor. Unknown/invalid tokens → 401. All data queries filter by the actor's `org_id`; cross-org reads return 404. `GET /whoami` returns actor id, org, name, role.

| Method + path | Behavior |
|---|---|
| `GET /whoami` | Actor identity |
| `GET /requisitions` | Last 100 org requisitions |
| `POST /requisitions` | Validate capability, taskSpec object, acceptanceCriteria.validatorId, positive budget, maxAttempts 1..10, policy (`minEvidence ≥ 1`, non-empty allowedNetworks/allowedProtocols, approvalThresholdUsd, maxAttempts, exploration flag/cap, optional dailyBudgetUsd, optional allowedSupplierIds). Creates `draft`; audits. 201 |
| `GET /requisitions/:id` | Org-scoped requisition |
| `POST /requisitions/:id/decide` | Body `{ discoverAgent402?: boolean, network?: "stellar" }`. Loads active local offers, optionally merges Agent402 discovery (external offers retain unknown protocol/network unless provided and are filtered by policy). Loads org performance, evaluates, and freezes the decision (`decided`). Returns `{ decision, discovery }` |
| `POST /requisitions/:id/orders` | Body `{ offerId, idempotencyKey? }`. Offer must be in the requisition decision and eligible. Computes authorized cap = min(budget, attemptCost × maxAttempts). Requires approval when attempt cost > threshold, recommendation is exploration, chosen offer is not recommended, or decision is not `RECOMMENDED`. Idempotency key returns the existing order (200). 201 otherwise |
| `GET /orders` / `GET /orders/:id` | List summaries / full order with attempts, outcomes and savings |
| `POST /orders/:id/approve` | Requires role `approver` or `admin`; status must be `pending_approval`. Issues a random 32-byte approval token (returned once), stores only its digest, expiry 10 minutes, scope `{ orderId, maxMicros: authorized_cap, offerId }`; order → `authorized`; audit |
| `POST /orders/:id/execute` | Status must be `authorized`. If an approval exists, requires valid unexpired unused token digest matching scope ≥ authorized cap; marks used. Verifies attempt cost ≤ cap and max attempts. Atomically reserves attempt cost against per-org/day budget (`UPDATE ... WHERE reserved+spent+amount <= limit`); failure → 409, no spend. Creates attempt (`executing`) and audit. Returns `attemptId` |
| `POST /orders/:id/attempts` | Body `{ attemptId, txHash, traceId?, delivery: { result, checks }, refund?, expectedSettlement?, simulated? }`. Independently retrieves settlement via `verify.ts` `retrieve(txHash)` with up to 3 tries; verifies tx identity and matching transfer of expected asset, recipient and atomic amount. Mismatch → attempt/order `failed`, reservation released, 422. Not yet indexed → 202 (retryable) leaving state intact. On verified settlement: requires `delivery.result === "validated"` AND `checks.passed === true` AND `checks.validatorId === acceptance criteria validatorId` for `acceptable`; explicit `unknown` stays unknown; anything else is `invalid` (settlement succeeded, delivery rejected). Records outcome, updates attempt/order, converts reservation to spent, upserts supplier performance counters, creates unclaimable savings row with projected estimate. Replaying the same tx is idempotent (200) |
| `POST /orders/:id/savings` | Body `{ baselineKind, baselineOrderIds[] }`. Derives baseline totals only from finalized org-scoped baseline orders (1..50) whose offer supplier/capability matches the decision's recorded baseline arm and whose unit cost ≤ baseline arm cost. Requires verified spend > 0. Recomputes realized savings vs Orbit's own finalized verified spend/acceptable outcomes; updates savings row. 200 |
| `GET /suppliers` / `GET /suppliers/:id/performance?capability=` | Org-scoped performance counters |
| `GET /savings` | Last 200 savings records |
| `GET /offers?capability=` | Active offer registry mapped to engine offer shape |
| `GET /overview` | Recent requisitions, orders, performance, savings + algorithm version |

Errors: 400 validation, 401 auth, 403 role/approval, 404 org/not found, 409 state/budget/transition/constraint conflicts, 422 settlement/terms mismatch, 503 database/service failure (fails closed; never authorizes without DB). Internal error details are only included when `NODE_ENV=development`.

## Schema constraints worth noting

- Orders snapshot `offer_snapshot` as the candidate's raw offer; the JSON keys are engine-shaped (`id`, `priceMicros`, `feesMicros`, `supplierId`, `capabilityId`, `protocol`, `network`, `metadata.expectedSettlement` or request-supplied `expectedSettlement`).
- Budget rows are created/raised to the policy's daily limit on first execution; the daily limit is `policy.dailyBudgetMicros ?? authorized_cap` (so a policy without a daily budget caps that day at the order's cap).
- No per-supplier/day or per-task cumulative cap exists beyond order cap and daily org budget — documented gap.
