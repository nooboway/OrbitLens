# 18 — Product Experience and Integration Assessment

No frontend redesign was performed (feature freeze). Existing Phase II screenshots/visual review package were inspected; UI code was not changed in Phase III. Changes in Phase III affecting product experience: rate limiter returns 429 (API behavior; not surfaced in UI yet), disabled mainnet runner/read-only verification are operator scripts (not UI), documentation corrections.

## One-minute comprehension check (against current `/`, `/orbit`, docs)

| Question | Current answer | Assessment |
|---|---|---|
| What does Orbit do? | Homepage headline "Procurement intelligence for autonomous agents", explains deciding what to buy, supplier choice, spend limits, acceptable outcome cost. | Clear |
| Who needs it? | "Who uses Orbit, and what it buys": autonomous buying agents, operations/procurement teams, what counts as success. | Clear for technical/ops audience; buyer willingness-to-pay not validated |
| Why existing methods insufficient? | "A settled payment is not a successful purchase"; cheapest call can cost more; cold-start/unknown evidence. | Clear; does not mention existing routing/gateways (Agent402/OpenRouter/Kong), which a savvy buyer may compare |
| How does Orbit improve decisions? | Five-step flow: requirement→discover/filter→outcome economics with Wilson bounds→authorize/execute→verify/learn with server validator, provenance, savings integrity. | Technically accurate; synthetic evidence now shows improvement is not established in practice—UI should not overclaim. Landing says "What Orbit does not claim" incl no commercial savings without external evidence. Good. |
| What evidence supports improvement? | Historical Payment DNA replay, controlled testnet evidence referenced in docs, not commercial claims; workspace shows authoritative counts/savings claimable only when executed. | Honest; however a new user may not see a prominent banner that external commercial validation is absent. Landing "What Orbit does not claim" covers it; docs/phase-III cover it. |
| How to integrate? | README command list, docs/orbit API reference; no SDK; external agent must execute payment and submit material. | Integration effort is nontrivial; docs exist but no minimal copy-paste external client example beyond server e2e harness |

## Evidence presentation review

Checked for overstatement/confusion:
- Landing economics card is labelled illustrative/not live quote; mentions "No invented supplier scores"; fine.
- Workspace savings area states projected vs realized and claimable; "Realized savings records" count on overview counts claimable only; fine.
- Phase II visual review cover states fixture figures are review demo on genuine testnet txs not external market evidence; fine.
- README Orbit section states no external pilot run, controlled testnet team-controlled, synthetic, server validation on client-submitted bytes; fine.
- Phase III docs explicitly label controlled/synthetic/public-read-only; typo in doc 15 ("micro-mUSD") fixed to micro-USD.
- No UI change needed for savings claim overstatement; no before/after screenshots required because frontend unchanged. Remaining recommendation: if product continues, add a visible phase/evidence banner in workspace/overview clarifying "External commercial validation not yet performed; synthetic and controlled results only" and surface 429 rate-limit errors nicely in UI. Neither changes design language; deferred pending owner decision.

## Developer integration assessment

Actual steps required for an external developer/agent to integrate Orbit today:
1. Deploy/run Next app + PostgreSQL (or isolated PGlite for tests) and apply migrations 001–004 (`migrate.mjs`).
2. Provision actor token(s) via `scripts/orbit-provision.mjs` (org, actor, role, token env) — bearer auth.
3. Seed offer registry via `scripts/orbit-seed-offers.mjs` (validated offers, exact expected Stellar asset/recipient/atomic settlement terms, price/fees micros, network/protocol/validator IDs) or rely on Agent402 discovery (typically ineligible under concrete policies due unknown protocol/network).
4. Agent: create requisition (`POST /api/procurement/requisitions`) with taskSpec, acceptance criteria (validator registry fields), budget, policy caps; decide (`POST /requisitions/:id/decide`); choose eligible offer; create order; if pending approval, have approver token call `/approve`; requester calls `/execute` with approval token; agent independently pays supplier via Stellar x402/MPP; computes binding data from `/execute` response, submits `POST /orders/:id/attempts` with `attemptId`, `txHash`, `material {status, contentType, bodyText/bodyBase64, timestamps, requestDigest}`; optionally traceId/refund; reads outcome.
5. For comparative savings: execute baseline orders and call `POST /orders/:id/savings` with baselineOrderIds.
6. Handle errors 400/401/403/404/409/422/429/503; 202 retry on RPC indexing; store agent-side request/response evidence and tx hashes; keep wallet keys outside Orbit.

Existing minimal reproducible integration example: `scripts/orbit-e2e-testnet.mjs` (server-side harness invoking `examples/client.mjs` + Orbit API with genuine testnet payments) and `examples/client.mjs` env-gated material capture. No new SDK was built because API/harness surface is sufficient for validation, though developer ergonomics are rough (manual material digest binding, no typed client SDK, no JS package). Measured engineering effort for us to wire harness: existing; for a new external developer **estimate (not measured)** 0.5–2 days for basic integration + testing, longer for production auth/secrets/monitoring; clearly an estimate, not user study. Integration friction is a commercial adoption barrier.

## Product readiness judgment

Technically functional and mostly honest in presentation; product value proposition overweights economic optimization relative to evidence. For repositioning toward governance/assurance, the UI's policy/approval/evidence/permission sections are the strongest assets; savings/optimization language should be de-emphasized until external evidence exists. Developer integration would benefit from a minimal typed client helper (including request digest + material capture) and OpenAPI spec, but no new SDK was built in Phase III to respect scope/freeze.
