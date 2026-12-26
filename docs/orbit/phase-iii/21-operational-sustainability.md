# 21 — Operational Sustainability Reassessment

Phase III adds minimal surface: process-local rate limiter in procurement route, pure mainnet verification/pilot controls modules, scripts (supplier preflight, economics, experiment files, pilot runner), tests and docs. No new paid infrastructure, dependencies, cron jobs, wallets or deployed services. Existing production OrbitLens deployment/config/health untouched.

## Recurring cost and free-tier limits

| Component | Current state | Free-tier constraint / risk | Mitigation / owner workload |
|---|---|---|---|
| Vercel hosting | Existing OrbitLens project unchanged; Orbit not deployed | Function invocations/bandwidth limits; cold starts; serverless instances don't share rate-limit memory | No deploy; free hobby tier for review only; if deployed monitor usage; no paid upgrade without approval |
| Supabase/Postgres | Additive tables migrations 003/004 already applied only to isolated test DBs, not production | Free tier pauses inactive projects; row/storage limits; connection limits; backups/PITR limited | Keep project active or restore on pause; migrations additive/idempotent; manual backup export of procurement audit/evidence if retained; no production DB touched |
| Stellar testnet RPC (`soroban-testnet.stellar.org`) | Used for settlement verification on evidence submission; retries 3× | Public endpoint rate limits/lag/pruning | Return 202 retry; no polling loops; old evidence may become unverifiable on RPC (hashes retained) |
| Stellar mainnet RPC (`mainnet.sorobanrpc.com`) | Only used by disabled runner/read-only verification test; not in production route | Public endpoint limits/availability unknown; no SLA | Pilot runner halts on RPC uncertainty; no paid RPC planned; if scale grows consider provider (owner decision) |
| Agent402 free discovery | Optional `/api/route` + `/api/find`, 60s in-memory cache, timeout 8s | Observed 429/503 throttling; free/discovery can pause; pricing/terms may change; no SLA | Degrade gracefully with warnings/local offers; UI shows stale/fresh; no paid Agent402 calls/credits; don't rely solely on Agent402 for production eligibility |
| External suppliers | Only free preflight; no contract/SLA | Terms/rate limits/availability can change; only 2 qualified; may vanish | Revalidate before any use; offer registry operator-controlled; halt on drift |
| Wallet/keys | No mainnet wallet; no secrets added | If owner funds pilot wallet: key custody/backup/rotation/loss risk; XLM/USDC balance management | Dedicated low-balance wallet, keys owner-held outside repo/server; recovery plan; close/withdraw remainder after pilot |
| Secrets/env | Existing `DATABASE_URL`, ORBIT tokens etc; no secret rotation automation | Token/DB credential expiration/leak; no rate-limit config secret | Operator re-provisions actors; Vercel env managed by owner; no secret values in repo/evidence |
| Evidence retention | Evidence rows retained with orders; audit table grows; bounded excerpts ≤2KB; no purge | Storage growth modest at low volume; orphan data if DB reset | Periodic archive/export + optional pruning policy owner-approved; screenshots/evidence committed in repo use some MB; visual MP4/PDF large binaries in docs (Phase III no new video) |
| Dependency maintenance | Phase III adds none; pre-existing 1 moderate/3 high advisories (toml/mppx) | No automated Dependabot/upgrade plan documented; breaking upgrades need tests | Owner-scheduled dependency review/upgrade with full regression; monitor advisories; don't suppress |
| Monitoring/health | Existing `/api/v1/health` preserved; procurement 503 fail-closed; no procurement-specific alerting | No metrics/alerts for procurement 429/503/settlement 202 backlog; Vercel logs only | Existing health workflow; add authenticated readiness/log checks if deployed; owner reviews logs after changes |
| Owner workload | Documentation heavy; code/test suite substantial (legacy + Phase I–III); migrations manual | Ongoing maintenance burden for single owner; security review/ops expectations | Freeze feature expansion; focus on repositioned narrow assurance scope or archive; avoid new protocols/dashboards |

## Ongoing operating cost expectation

At current low/zero usage, **$0 incremental recurring cost** within existing free tiers; mainnet pilot if authorized has irreversible spend ~$0.30–$0.40 + recoverable working capital ~$0.50 USDC + 2 XLM; no paid API/infra needed. If commercialized, costs include hosting/DB/security/audit/support/marketing/sales not modeled in break-even beyond assumed fixed $25–$100/mo operating + $500–$2,000 integration; these assumptions are not market quotes.

## Recovery / backup / continuity

- DB pause/outage: procurement returns 503 fail closed; legacy archive health remains; restore DB from Supabase; migrations idempotent.
- RPC lag/outage: 202 retry for testnet settlement; mainnet runner halts.
- Evidence preservation: hashes/ledgers in docs evidence; on-chain testnet tx hashes can be re-verified read-only (external pruning risk documented); public mainnet ref tx also. Backup evidence JSON/PDF/screenshots externally if repo lost.
- Secrets: owner has Supabase/Vercel/GitHub access; no shared agent-held production credentials; actor tokens can be revoked/reprovisioned.
- Dependency maintenance: owner should plan periodic `npm audit` and upgrade test cycle; Phase III did not alter dependencies.

## Verdict

Operationally sustainable for a low-volume/free-tier validation artifact **only while owner maintains free-tier projects and security patches**; not a turnkey commercial SaaS with SLAs, distributed rate limiting, monitoring/on-call or audit compliance. No paid infrastructure introduced; no recurring costs triggered by Phase III.
