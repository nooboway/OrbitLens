# Phase I — Operational Sustainability & Rollback Plan

## 1. Cost & Infrastructure Footprint
- **Zero new paid infrastructure introduced.**
- **Public Judge Demo (`/`, `/demo`, `/api/demo/*`)**: Runs completely stateless without `DATABASE_URL` or funded wallets. Serves deterministic engine simulations, static sanitized testnet evidence JSON, and read-only Soroban RPC simulations against public `https://soroban-testnet.stellar.org`.
- **Full Operator Workspace (`/orbit`, `/api/procurement/*`)**: Uses existing Postgres (or local PGlite for tests/demos). Free-tier Postgres (e.g., Neon/Supabase) may pause after inactivity—Orbit handles DB unavailability cleanly by failing closed with HTTP `503` on `/api/procurement/*` while keeping `/` and `/demo` 100% online.

## 2. Rate Limiting, RPC & Testnet Sustainability
- **Demo rate limiting**: `/api/demo/experiment` (60 req/min/IP) and `/api/demo/verify-soroban` (30 req/min/IP) use bounded `FixedWindowRateLimiter` tables to prevent abuse and RPC exhaustion.
- **Stellar RPC availability**: If `soroban-testnet.stellar.org` is temporarily unreachable, `/api/demo/verify-soroban` returns an honest `503` degraded message rather than fabricating verification results.
- **Soroban contract storage expiry (TTL)**: `OrbitEvidenceRegistry` extends persistent entry TTL by ~30 days (`518,400` ledgers) on write/revoke/supersede. Testnet resets periodically (~quarterly); sanitized JSON evidence (`hardening-testnet-evidence.json`, `sample-evidence-bundle.json`) is archived in git so historical runs remain auditable even after a testnet reset.
- **Secret management**: No private keys in repo or browser bundles. Production deployments inject `DATABASE_URL`, `ORBIT_OBSERVER_SIGNING_SEED`, and optional `ORBIT_REGISTRY_CONTRACT_ID` / `ORBIT_REGISTRY_ATTESTER_SECRET` via host environment secrets only.

## 3. Deployment & Rollback
- **Additive migrations only**: `migrations/006.sql` only adds nullable/defaulted columns and a new `procurement_challenges` table—existing `main` or `feature/orbit-collective-intelligence` deployments continue to work without data loss.
- **Rollback**: Revert Vercel/host deployment to production baseline `7c1ce0e` or Phase III checkpoint `c0c7bf2`; leave `005`/`006` columns dormant. No destructive schema rollback needed.
- **Maintenance ownership**: Single-repo MIT codebase; owner retains full control with $0/month baseline hosting cost on free tiers.
