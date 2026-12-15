# Engineering status
**PARTIALLY COMPLETE** · Local quality review and submission preparation · 2026-12-15

## Demonstrated
The historical HTTP dataset contains seven attempts, four distinct settled purchases of 10,000 atomic native test XLM units apiece, two validated forecasts and two invalid forecasts. Three genuine unpaid challenges include the challenge from a Windows process-exit failure. The demo now exits naturally. Earlier in-process experiments are excluded from the published manifest.

| Rail | Delivery | Ledger | Transaction |
|---|---|---:|---|
| MPP Charge | Validated | 6270216 | ca8294804b74c5280e4bf4103f82f08204ed33f0b6f54ffe6adf9c3161fef84e |
| MPP Charge | Invalid | 6270219 | 763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc |
| x402 exact | Validated | 6270225 | c3e8b3a97a99c4d943c72c480588fa0e36419eb6ec3f81c07dfe2a1173e6a7ac |
| x402 exact | Invalid | 6270230 | ff2eba47c75cdff42bcc140d93da8c609db0336e1ed78188223f02b1444fb6ee |

## Checkpoints
A and B: Both independent Node clients used official SDKs, accepted bounded testnet challenges and obtained receipts. A separate testnet RPC lookup matched asset, amount and recipient for each transaction.
C: Every rail has both delivery outcomes and an unpaid case. Authenticated client assertions support protocol and delivery labels. Cryptographic trace binding remains unavailable.
D: Separate merchant and buyer processes communicate over loopback HTTP. Only the buyer imports the standalone instrumentation interface. Merchant-side evidence ingestion as a separate role remains open.
E: The historical explorer supports credential-free offline inspection. Playwright exercised discrepancy filtering and expansion at widths 1280 and 390. Public deployment and independent user validation remain open.
F: The submission draft limits all quantitative claims to the captured local observations.

## Validation commands
- npm run build — strict TypeScript compiled collector, evidence model and RPC verifier.
- node live-run.mjs --authorize-disposable-testnet — successful full HTTP run after correcting early Windows process exit on challenge-only paths.
- node capture.mjs --refresh — retrieved known receipts again and preserved transfer XDR, payer, ledger, close time and retrieval timestamp.
- node browser-test.mjs — passed both responsive investigation workflows.
- npm test — checks event validation, idempotency, conflict handling, source boundaries, precision and archive evidence. Seven tests passed, including offline decoding of the archived transfer XDR for both protocols.

## Remaining engineering work
Prioritize stronger protocol-to-trace correlation and durable multi-source ownership before exposing a hosted ingestion endpoint. The local verifier supports contract transfer events. Multiple transfers remain unallocated. Ledger success alone cannot identify the protocol, and a matching receipt could be attributed to the wrong request by a faulty client. Resource validation is performed by the client. The collector has a 200-record read cap and one configured source. Persistent distributed merchant replay protection, PostgreSQL deployment, native Stellar CLI integration and external indexing remain open.

## Release dependencies
A public repository and deployment need an authorized destination. Competition rules returned a human-verification page (HTTP 405). An owner should confirm eligibility and rules in DoraHacks before submission. No submission or publication has occurred. The implementation uses native Node HTTP, SQLite, a static archive, npm and Node's test runner in place of the preferred Next.js/Supabase/pnpm stack.



