# 10 — Release Readiness and Submission Preparation

Date: 2026-12-26. Branch: `feature/orbit-procurement` (Phase II changes on top of `11d0a58`; checkpoint `phase-i-checkpoint-11d0a58` / tag `orbit-phase-i`). **Not merged, not pushed, not deployed, submission untouched.**

## Release decision

**READY FOR OWNER ACCEPTANCE** (see gate summary in `00-executive-status.md`). Conditions/blockers before any production use or submission change:

1. Written owner approval for merge/push/deploy and deployment shape (legacy homepage vs Orbit homepage; feature flag if production OrbitLens homepage must remain unchanged).
2. Owner decision on external paid pilot budget ≤ $2 mainnet USDC-equivalent (not authorized, not spent) and, if approved, implementation of testnet-only-to-mainnet opt-in runner + read-only mainnet RPC verification before any paid call.
3. Owner confirmation of hackathon BUIDL edit/replace vs separate submission (see `09-hackathon-eligibility.md`).
4. Owner acceptance of residual risks: caller-submitted response authenticity (merchant attestation optional), pre-existing npm advisories, no independent security audit, no automatic retry execution, no per-task/supplier refund-multiplicity beyond single-outcome model, cold-start exploration limitation.

## Test and acceptance summary (Phase II)

| Suite | Result |
|---|---|
| `npm test` (legacy) | 19/19 pass |
| Engine `orbit-engine-test.mjs` | 16/16 pass (13 Phase I + 3 Phase II: overlap/no-meaningful-difference, non-overlap/same-supplier, explicit outcomes/max-per-purchase) |
| Agent402 `orbit-agent402-test.mjs` | 6/6 pass |
| Validator `orbit-validator-test.mjs` | 12/12 pass |
| Migration `orbit-migration-test.mjs` | 1/1 pass (003+004 idempotent, 12 tables, RLS, legacy counts, constraints) |
| Phase I API `orbit-api-test.mjs` | 12/12 checks pass |
| Phase II API/policy `orbit-phase2-api-test.mjs` | 14/14 checks pass (validation, provenance, tx reuse, approval scope, terms, refund caps, supplier budget, concurrency, per-purchase cap, cross-org) |
| Degraded dependencies `orbit-degraded-test.mjs` | 3/3 checks pass |
| Browser `orbit-browser-test.mjs` | 7/7 checks pass |
| Testnet lifecycle `npm run test:orbit:testnet` | PASS: 11 genuine testnet txs, all SERVER_VALIDATED, all merchantAttested, authoritative merchant 8/1, budget 1/1, one claimable realized savings record 2,000 micro-USD (50.00%) |
| RPC evidence re-verification | 11/11 found SUCCESS, ledger matched, savings arithmetic matched (`evidence/rpc-verification.json`) |
| Simulated evaluation `npm run eval:orbit` | Pass; deterministic revised calibration (20 attempts/supplier, minEvidence 20): W1 +49.73%/+59.96% vs A/B, W2 −1.59%/−1.10% (no advantage), W3 +38.56%/+40.44%; W1/W3 meet ≥15% margin |
| Visual review `npm run review:orbit` | PDF 20 pages; MP4 90.2s 1440×900 H.264; 18 screenshots; copied to Downloads |
| Build / typecheck / lint | build pass; typecheck pass; lint exit 0 with 0 errors (style warnings only; see `01-phase-i-verification.md`) |
| Legacy app/browser/design/collector/submission verify | pass; historical counts unchanged |

## Submission preparation (prepared, NOT published)

### Two-minute product summary
**Orbit — procurement intelligence for autonomous agents.** Agents buy machine services (weather data, extraction, search, summarization). A settled payment does not mean the purchase worked. Orbit lets a buyer define a requirement, acceptance criteria and spending limits; filters offers by policy; ranks eligible suppliers by conservative expected cost per acceptable outcome using server-validated capability evidence; requires scoped approval for risky spend; verifies Stellar settlement independently; validates the actual response server-side against frozen criteria; and reports savings only from executed comparable outcomes. Cold-start suppliers get no invented scores; caller-asserted results never become authoritative; the UI labels projected vs realized savings and controlled vs simulated evidence.

### Original contribution statement
Orbit Phase I/II adds an original outcome-adjusted procurement engine, declarative server-side delivery validation registry, policy/approval/budget/supplier-limit controls, evidence provenance model, Agent402 read-only adapter and Orbit product UI on top of the existing MIT-licensed OrbitLens payment-evidence infrastructure. No Agent402 server/client source, Enterprise Agent Procurement code, tryx402 code or Brace code/assets were copied. Existing OrbitLens routes and historical evidence are preserved.

### Architecture (text diagram)
```
Buyer/agent UI (/orbit) ── bearer token ──► /api/procurement/* (Next route)
                                               │
                    ┌──────────────────────────┼───────────────────────────┐
                    ▼                          ▼                           ▼
          decision engine              policy/approval/order        validator registry
     (micro-USD, Wilson, cold-start,   (scoped one-time token,     (allowlisted declarative
      baselines, overlap rule)          atomic org+supplier          rules, bounded response,
                    │                    budgets, tx uniqueness)      digests, redaction)
                    │                          │                           ▲
                    ▼                          ▼                           │
           Agent402 free discovery     external agent pays via      material submitted with
           (cache/timeout/429,         Stellar x402/MPP (no keys    settlement tx hash
            provenance warnings)       held by Orbit)                     │
                                               │                           │
                                               ▼                           │
                                      verify.ts RPC retrieval ──── match network/asset/
                                      (Stellar testnet)            recipient/atomic
                                               │
                                               ▼
                                outcomes (provenance, authoritative) ──► authoritative supplier
                                + legacy counters separated            performance + savings
```

### Reproducible setup (local)
```
npm ci
npm run build
npm test                     # legacy 19/19
npm run test:orbit           # engine, adapter, validator, migration, API, phase2, degraded
npm run test:orbit:browser   # Playwright desktop/mobile (needs built app + Chrome)
npm run test:orbit:testnet   # genuine Stellar testnet lifecycle via friendbot + controlled merchant
npm run verify:orbit-evidence
npm run eval:orbit
npm run preflight:orbit      # free read-only Agent402/supplier quote preflight
npm run review:orbit         # regenerates visual review package
```
Environment: `DATABASE_URL` (Supabase/Postgres or isolated PGlite for tests), optional `ORBIT_CA_BASE64`, optional `AGENT402_BASE_URL`, `ORBIT_PROCUREMENT_*` only for provisioning scripts. No secrets committed. Browser tests default to installed Chrome (`ORBIT_BROWSER` override).

### Procurement API reference
See `docs/orbit/03-data-model-and-api.md` and Phase II `02-delivery-validation.md`, `04-financial-invariants.md`. New/changed Phase II endpoints:
- `GET /api/procurement/validators` — allowlisted registry/versions.
- `POST /api/procurement/requisitions` — acceptance criteria validated/normalized; policy supports `maxPerPurchaseUsd`, `dailySupplierBudgetUsd`, `dailyOrgBudgetUsd` (`dailyBudgetUsd`).
- `POST /api/procurement/orders/:id/approve` — scope includes org/actor/order/supplier/offer/cap.
- `POST /api/procurement/orders/:id/execute` — rejects non-testnet; returns order/attempt binding for request digest.
- `POST /api/procurement/orders/:id/attempts` — `{attemptId, txHash, traceId?, material?, delivery?, refund?, simulated?}`; `material` path produces `SERVER_VALIDATED`; legacy `delivery` path `CALLER_ASSERTED` non-authoritative; returns provenance, authoritative, validation, merchant evidence, savings.
- `POST /api/procurement/orders/:id/savings` — requires server-validated authoritative non-simulated target and baseline outcomes.

### Transaction evidence references (genuine Stellar testnet)
Phase II evidence `docs/orbit/phase-ii/evidence/testnet-lifecycle.json` (final run: 11 txs, ledgers 6448926–6448953; includes x402 forecast, MPP forecast, MPP invalid, 5 x402 calibration, comparative Orbit MPP accepted, baseline invalid, baseline accepted; explorer `https://stellar.expert/explorer/testnet/tx/<hash>`, full hashes in evidence JSON). Phase I evidence `docs/orbit/evidence/testnet-lifecycle.json` preserved (11 txs ledgers 6448174–6448202). All hashes re-verified read-only via `scripts/orbit-verify-evidence.mjs`.

### Economic evaluation summary
- Controlled testnet comparative (team-controlled shared wallet, n=1 acceptable per arm): Orbit $0.002/acceptable vs baseline $0.004/acceptable → 2,000 micro-USD (50.00%) lower; labelled demonstration only, calibration spend excluded from that ratio (overall testnet 11-call spend 0.030 XLM).
- Simulated (synthetic seed 20261225, 400 trials/arm, 20-attempt calibration per supplier): W1 +49.73% vs A / +59.96% vs B; W2 −1.59% / −1.10% (no advantage); W3 +38.56% / +40.44%; meets pre-registered ≥15% margin on 2/3. Explanatory only. With 3-attempt calibration the overlap rule yields NO_MEANINGFUL_DIFFERENCE and no Orbit purchase, which is why the external pilot preflight uses a larger calibration budget.
- External Agent402 pilot: **NOT EXECUTED**; preflight confirms Stellar-mainnet x402 USDC suppliers and quotes; authorization request in `06-external-pilot-preflight.md`. No commercial savings claim.

### Known limitations (honest)
- Response bytes are client-submitted; server validation is not proof of supplier origin; merchant attestation optional and not independent.
- No independent professional security audit; focused internal review only.
- Pre-existing npm advisories in Stellar payment dependency chain (no new deps).
- No automatic retry execution; single finalized attempt per order; maxAttempts limits authorization attempts.
- Cold-start exploration only when no proven supplier exists; explicit calibration needed in practice.
- No mainnet settlement verification support; API intentionally rejects non-testnet execution.
- Delivery validator supports declarative JSON/text criteria, not arbitrary domain logic; `extraction-fields-v1` only handles top-level vs `data` wrapper.
- No per-supplier cumulative refund ledger beyond one outcome per attempt; positive on-chain refund path not exercised end-to-end on testnet.
- No procurement API rate limiting; bearer tokens not proof-of-possession; no user management UI.
- No automatic retention purge; bounded redacted excerpts stored with orders.
- Visual review demo uses recorded testnet settlement txs with synthetic response material for UI demonstration; not external market evidence.

### Security & trust model
No wallet custody; independent settlement verification; allowlisted deterministic delivery validation against frozen criteria; only server-validated authoritative outcomes rank suppliers/savings; caller assertions and legacy data separated; one-time scoped approvals; atomic org+supplier budgets; global transaction uniqueness; fail-closed on DB; explicit stale/cached discovery warnings; redacted bounded excerpts; no AGPL code. See `03-security-findings.md`, `04-financial-invariants.md`, `docs/orbit/06-security-and-policy.md`.

### Third-party attribution
`LICENSE` MIT retained; `THIRD_PARTY_NOTICES.md` updated; Agent402 referenced as external service only, no AGPL code copied; existing `submission/NOTICES.md`/`DEPENDENCIES.md` untouched.

### Proposed hackathon submission text (draft, NOT PUBLISHED)
> **Orbit — Procurement intelligence for autonomous agents.**
> Autonomous agents can pay per API call on Stellar, but advertised price does not tell a buyer which supplier actually delivers acceptable results. Orbit turns a purchasing requirement into an evidence-backed decision: it filters offers by network, protocol, supplier and spending policy; ranks eligible suppliers by conservative expected cost per acceptable outcome using only server-validated capability history; shows uncertainty and refuses to claim a winner when intervals overlap; requires one-time scoped approval and atomic organization/supplier budgets; independently verifies Stellar testnet x402/MPP settlement; validates the delivered response server-side against acceptance criteria frozen before authorization; and reports savings only from executed comparable outcomes. Cold-start suppliers receive no invented scores, caller assertions never become authoritative performance, and controlled testnet / simulated results are clearly separated from the external Agent402 pilot (not run; authorization required). The app runs locally with Next.js and an isolated Postgres-compatible database; genuine Stellar testnet transaction evidence and full tests are included in the repository.

### Deployment instructions / rollback
See `08-operational-sustainability.md`. No deployment performed.

## Required owner decisions

1. Approve or decline external pilot budget ≤ $2 mainnet USDC-equivalent and authorize (or not) local mainnet runner + read-only mainnet RPC verification work.
2. Confirm BUIDL edit vs separate submission path; optionally send organizer question.
3. Approve merge/push/deploy and homepage/feature-flag behavior; production deployment remains unauthorized until explicit instruction.
4. Accept residual risks or request additional hardening (e.g., independent audit, dependency upgrades, trusted response-origin mechanism, mainnet path).

## Final classification

- Final branch: `feature/orbit-procurement`; Phase I commit `11d0a58`; Phase II changes committed on top (see final report commit hash).
- Release decision: **READY FOR OWNER ACCEPTANCE**.
- External pilot: **NOT EXECUTED** (blocked on authorization; preflight prepared).
- Actual expenditure: mainnet **$0**; paid Agent402 **$0**; testnet XLM from friendbot only; local infrastructure $0.
