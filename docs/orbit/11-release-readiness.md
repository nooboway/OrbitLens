# 11 — Release Readiness

Date: 2026-12-26. Branch: `feature/orbit-procurement` at base `7c1ce0e`. No merge, push, deploy, production schema change, or mainnet spend has been performed.

## Verdict

**CONDITIONAL RELEASE CANDIDATE — READY FOR OWNER ACCEPTANCE.** The Phase I procurement mechanism is implemented, tested, and demonstrated end-to-end on Stellar testnet with controlled merchants. External-market validation is blocked on owner decisions listed below; until those are resolved, Orbit should not be represented as having external-market savings evidence.

## Owner decisions / blockers

1. **Mainnet expenditure authorization** for the external Agent402 pilot: approve a hard-capped budget (proposed ≤ $5) or accept Phase I as controlled testnet + simulation only. Without it, D3 external pilot remains blocked and no external savings claim is made.
2. **Hackathon/BUIDL modification eligibility**: Phase 0 flagged that modifying the existing OrbitLens hackathon entry may not be eligible; owner must confirm whether Orbit can be added to the submission or must stand as a separate repository/submission. No submission files or production deployment were changed.
3. **Deployment and feature flag**: Orbit currently replaces `/` with the Orbit landing and adds `/orbit` + `/api/procurement/**` when deployed. There is no env feature flag wiring yet. Owner should decide: deploy as-is after review, or gate `/` and procurement routes behind an env flag first (recommended if production OrbitLens homepage must remain unchanged until submission review).
4. **Acceptance of known limitations** in `06-security-and-policy.md`: caller-asserted delivery verdict (validator not run server-side), no merchant corroboration link, no per-supplier/day cap, no automatic retry, cold-start exploration only when no proven supplier exists, Agent402 external offers read-only and mainnet-only.

## Deployment checklist (after explicit approval only)

- [ ] Owner approval recorded for merge/deploy and budget.
- [ ] Apply additive `migrations/003.sql` to the target database; confirm legacy counts unchanged (`submission/verify.mjs`, `/api/v1/health`).
- [ ] Provision actors with `scripts/orbit-provision.mjs` using random high-entropy tokens and roles; never reuse collector tokens.
- [ ] Seed operator offers with `scripts/orbit-seed-offers.mjs` or rely on Agent402 discovery (external offers may be ineligible under policy).
- [ ] Decide feature-flag behavior for `/` if legacy OrbitLens homepage must remain default.
- [ ] Verify no mainnet keys are present in the deployment; Orbit holds no wallet keys and only authorizes spend.
- [ ] Re-run: `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:orbit`, `npm run test:orbit:browser`, `node app-test.mjs`, `node browser-test.mjs`, `node collector-test.mjs`, `node submission/verify.mjs`.

## Rollback plan

- Disable/remove Orbit routes (`app/orbit`, `app/api/procurement`, and the `/` branch in `app/[[...slug]]/page.tsx`/`app/session.tsx`), redeploy previous commit. Legacy OrbitLens routes and `/api/v1` were not modified.
- Leave `orbit.procurement_*` tables dormant if deployed; they are additive and do not affect legacy queries. Dropping them is optional and only after confirming no audit data is needed.
- No production data written by Phase I; all verification used isolated temporary PGlite DBs and disposable testnet accounts.

## Operational notes / runbook

- Environment needed by procurement API: `DATABASE_URL` (and optional `ORBIT_CA_BASE64`), same as collector. Missing DB → procurement 503 fail closed.
- No background workers: execution is agent-driven; RPC indexing lag returns 202 and the client retries evidence submission.
- Monitoring: existing `/api/v1/health` unchanged. Procurement failures surface as 503/409/422 responses and audit rows in `orbit.procurement_audit`.
- Cost controls: daily budget row per org/day, per-order cap, approval threshold/token expiry; no mainnet execution path in code.

## Current branch artifacts

New: `app/orbit-lib/`, `app/orbit/`, `app/api/procurement/`, `migrations/003.sql`, `orbit-*.mjs` tests/tooling, `scripts/orbit-*.mjs`, `docs/orbit/`, `THIRD_PARTY_NOTICES.md`. Modified: `app/[[...slug]]/page.tsx`, `app/session.tsx`, `migrate.mjs`, `package.json`, `.env.example`, `README.md` (Orbit section). Untracked `docs/migration/` from an earlier unrelated review remains untouched and uncommitted.
