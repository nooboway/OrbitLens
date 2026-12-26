# 08 — Operational Sustainability and Dependency Behavior

Scope: mandatory post-submission operational sustainability review, preserving existing OrbitLens production health safeguards. No paid infrastructure was added; no production environment, database or deployment was modified.

## Existing production safeguards preserved

- `/api/v1/health` (`app/api/v1/[...path]/route.ts`) unchanged: archive mode when no DB; PostgreSQL connected check returning 200 `{status:"ok",mode:"postgres"}` or 503 on failure. Verified in `collector-test.mjs`, `orbit-degraded-test.mjs` (no-DB archive mode) and existing health workflow docs.
- Existing deployment config `vercel.json`, `.vercel/`, `.env.example`, `.github/workflows/production-health.yml` untouched except additive `.env.example` Orbit operator variables.
- `submission/verify.mjs` and legacy evidence untouched (23 interactions, 18 matched, 9 validated, 7 invalid, 2 unknown, 380,000 stroops).

## Dependency behavior matrix

| Dependency | Degraded behavior | Test / evidence | Operator response |
|---|---|---|---|
| Database not configured / unavailable | Procurement endpoints return **503** `procurement database unavailable` before auth/action (fail closed); `/api/v1/health` archive mode still 200; when DB pool errors after config, transaction rolls back and route returns 503 | `orbit-degraded-test.mjs` check 1 (no-DB), existing health contract tests | Restore `DATABASE_URL`/Supabase; procurement unavailable while legacy archive remains readable |
| Supabase free-tier pause / DB outage | Same 503 fail closed; no authorization/approval/reservation without DB; no partial state due transactions | Same as above + transaction rollback paths | Resume project in Supabase dashboard; retry; check `orbit.procurement_audit` after recovery |
| Stellar RPC (testnet) unavailable / lagging | `verify.ts` retrieval throws or returns NOT_FOUND → API returns **202** retryable `settlement not found/verification error`; attempt remains `executing` with reservation held; no outcome recorded | Phase I API check 8; testnet e2e retry loop on 202 | Retry evidence submission when RPC indexed; do not re-execute order while executing (prevents double pay) |
| Stellar RPC mismatch / changed terms | 409/422; mismatch marks attempt/order failed and releases reservations; changed expectedSettlement 409 holds reservation for manual reconciliation | API checks 3; testnet evidence | Investigate transaction; manual reconciliation; do not auto-retry |
| Agent402 free discovery 429/503/timeout | Adapter warns, serves stale cache if available (`staleFallback:true`), otherwise zero external offers; local operator offers still eligible; decision proceeds; UI shows retrievedAt/fresh/stale/warnings so stale is not shown as fresh | `orbit-agent402-test.mjs` 6/6; live preflight captured 503 pause; `orbit-degraded-test.mjs` check 2 (unreachable endpoint warnings) | Wait/backoff; use local registry offers; never treat stale as fresh |
| Agent402 unavailable for paid external pilot (future) | No paid call attempted; pilot stops per stop conditions | Preflight only; not executed | Stop pilot; report no external result |
| External supplier endpoint (agent-side) | Orbit server does not call supplier endpoints; agent handles payment; Orbit validates submitted material | Architecture | Agent retries/reports unknown; Orbit records only verified outcomes |
| Invalid/malicious response material | Validator returns invalid with failure codes; oversized/truncated bounded; 201 recorded or 400 malformed; no crash | Validator tests; API check 9 | Inspect failure codes in evidence |
| Merchant collector unavailable for corroboration | `merchantEvidence` shows not found/not checked; outcome still recorded; `merchantAttested=false` | Code + testnet evidence; optional by design | Optional; do not claim attestation |

`orbit-degraded-test.mjs` passed 3/3 and wrote `evidence/degraded-dependencies.json`.

## Configuration and secrets

- Server env: `DATABASE_URL`, optional `ORBIT_CA_BASE64` (TLS CA), optional `AGENT402_BASE_URL` (operator-controlled default `https://agent402.tools`), `ORBIT_MERCHANT_PAIRS`/`ORBIT_MERCHANT_TOKEN` for legacy collector/merchant corroboration. No secrets in repo; `.env.example` contains names only.
- Procurement actors provisioned with `scripts/orbit-provision.mjs` using `ORBIT_PROCUREMENT_*` env; only SHA-256 digest stored. Tokens are high-entropy random values; no rotation UI (operator updates row via re-provision).
- Offer registry seeded explicitly with `scripts/orbit-seed-offers.mjs`; migrations seed no fictional rows.
- Server never holds wallet keys or signs transactions.

## Cost and free-tier sustainability

- Vercel serverless functions: additive route `app/api/procurement/[...path]` and static `/orbit` page; no cron jobs or background workers added. Cold start OK; per-request DB pool `max:4`, connection timeout 5s.
- Supabase free tier: procurement tables are additive, indexed by org/date; no large raw response storage (only digests + ≤2 KiB redacted excerpts). Evidence retention: order/attempt/outcome/audit rows retained with order; no automatic purge implemented. For long-running deployment recommend periodic archive/pruning of old `procurement_audit`/excerpts per owner retention policy (not automated in Phase II).
- Stellar RPC: read-only retrieval only on evidence submission; retry 3× with short backoff; no polling loop. Testnet RPC public endpoint; mainnet not configured.
- Agent402: free discovery only with 60s in-process cache and 8s timeout; no paid requests; possible 429/503 handled. In serverless, cache is per-instance (not shared), acceptable for low volume; repeated cold starts could hit rate limits and degrade with warnings.
- No paid infrastructure, no new npm dependencies, no paid Agent402 credits.
- Operating cost of the Phase II feature on existing tiers: $0 incremental infra within Vercel/Supabase free tier limits for expected low volume; database storage proportional to orders/audit rows.

## Monitoring / error reporting / recovery

- Existing `/api/v1/health` remains the production health endpoint. Procurement has no separate public health endpoint (auth required endpoints return 503 when DB missing). Optional future improvement: add authenticated readiness or extend monitoring without changing legacy contract.
- Errors: production responses hide internal details (`procurement service error` + status); audit table records authorization, transitions, settlement mismatches/reuse rejections, outcomes, merchant attestation and savings observations. Application logs are standard Next/Vercel logs; no PII/tokens logged by procurement code.
- Recovery procedure: DB outage → restore DB, retry client requests; Ambiguous settlement (202) → retry evidence POST same tx/attempt (idempotent); RPC mismatch → inspect on explorer, order already failed with reservation released; changed terms (409) → cancel/reconcile manually and create new order/re-approval (no mutation endpoint; operator may audit DB); discovery outage → use cached/operator offers.
- Backup: rely on existing Supabase backup/PITR tier; migrations are additive/idempotent (`003.sql`, `004.sql`) and applied by `migrate.mjs`.

## Deployment and rollback procedure (for owner after approval)

1. Owner approval for merge/deploy (and decision whether `/` keeps legacy OrbitLens default behind an env flag).
2. Run `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:orbit`, `npm run test:orbit:browser`, `node app-test.mjs`, `node browser-test.mjs`, `node collector-test.mjs`, `node submission/verify.mjs`.
3. Apply migrations in maintenance window (`node migrate.mjs` with production `DATABASE_URL`); additive only, re-runnable. Verify legacy counts via submission verify and `/api/v1/health`.
4. Provision actors (`scripts/orbit-provision.mjs`) with unique random tokens; seed offers only from operator data. Never reuse collector tokens.
5. Deploy branch; smoke-check `/`, `/orbit`, `/api/v1/health`, `/api/procurement/whoami` (401 unauth), legacy `/explorer`.
6. Rollback: revert deployment to previous production commit `7c1ce0e`; procurement routes/UI disappear (`app/orbit`, `app/api/procurement`, `/` branch in `app/[[...slug]]/page.tsx`/`app/session.tsx`). Leave `orbit.procurement_*` tables dormant (additive, no legacy query references); optionally archive/drop only after confirmation no audit data needed. Legacy collector and evidence unaffected by rollback.
