# Optional three-minute engineering tour

- **0–30 s** Open [the architecture](ARCHITECTURE.svg). Trace the payment outside OrbitLens. In examples/client.mjs compare MPP credential creation with x402 Exact payload signing. The merchant validates the payment.
- **30–55 s** Show observer in sdk.ts. A stable trace joins events. The same serialized event is retried on telemetry failure. Show the field restrictions in schema.ts.
- **55–90 s** In app/api/v1/[...path]/route.ts follow handle through bearer digest lookup, validation, put and receipt processing. Show migrations/001.sql and postgres.mjs transaction, refresh and history. Event identity prevents duplicate writes.
- **90–125 s** Follow retrieve in verify.ts from a transaction hash to Stellar RPC and decoded transfer coordinates. In core.ts compare assess and reconcile. Identify exact atomic amounts and the limits of client evidence.
- **125–155 s** Compare the public archive with docs/hosted-evidence.json. Explain the source token, private reads and refresh in app/session.tsx and app/workspace.tsx. Never display credentials.
- **155–180 s** Run npm test and node submission/verify.mjs after building. Show the counts and [four-dataset inventory](../docs/evidence-manifest.json). Explain RPC retention and the separate external snapshot.
