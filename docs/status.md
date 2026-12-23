# Engineering history

For current results see [final acceptance](../submission/FINAL-ACCEPTANCE.md). Earlier entries below describe their original checkpoints.

# Phase IV acceptance · PARTIALLY COMPLETE

The public demo requires no database. The browser reads 15 original records and two CLI records. The legacy offline page and /api/v1/public retain the original 15-record projection. Combined historical totals are 17 attempts, 12 unique matched transactions (six per protocol), 240,000 stroops, six validated, four invalid, two unknown deliveries after settlement and five challenges without receipts. The external Agent402 transaction is separately reported on mainnet. Its protocol attribution comes from the provider.

## Connected acceptance
Native Ubuntu PostgreSQL 16.15 on loopback accepted two migrations and imports. The independent buyer submitted both real observations to the production Next.js server. Chromium exercised authorization, refresh, source-specific metrics, discrepancy drill-down and logout at 1280 and 390 pixels. These records are separate from the public archive.

| Controlled testnet purchase | Ledger | Transaction |
|---|---|---|
| MPP invalid response | 6276636 | 31d3ae1b7693c60f5d056ba1ca8206d91e7a8d2f2500db15e6d3ca1dba816d60 |
| x402 validated response | 6276640 | d6eb5ba2e235beab65c5cca70e3ae41cbec2e590b3790e47d194627620162ee6 |

Windows Time was stopped. Horizon HTTP Date was 07:36:41 UTC on 16 December while the host reported 07:38:35.338. The 114-second difference is consistent with earlier skew. Ledger closes preceded recorded client requests by 104.853 and 98.345 seconds. Original observations are unchanged. No cross-system latency is inferred.

## Access and reproducibility
Connect from Explorer, Payments or Reconciliation using the source bearer token. The token grants ingestion and read access. Keep it private and use HTTPS outside loopback. The React session keeps it in memory, clears on sign-out, full reload or 15 minutes after connection or refresh, and marks snapshots stale after one minute. The URL contains only the trace identifier. Reconnect after opening a private URL directly. Server routes resolve the credential digest to one source. Rotate via the migration command to revoke future access. A previously loaded snapshot can remain visible until refresh or expiry. The workspace loads up to 100 pages of 50 records and reports an error above that bound. Playground and landing previews always use historical data.

For a dedicated empty private source set ORBIT_URL and ORBIT_TOKEN in the buyer, set ORBIT_DEMO_CASE=connected and run node examples/transport-demo.mjs --authorize-disposable-testnet only with authorization. This spends 0.005 test XLM plus fees between ephemeral testnet accounts. Then run node connected-test.mjs with the same origin and token. It expects exactly those two traces. Check the existing receipts before any retry.

## Release review
The audit initially listed seven entries. Overrides update axios 1.15.0 to 1.22.0 and ws 8.20.1 to 8.23.2. This cleared those runtime findings and the viem 2.51.0 transitive finding. Four remain. Runtime toml 3.0.0 has high-severity parsing advisories. The application does not accept TOML or resolve arbitrary federation domains. Stellar SDK 15.1.0 and @stellar/mpp 0.7.1 inherit high severity. The proposed SDK 17 major change breaks the MPP peer contract. Runtime mppx 0.6.31 has moderate gas-related advisories involving access lists and padding. Checkout is restricted to the controlled Stellar merchant. No compatible automated fix was available. Reassess upstream upgrades before exposing additional payment paths.

Supabase and Vercel verification require an authorized target, PostgreSQL URL, Vercel project access and explicit deployment permission. No paid infrastructure was provisioned. The official DoraHacks detail, ideas and rules pages remained inaccessible. Confirm eligibility, residency, team status, deadline/timezone, submission fields, repository and license, AI assistance, development window, deployment, testnet evidence, demo and judging rules with the organizer.

## Deployment
Use an authorized Supabase project. Set DATABASE_URL to its TLS PostgreSQL connection string with certificate validation. Run migrations as the schema owner using a direct or session connection. The private orbit schema enables RLS with no anonymous policies. Server queries require a trusted owner connection and enforce source scope. Keep this credential server-side. Use a compatible pooled connection for Vercel and check provider connection limits.

1. Run npm ci and npm run build. Set ORBIT_SOURCE to private-example or another private- prefixed lowercase slug. Set ORBIT_SOURCE_TOKEN to a fresh random 32-byte hex value. Run node migrate.mjs with these variables and DATABASE_URL exported. Rerun to rotate the source credential. The import processes the reviewed archive and separate external snapshot. SQLite private data and credentials remain local.
2. Configure the Vercel project root at this repository, Node 24, Next.js preset, DATABASE_URL server secret and the included vercel.json. Deploy only with owner authorization. The frontend uses a reviewed snapshot. Private activity is available through the authenticated workspace, API and CLI. No signing credentials belong on Vercel.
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
The working product connects two real payment rails to transfer verification and application-level validation. The independent merchant operates without OrbitLens. Controlled outcomes demonstrate the diagnostic distinction and cannot measure market adoption. The external Agent402 snapshot confirms public transaction execution only. The hosted collector needs real deployment validation before submission. The archive remains immutable during private investigations. The local PostgreSQL test engine does not establish Supabase pooler, RLS role or production concurrency behavior.

## Clean release checks
A fresh Git archive passed npm ci, npm run build, npm run typecheck, npm run lint (informational diagnostics only), all 15 tests and both archival and Next.js browser suites. The separate instance on port 3315 retrieved both private purchases from the same native cluster. The collector regression also passed on PGlite. No production access was available. The reviewed evidence files match phase-iii-preserved byte for byte.

Ubuntu WSL discovered the executable via Stellar CLI 30.1.0 plugin ls and successfully invoked stellar orbitlens doctor with Node 22.22.1. Use Node 24 for normal setup. With cli.mjs executable and linked as stellar-orbitlens on PATH, the standalone argument syntax carries over. Native pay, trace and verify dispatch remain untested.

The original Git checkpoint is b809dc0. The verified application changes are in 66197bb. See the MIT license and package-lock.json for dependency sources. SDK implementations are package dependencies under their respective licenses.

## Production evidence inventory

The consolidated inventory is evidence-manifest.json. The Phase IV snapshots were recovered from the original local PostgreSQL database. The two controlled test records are documented separately from the historical demonstration. The migration imports the 15 records in public/evidence.json and the separate Agent402 snapshot. The two CLI records and the two Phase IV records are release evidence and are outside the PostgreSQL import.

## Release preflight from aca4bb9

Verified the private GitHub main ref against aca4bb9bdb8bac681286c41041ed6eb65b121523. git fsck --full reported no errors. A filename and pattern review of 112 historical blobs flagged environment templates, a loopback test fixture and the schema migration. No live credential or database dump was identified. This review cannot rule out every possible secret format.

Local Node 24 checks passed with npm run build and npm test (15 passed, zero skipped). npm audit reported three high and one moderate findings, zero critical. The proposed Stellar SDK 17.5.0 change crosses major versions and npm offered no fix for @stellar/mpp or mppx. Retest both payment flows before accepting a major upgrade.

Production uses npm ci and npm run build. Configure DATABASE_URL server-side only after confirming the target database and cost. Keep migration and client tokens out of the build. These checks add no hosted acceptance records.

## Hosted release on 2026-12-16

The production site is https://orbitlens-gamma.vercel.app. The new Supabase project in us-east-1 uses verified TLS on the session pooler for node migrate.mjs and the transaction pooler for the Vercel app. The dedicated runtime login has schema usage and table-specific grants. ORBIT_CA_BASE64 supplies the Supabase CLI production CA certificates to pg. The runtime DATABASE_URL omits sslmode so the driver retains the explicit CA. Both variables are sensitive in Vercel. Migration and test source credentials remain local under Windows user encryption. Signing keys stayed with the disposable testnet clients.

Two migration passes returned identical counts of 3 sources, 15 traces, 48 events, 10 ledger entries, 10 allocations, 15 history rows and one external record. The original archive, CLI and Phase IV files are unchanged from aca4bb9. The hosted source added two private traces, eight events and two allocations. Concurrent duplicate event submissions returned HTTP 200 and added false. Both snapshots stayed identical.

See hosted-evidence.json for the complete controlled testnet records. The x402 payment matched 30000 stroops and the client validated the response. MPP matched 20000 stroops and the client rejected the deliberately invalid response. Both classifications are receipt reported. Client timestamps run ahead of the hosted retrieval clock. Do not infer latency from those clocks.

Vercel initially targeted production on project initialization. Both unintended builds were removed before production variables were configured. The first connected release passed private investigation at 1280 and 390 pixels. Its root served the offline archive. Excluding public/index.html from the Vercel upload restored the Next.js landing page in preview. The offline copy remains in Git.

For repeat checks set ORBIT_URL to the production origin and run node hosted-test.mjs. For the two-record private source also supply ORBIT_TOKEN locally and run node connected-test.mjs. These checks initiate no payments.

Production deployment dpl_BaxjCPLTvx2qXEynV5EtHeoSz1er passed both browser suites at 1280 and 390 pixels. The second deployment retrieved the same two private records without repeating the payments. The public API matched the original archive and anonymous private trace access returned 401.

## Design review branch

Baseline e62fac2 remains on main. Preview https://orbitlens-o43e0dk44-nooboway.vercel.app awaits owner review. Production was not promoted. The homepage replays the recorded MPP purchase at ledger 6270219. The service and client observations are illustrative steps in evidence order, not elapsed time.

The old landing page hid the strongest example behind a secondary link. Eleven table columns obscured outcomes on mobile. The revision pairs settlement and delivery, groups exceptions by reason and puts the complete testnet buyer behind disclosure. Source Serif 4 distinguishes the primary question from the compact IBM Plex Sans workspace.

Public reference review informed the choices. Linear and Vercel show how to move from a short introduction to actual work. Stripe pairs concrete product examples with integration paths. Sentry and Datadog connect issues to filtered investigation. Grafana Tempo informed the span sequence, with timing intentionally omitted because the clocks disagree.

Run npm run build, npm run typecheck, npm run lint and npm test. The release build and typecheck passed. Lint exited successfully with 12 CSS warnings and 22 informational diagnostics. All 15 tests passed. node app-test.mjs, node browser-test.mjs and node connected-test.mjs passed at 1280 and 390 pixels against the corresponding local views. Use a trusted loopback server on port 3483 and run node design-test.mjs for keyboard replay, evidence navigation, copy, mainnet reset and a fixture-only refresh from one record to two. No payments were made.

Browser captures of the local production build covered eleven views at 1440, 1280, 1024, 768 and 390 pixels with no measured document overflow. The 32 sampled CSS foreground and background combinations on public pages had a minimum contrast ratio of 5.64 to 1. This is not an accessibility certification. Vercel preview checks confirmed the new home, PostgreSQL health and the complete client example. The full connected browser suite ran locally using the existing private source. No API or historical evidence files changed.

## Final promotion candidate df47b93

Reproduce using Node 24 with npm ci, npm run lint, npm run typecheck, npm test, npm run build, node submission/verify.mjs --live, node app-test.mjs, node browser-test.mjs, node collector-test.mjs and node sprint-accept.mjs. Start the built server and set ORBIT_URL to its origin for node submission/public-check.mjs. Run node connected-test.mjs only with an authorized source. The release checks allowed 45 seconds for private page navigation. [Results and limitations](../submission/FINAL-ACCEPTANCE.md) include the separate hosted migration replay. No additional signing was performed.

## Production health monitoring 2026-12-23

Monitoring change 52f7fb5 added a bounded read-only PostgreSQL health probe (`SELECT 1 FROM orbit.sources LIMIT 1`) to `GET /api/v1/health`, no-store response headers and a GitHub Actions workflow that runs every eight hours (`0 */8 * * *`) and on manual dispatch. The endpoint returns HTTP 200 with `status=ok`, `mode=postgres`, `database=connected` when PostgreSQL answers, HTTP 503 with no credential or connection details when it fails or exceeds 4.5 seconds, and retains archive mode only when `DATABASE_URL` is unset; the workflow rejects archive mode because database connectivity is not verified. See docs/health-monitoring.md.

Reproducible local checks with Node 24: npm ci, npm run lint, npm run typecheck, npm run build and npm test passed (19 passed, 0 failed). scripts/check-health.mjs passed healthy 200, archive-mode rejection, 503 failure with two bounded attempts, transient 503 recovery on retry, timeout failure and cacheable-response rejection. Local built server checks returned 200 `{status:"ok",mode:"postgres",database:"connected"}` against PGlite with no-store headers, 503 `{status:"error",mode:"postgres",database:"unavailable"}` without leaking credentials against an unreachable database and a blackhole TCP endpoint (4.54 second timeout), and preserved archive mode without `DATABASE_URL`.

Vercel production deployment dpl_767pF4bFMhkJufjCtaboZpPQQ731 (https://orbitlens-hhc43cum1-nooboway.vercel.app) was promoted to https://orbitlens-gamma.vercel.app. The live endpoint returned HTTP 200 with the postgres/database connected body and cache-control `no-store, no-cache, must-revalidate, max-age=0`. Manual GitHub Actions run https://github.com/nooboway/OrbitLens/actions/runs/51342904717 passed against production. Supabase documents that Free Plan projects with low activity over a 7-day period may be paused and that Pro guarantees no inactivity pause; this monitoring adds three read-only queries per day and does not guarantee pause prevention or introduce paid services. Recovery uses the Supabase dashboard restore action followed by a manual workflow rerun.
