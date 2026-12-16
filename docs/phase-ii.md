# Phase II acceptance and deployment

**PARTIALLY COMPLETE** · 15 December 2026. Controlled testnet demonstration with 15 attempts, 10 independently matched transactions, three merchant accounts and two protocols. Among settled purchases four passed client validation, four failed it and two have no observed delivery. Five challenge-only traces have unknown financial outcomes. These counts describe the archive only.

## Requirements and supporting evidence

| Capability | Assessment | Implementation and check |
|---|---|---|
| x402 exact and MPP Charge | Implemented and verified | examples/client.mjs and merchant.mjs ran as separate processes. Six additional transactions and four original receipts appear below. |
| Transfer verification and exact amounts | Implemented and verified | verify.ts checks the RPC hash and extracts contract event XDR. phase2-test.mjs decodes archived transfer amounts and recipients. tests.mjs covers i128 limits and unsafe JS integer precision. |
| Multiple transfers | Deterministically verified | core.ts allocates one exact asset, recipient and amount match by event coordinate. phase2-test.mjs exercises disjoint and overlapping claims, late terms and ambiguity. A live batch transaction remains untested. |
| Protocol correlation | Partial | MPP checks credential challenge ID, receipt status, method and available external ID. x402 checks resource URL, one accepted exact offer and response network and success. Only two new receipts record these checks. The merchant runs SDK verification. The collector trusts the authenticated client for that association. |
| Delivery and provenance | Implemented and verified for forecast schema | Client checks numeric temperature and Celsius unit. Unknown outcomes remain distinct. A valid schema cannot establish data accuracy. |
| Source ownership | Implemented and tested locally | core.ts migrates legacy SQLite events to version 1 with source foreign keys. api-test.mjs covers isolated reads, private writes, public projection, unauthorized requests, idempotency and conflicting retries. phase2-test.mjs checks rotation. |
| Payment DNA and reconciliation | Implemented and verified | index.html and browser-test.mjs exercise filtering, keyboard expansion, ledger reference, missing delivery and empty results at 390 and 1280 px. Screen reader and production load testing remain open. |
| External indexing | Partially implemented | external-index.mjs reads one explicitly published Agent402 canary per run and retains up to 30 hashes separately. Horizon verified transaction success. Provider protocol attribution remains an assertion. No comparable public MPP Charge receipt feed was established. |
| Reusable instrumentation and CLI | Implemented with limited native testing | instrument.mjs imports only Node crypto. The standalone merchant has no collector imports. The Windows launcher returned ledger 6270390 from a SQLite backup. Windows Application Control blocked the checksum-verified Stellar CLI v30.1.0 executable. Native discovery remains unverified. |
| Deployment | Prepared locally, external release pending authorization | vercel.json publishes the static public directory. No external service was provisioned. |
| Remaining scope | Not implemented or deferred | No general-purpose payment CLI, independent merchant telemetry role, signed trace attestation or distributed replay store. Public signing playground and enterprise infrastructure deferred. |

## Evidence interpretation

A matched transfer establishes agreement with reported terms. Association to the HTTP request is inferred from the receipt hash. A protocol report is an authenticated assertion. The installed mppx receipt has no mandatory challenge ID. MPP pull credentials permit a local challenge comparison. The x402 exact response does not establish a unique request binding. Earlier evidence retains its original scope. Financial conflicts, competing traces and duplicate candidates block allocation. A missing decoded event remains unknown. The client supplies delivery evidence independently of the settlement status. See [allocation rules](architecture.md).

## Operations

Node HTTP supports a small local collector. SQLite WAL provides transactional local persistence on a single host. npm pins the SDK peer versions. Static HTML allows credential-free inspection offline and a separate public deployment. The public artifact contains only explicitly reviewed traces plus a separate external snapshot. Keep the database and WAL files on a private persistent local volume. Use one collector process. Serverless ephemeral disks are unsuitable for ingestion.

1. Run npm ci, npm run build and npm test with Node 24. Run node browser-test.mjs with Chrome installed. The browser tests require the reviewed archive.
2. Set ORBIT_DB to an absolute persistent file path. Set ORBIT_SOURCE_TOKEN to a fresh random 32-byte hex credential through the host secret manager. Run node cli.mjs source-set merchant-a to create or rotate its credential. Supply the same value as ORBIT_TOKEN to the instrumented client. The collector optionally registers its own ORBIT_TOKEN as local at startup. Omit it when using only named sources. The database stores token digests. Restrict CLI and database access to the operator.
3. Start npm start on loopback. The private view requests the latest 200 traces using the source credential. For operator reads set ORBIT_SOURCE to merchant-a and run node cli.mjs trace UUID. Run node cli.mjs verify HASH for a read-only testnet lookup. A missing or expired RPC record cannot refresh archived evidence.
4. Run node cli.mjs backup NEWFILE before upgrades and regularly thereafter. Protect backups as private data. Restore to a fresh path with the collector stopped, set ORBIT_DB to that path, check the expected trace and restart. A backup and trace read were exercised locally.
5. For plugin use build first, then install the local package with npm install -g . on a permitted machine. Run stellar plugin ls and stellar orbitlens trace UUID. Both package executables reuse cli.mjs. Windows users can invoke bin/stellar-orbitlens.cmd trace UUID directly. [Stellar plugin convention](https://developers.stellar.org/docs/tools/cli/plugins)
6. For deployment, authorize a target project and upload only public/ to a static host or use the included Vercel configuration with Node 24. Check the online archive, JSON links, mobile layout and absence of operational routes after release. Confirm competition eligibility and rules separately. The official rules page previously required human verification.

## Reproduction and evidence

The live command was node live-run.mjs --authorize-disposable-testnet. A second run set ORBIT_DEMO_CASE to unobserved to omit delivery checks. The new records were captured in a separate database and imported under phase-two-demo for archive review. This label identifies a capture batch. The original source was local. Inspect [the full manifest](../public/evidence.json) for event bytes and retrieval times.

| Protocol | Delivery | Atomic XLM units | Ledger | Transaction |
|---|---|---:|---:|---|
| x402 | validated | 10000 | 6270225 | c3e8b3a97a99c4d943c72c480588fa0e36419eb6ec3f81c07dfe2a1173e6a7ac |
| mpp | invalid | 10000 | 6270219 | 763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc |
| x402 | invalid | 10000 | 6270230 | ff2eba47c75cdff42bcc140d93da8c609db0336e1ed78188223f02b1444fb6ee |
| mpp | validated | 10000 | 6270216 | ca8294804b74c5280e4bf4103f82f08204ed33f0b6f54ffe6adf9c3161fef84e |
| x402 | invalid | 30000 | 6270364 | c0fa1a157193eeb67597e5661ee6af507199b4cf91662677fa75c9f66963fb35 |
| mpp | unknown | 20000 | 6270387 | 25abca242b4103229f3cbe2e52f03140faa12b2c13345a593ad725468c1a8a37 |
| mpp | invalid | 20000 | 6270358 | da0925c29f18162b123d03142338780c1c102e2c77030f255e60f1b945941606 |
| x402 | unknown | 30000 | 6270390 | 664055d9eabf2d9ec50613b7d5a4631778c7edad78c95c95a866f239a7be1691 |
| x402 | validated | 30000 | 6270362 | 98380fb65dda18ccf8b5c1793a0e337ddd855675bb98bf22250f93c5962ae8d9 |
| mpp | validated | 20000 | 6270356 | 278af77f8d29a2dadf7c91a598c01de0d5176524ecbae2cc2956ec7646ae37ae |

Run node external-index.mjs for the read-only [Agent402 canary](https://agent402.tools/stellar). The importer depends on provider markup and stops on an unrecognized disclosure. [Separate snapshot](../public/external.json) records the public transaction and Horizon verification link. Ordinary Stellar transfers carry insufficient HTTP evidence to infer either protocol.
