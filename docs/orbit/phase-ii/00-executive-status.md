# Phase II — Executive Status

Date: 2026-12-26 (UTC). Branch: `feature/orbit-procurement`. Phase I checkpoint: tag `orbit-phase-i` / branch `phase-i-checkpoint-11d0a58` at `11d0a58` (kept recoverable). Nothing merged, pushed, deployed, or modified in the existing hackathon submission. Mainnet spend: **$0**. Paid Agent402 spend: **$0**. Testnet spend: disposable friendbot XLM only.

## Release decision

**READY FOR OWNER ACCEPTANCE** for the tested Phase II scope, with two explicit external blockers that do not block owner review: (1) the external Agent402 paid pilot is **NOT EXECUTED** pending written mainnet budget authorization (proposed ≤ $2); (2) modifying the existing hackathon BUIDL remains an unresolved eligibility question for the submission path. The independent external audit has not been performed; this is a focused internal review only.

## What changed in Phase II

1. **Server-side delivery validation (P0 remediation).** New allowlisted, versioned, declarative validator registry `app/orbit-lib/validator.ts`; frozen acceptance criteria; bounded response handling; request/response digests; status/content-type/JSON/schema/required fields/types/values/numeric tolerance/content length/latency/assertions; redacted bounded excerpt; no caller code execution. Outcomes now carry provenance (`SERVER_VALIDATED`, `CALLER_ASSERTED`, `MERCHANT_ATTESTED`, `UNVERIFIED`) and an `authoritative` flag. Only `SERVER_VALIDATED`, non-simulated outcomes update authoritative supplier performance (`n_validated_*`) or support realized savings. Historical Phase I counters remain in legacy columns and are excluded from ranking.
2. **Security and financial remediation.**
   - F-01 High: caller-asserted delivery verdicts no longer feed authoritative performance/savings.
   - F-02 High: caller-supplied settlement terms can no longer override the frozen offer terms (`SETTLEMENT_TERMS_CHANGED` 409).
   - F-03 High: a Stellar transaction cannot be attributed to more than one outcome/attempt (global unique tx indexes + explicit checks).
   - F-04 Medium: approval tokens are now bound to organization, executing actor (order creator), order, supplier, offer and cap; approvers cannot approve their own orders.
   - F-05 Medium: reservation release/convert uses the stored reservation day (`budget_day`), and atomic per-supplier daily budgets were added (`procurement_supplier_budgets`).
   - F-06 Medium: refunds are capped at attributable attempt cost and confirmed refunds require an independently verified Stellar refund transfer to the original payer; duplicate counting is prevented by outcome uniqueness and replay logic.
   - F-07 Medium: bounded response size, safe parsing, redaction, deterministic validation, no arbitrary code.
   - F-08 Medium: non-testnet order execution fails closed (Stellar testnet verification only).
   - F-09 Added optional scoped merchant corroboration (digest/bytes/tx/resource/protocol match against collector `orbit.responses`), recorded separately and never treated as independent validation.
   - F-10 Added explicit decision outcomes `RECOMMENDED`, `NO_MEANINGFUL_DIFFERENCE` (overlapping cost intervals), `INSUFFICIENT_EVIDENCE`, `NO_ELIGIBLE_OFFER`, plus per-purchase cap policy and optimistic cost bound.
3. **Product experience.** Homepage now explains who uses Orbit, what it purchases, and how outcomes are verified before technical protocol detail. Workspace exposes new policy fields, discovery freshness/stale warnings, validation provenance, failure reasons, digests, authoritative vs legacy supplier performance, and savings claimability. Visual review package produced (PDF, MP4, 18 original screenshots).
4. **Evidence.** Fresh genuine Stellar testnet run with 11 transactions, all `SERVER_VALIDATED`, all merchant-attested, performance 8/1 authoritative (merchant) and 1/1 (budget), realized savings 2,000 micro-USD (50.00%) on the controlled comparative demonstration. Labelled simulated evaluation unchanged in substance (W1/W3 pass margin, W2 no advantage) and re-run. External preflight revalidated live suppliers and quotes (free/read-only).
5. **Operations.** Degraded dependency tests pass (DB missing → procurement 503 fail closed, legacy health preserved; discovery outage → local offers + warnings). Deployment/rollback and sustainability documented.

## Acceptance gates

| Gate | Status | Basis |
|---|---|---|
| A — Delivery integrity | **PASS** | Server validator tests 11/11; Phase II API checks 1–10, 14; testnet e2e 11 txs all server-validated; caller assertions excluded from authoritative counts. Residual authenticity caveat documented (caller-submitted response bytes; optional merchant attestation). |
| B — Financial integrity | **PASS** | Budget reservation concurrency, supplier budget rollback, per-purchase cap, approval scope, tx attribution, frozen terms, refund caps/uniqueness, reservation-day accounting tested. |
| C — Security | **CONDITIONAL PASS** | No unresolved confirmed critical/high findings in reviewed scope; 3 pre-existing high npm advisories (`toml` via `@stellar/stellar-sdk`, transitive through `@stellar/mpp`; no new deps) remain from baseline and are documented for owner decision; focused internal review only, not independent audit. |
| D — Stellar execution | **PASS** | Phase II testnet lifecycle passed: x402 and MPP, genuine settlement, server-validated acceptable and invalid deliveries, merchant attestations, read-only RPC re-verification of all 11 txs. |
| E — Economic integrity | **CONDITIONAL PASS** | Controlled/simulated/external results separated; controlled 50% remains labelled team-controlled single-comparison demo; simulated 2/3 margin; external pilot **NOT EXECUTED** (authorization required). |
| F — Product experience | **PASS** | Browser acceptance 7/7; screenshots at 1440/390; PDF 20 pages and MP4 90.2s generated and copied to Downloads. |
| G — Regression | **PASS** | `npm test` 19/19; legacy app/browser/design/collector/submission verification pass; historical counts unchanged. |
| H — Operational readiness | **PASS** (within free-tier/local scope) | Degraded dependency tests; existing health preserved; deployment/rollback documented; no paid infra added. |
| I — Licensing & eligibility | **CONDITIONAL PASS** | Attribution reviewed; no AGPL code copied; hackathon BUIDL modification question unresolved → explicit blocker for submission modification only. |
| J — Owner acceptance | **NOT EXECUTED** | Deployment, merge/push and submission changes require explicit owner approval; none performed. |

## Owner decisions required

1. **External pilot authorization** (or decline): proposed hard cap **$2** mainnet USDC-equivalent, expected irreversible spend ~$0.10–$0.25 on structured extraction via two Stellar-mainnet x402 suppliers; wallet funding requirements in `06-external-pilot-preflight.md`. No paid mainnet call will be made without written approval.
2. **Hackathon submission path**: whether the existing OrbitLens BUIDL may be edited/replaced or whether Orbit needs a separate BUIDL; see `09-hackathon-eligibility.md` including a draft organizer question.
3. **Deployment**: approve merge/deploy and whether a feature flag must keep the legacy OrbitLens homepage default; see `10-release-readiness.md`.
4. **Residual risk acceptance**: caller-submitted response material authenticity (mitigated by optional merchant attestation, not eliminated without trusted execution), pre-existing npm advisories, no independent security audit.

## Key artifacts

- Docs: `docs/orbit/phase-ii/00`–`10`
- Evidence: `docs/orbit/phase-ii/evidence/` (`testnet-lifecycle.json`, `rpc-verification.json`, `agent402-preflight.json`, `external-quote-checks.json`, `degraded-dependencies.json`, `controlled-evaluation.json` copy, screenshots)
- Visual package: `docs/orbit/phase-ii/visual-review/` and copied to `C:\Users\dev\Downloads\Orbit-Phase-II-Review\` (PDF, MP4, 18 screenshots, manifest, README)
- Code: `app/orbit-lib/validator.ts`, `app/orbit-lib/engine.ts`, `app/api/procurement/[...path]/route.ts`, `app/orbit/*`, `migrations/004.sql`
