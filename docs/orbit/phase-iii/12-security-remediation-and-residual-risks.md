# 12 — Security Remediation and Residual Risks

Companion to `11-security-assessment.md` and `10-delivery-authenticity-and-trust-model.md`.

## Changes implemented in Phase III

1. **Bounded rate limiting added** (`app/orbit-lib/rate-limit.ts`, integrated in procurement route after auth): per-actor general/sensitive/execute and per-org general/sensitive fixed windows; 429 + `Retry-After`; bounded map with pruning; env-overridable (`ORBIT_RL_GENERAL_PER_MIN`, `ORBIT_RL_SENSITIVE_PER_MIN`, `ORBIT_RL_EXECUTE_PER_MIN`, `ORBIT_RL_ORG_PER_MIN`); defaults conservative enough for tests/operators (general 600/min, sensitive 300/min, execute 120/min, org 1200/min). Tests: unit in `orbit-phase3-controls-test.mjs` (window expiry, retry-after, key pruning, rule selection); integration in `orbit-phase3-rate-limit-api-test.mjs` (429 + Retry-After general, separate sensitive bucket, unauth still 401). Documented limitation: per-instance only in serverless; not a distributed quota; DB budgets/row locks remain authoritative for spend.
2. **Read-only Stellar mainnet verification module** (`app/orbit-lib/mainnet-verification.ts`): validates hash/HTTPS endpoint, fetches tx via public mainnet RPC, decodes SAC transfer events, returns network/ledger/closedAt/status/transfers; `verifyMainnetTransfer` checks network/tx hash/status/exact asset/recipient/atomic plus optional min/max; `assertAllowedMainnetAsset` allows only USDC SAC mainnet constant. Tested against public mainnet tx `a61d1e6c…` (SUCCESS ledger 66181579, USDC SAC 20000 atomic to GBIX2M… matching SiteCheck payTo) with mismatch and invalid hash tests. Evidence: `evidence/mainnet-readonly-reference-tx.json`. **Not an Orbit purchase.**
3. **Disabled mainnet pilot runner and pure controls** (`app/orbit-lib/pilot-controls.ts`, `scripts/orbit-mainnet-pilot.mjs`): default dry-run; config validation (approval reference, expiry, caps, allowed USDC/network, ≥2 HTTPS suppliers, price ≤ per-purchase cap, valid payTo); plan calculation including 20-attempt calibration (52 primary calls, expected 288,000 micros = $0.288, worst case 336,000 micros = $0.336 within $2 cap); expenditure ledger controls (per-purchase/cumulative ceilings, duplicate key prevention, supplier approval, quote vs approved price, outstanding-reservation halt, actual ≤ reserved, settlement tx required, release semantics); settlement challenge term change detector; live `--execute` always refused in this build even with env flag (exit 2) with explicit reasons; no wallet secret read/signing code exists. Tests in `orbit-phase3-controls-test.mjs`; evidence `mainnet-pilot-dry-run.json`, `mainnet-pilot-refusal.json`.
4. **Fresh supplier preflight script** with SSRF-safe free fetch (HTTPS only, no credentials, DNS private/reserved refusal, redirect manual, timeout, no body persistence beyond parsed schema/402 terms) — `scripts/orbit-phase3-suppliers.mjs`.
5. **Phase II controls retained and re-tested** (no regression): server validation, provenance/authority separation, tx uniqueness, approval scope, settlement terms freeze, refund bounds, supplier budgets, concurrent ceiling, degraded dependencies, browser acceptance.

## Residual risks and owner decisions

| Risk | Severity | Mitigation now | Recommended action |
|---|---|---|---|
| Client-submitted response authenticity | Medium | Server validation + binding digest + optional merchant attestation; provenance labels; non-authoritative caller path | For paid external pilot/consequential use, run direct server-observed collection or verify supplier-signed receipts; don't market as cryptographic proof |
| Process-local rate limits in serverless | Medium | Per-instance limiter + DB budget/row locks + high-entropy tokens | Add edge/WAF/gateway quota before public production; document deployment topology |
| Pre-existing npm advisories (toml@3, mppx) | Low–Medium | Unreachable in Orbit server paths (no TOML parse/EVM); no suppression; documented | Owner-approved dependency upgrade plan with full legacy regression tests; monitor advisories |
| Refund positive path untested on-chain | Low | Bounds, verified transfer required, idempotency | Test with controlled testnet refund transfer before relying on refund-adjusted savings |
| Legacy/caller-asserted history still visible | Low | Clearly labelled non-authoritative, excluded from engine/savings | Keep labels; avoid data migration that upgrades provenance |
| RLS not tenant isolation (owner role) | Low | Application-level org scoping + tests | Restrict DB credentials; consider non-owner role/RLS policies before multi-tenant SaaS |
| No independent security audit | Info | Internal review only | Commission independent audit before commercial production |
| Mainnet execution not implemented/enabled | Info (safety) | Hard-disabled; dry-run only | Complete direct-observed runner + separate owner authorization checkpoint before enabling |
| Stale supplier evidence / no decay | Low | Timestamps/decision limitations; no auto-retry | Consider time-decayed/rolling performance windows in future |
| Operator secrets/browser token in memory | Low | In-memory only, no persistence; HTTP-only Authorization | Add session token rotation/expiry and CSP when deployed |

## Test evidence mapping

- Rate limit unit + API: `orbit-phase3-controls-test.mjs`, `orbit-phase3-rate-limit-api-test.mjs`
- Pilot controls/dry-run/refusal: `orbit-phase3-controls-test.mjs`, `scripts/orbit-mainnet-pilot.mjs` outputs
- Mainnet read-only verification: `orbit-phase3-controls-test.mjs` + `evidence/mainnet-readonly-reference-tx.json`
- Authenticity/authority/replay: `orbit-phase2-api-test.mjs` checks 3–10, 14; `orbit-validator-test.mjs` 12 tests; Phase II testnet e2e evidence preserved
- Financial invariants: `orbit-phase2-api-test.mjs` checks 2–13; engine tests 16
- Degraded dependencies: `orbit-degraded-test.mjs` 3 checks
