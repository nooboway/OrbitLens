# Phase III release assessment
PARTIALLY COMPLETE. Next.js App Router, React, TypeScript, Tailwind, Geist, Recharts, Zod, node-postgres and official Stellar protocol SDKs. Custom UI components implement the visual system. SQLite remains available through npm run collector. The [earlier assessment](phase-ii.md) documents that edition.

## Verification matrix
| Requirement | Evidence and outcome |
|---|---|
| Preserve baseline | Git tag phase-ii-preserved. Eleven original tests and both offline Chrome widths passed before migration. |
| Exact matching and allocation | core.ts shares assess across adapters. tests.mjs and phase2-test.mjs cover precision, conflicts, overlapping claims and unknown outcomes. Batch allocation is deterministic-test coverage only. |
| Chronology | migration-test.mjs checks all ten offsets. app-test.mjs checks the clock warning and event inspector on a dedicated trace route. |
| PostgreSQL | migrations/001.sql and postgres.mjs. Two PGlite imports compare every JSON field, including original times, XDR, attribution and integrity. Fifteen traces, ten allocations and fifteen initial assessments. |
| Authenticated API | collector-test.mjs starts production Next.js and local PostgreSQL via PGlite TCP. An independent SDK process writes an observation. Concurrent identical requests return 201 and 200. Anonymous private reads fail. Reviewed public records stay separate. |
| Quality | Fourteen Node tests passed. Production build and typecheck passed. Biome lint completed with one warning and informational diagnostics. npm reported seven dependency advisories during installation. Review before public rollout. |
| UI | app-test.mjs tested landing, analytics, filters, payments, evidence expansion, empty results, developers, playground and reconciliation at 1280 and 390 px. browser-test.mjs checks the original archive. |
| Genuine checkout | Both CLI payments matched via independent RPC. MPP ledger 6275297 and x402 ledger 6275300. Both clients validated forecast JSON. See cli-evidence.json. |
| Remaining | Supabase and Vercel deployment unverified. Native stellar orbitlens dispatch blocked by Windows Application Control. No independently verified delivery, merchant telemetry role or cryptographic request binding. No new external MPP feed. |

## Timing investigation
The recorded client request times follow ledger close by 92.866 to 110.429 seconds. Horizon returned 2026-12-15T22:46:18Z for the sampled ledger, equal to the decoded SDK value. The independent HTTP Date header was 05:43:18 GMT on December 16 while local UTC read 05:45:12.404. This is consistent with local clock skew. HTTP date precision, transit time and historical clock state prevent proving the offset at capture. Original times are preserved. Payment DNA separates ledger evidence from client observation order. No cross-clock latency is calculated. New PostgreSQL rows record ingestion time separately. SDK elapsedMs uses the emitter's monotonic clock.

## Deployment
Use an authorized Supabase project. Set DATABASE_URL to its TLS PostgreSQL connection string with certificate validation. Run migrations as the schema owner using a direct or session connection. The private orbit schema enables RLS with no anonymous policies. Server queries require a trusted owner connection and enforce source scope. Keep this credential server-side. Use a compatible pooled connection for Vercel and check provider connection limits.

1. Run npm ci and npm run build. Set ORBIT_SOURCE to private-example or another private- prefixed lowercase slug. Set ORBIT_SOURCE_TOKEN to a fresh random 32-byte hex value. Run node migrate.mjs with these variables and DATABASE_URL exported. Rerun to rotate the source credential. The import processes the reviewed archive and separate external snapshot. SQLite private data and credentials remain local.
2. Configure the Vercel project root at this repository, Node 24, Next.js preset, DATABASE_URL server secret and the included vercel.json. Deploy only with owner authorization. The frontend uses a reviewed snapshot. New private activity is available by authenticated API and CLI. No signing credentials belong on Vercel.
3. Check GET /api/v1/health for postgres mode and /api/v1/public for the archive. Without DATABASE_URL the public app operates in archive mode. Set ORBIT_URL and ORBIT_TOKEN in a separate Node buyer process. POST /api/v1/events with bearer authentication, then GET /api/v1/traces/UUID. Check denial without credentials. GET traces or payments uses zero-based page with 50 records. GET analytics groups source assessments. GET evidence/UUID and POST reconcile/UUID operate on a source-owned trace. Ingestion is capped at 8192 bytes and private access at 300 requests per source per minute. Writes serialize for allocation correctness. Load testing and managed service failover remain open.
4. Confirm public links and responsive workflows on the deployed URL. Official DoraHacks rules remained inaccessible. Verify eligibility and submission fields manually before publication.

## Controlled checkout
Use separate testnet payer and recipient accounts and the demo merchant. Set DEMO_SPONSOR and DEMO_RECIPIENT in the merchant process and run node examples/merchant.mjs. Set DEMO_PAYER and the approved DEMO_RECIPIENT in the buyer. Prices and maximums below use stroops. Commands authorize one payment each.

```sh
node cli.mjs pay http://127.0.0.1:4319/mpp/forecast --protocol mpp --max 20000 --approve
node cli.mjs pay http://127.0.0.1:4319/x402/forecast --protocol x402 --max 30000 --approve
node cli.mjs trace TRACE_UUID
node cli.mjs verify TRANSACTION_HASH
```

Set ORBIT_URL and ORBIT_TOKEN for hosted trace reads. Without ORBIT_URL the CLI uses local SQLite. To reproduce the disposable test, set ORBIT_DEMO_CASE=cli and run node live-run.mjs --authorize-disposable-testnet. This funds three temporary accounts and executes both checkouts. Inspect the receipt before considering another attempt after any uncertain outcome. The SDK only retries telemetry. Both executable names share cli.mjs.

## Scope and review
The working product connects two real payment rails to transfer verification and application-level validation. The independent merchant operates without OrbitLens. Controlled outcomes demonstrate the diagnostic distinction and cannot measure market adoption. The external Agent402 snapshot confirms public transaction execution only. The hosted collector needs real deployment validation before submission. The public UI uses the fixed archive, with private investigation through API or CLI. The local PostgreSQL test engine does not establish Supabase pooler, RLS role or production concurrency behavior.
