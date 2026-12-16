# From checkout to investigation

Use the README build steps. The installed package exports observer from instrument.mjs and types from dist/sdk.d.ts. The buyer is responsible for payment execution. OrbitLens receives only selected observations. Use a fresh trace per purchase. Each emitted event gets a UUID retained across a retry. Check the returned ok flag. A failed telemetry call must never trigger a second purchase.

[Complete buyer](../examples/client.mjs) and [controlled service](../examples/merchant.mjs) run with [the test harness](../examples/transport-demo.mjs). The client emits the request, checks the 402 challenge with checkTerms, then emits the asset, recipient and atomic amount. MPP uses createCredential and Receipt.fromResponse. x402 Exact uses createPaymentPayload and decodePaymentResponseHeader. On success, the client emits the transaction hash and validates that the forecast has a numeric temperature and unit C. The printed trace opens under /payments/UUID after connecting. Never submit signing keys, authorization headers or response bodies.

## Connected setup

Use a dedicated PostgreSQL database with verified TLS. Use a direct or session connection as schema owner for migrations. Build first, then export DATABASE_URL, ORBIT_SOURCE (for example private-demo) and ORBIT_SOURCE_TOKEN (32 random bytes encoded as hex) in a secure shell. Run `node migrate.mjs`. This imports the original 15 traces plus a separate external snapshot and sets the source digest. Changing the token rotates access. Never run this against the competition deployment. For a local development database the schema owner can run the app. For hosted use provision a restricted login with schema usage, RLS policies and only required table privileges. See [release operations](../docs/status.md).

For serverless runtime use a transaction pooler and a limited role. When using ORBIT_CA_BASE64 provide the trusted PostgreSQL CA bundle as base64 and omit sslmode in the runtime URL. Keep DATABASE_URL and ORBIT_CA_BASE64 server-only. Use the project root on Vercel with Node 24 and vercel.json. Verify /api/v1/health reports postgres. Use a preview before promotion. Never deploy operator or buyer secrets to the web app.

On the buyer, ORBIT_URL is the collector origin and ORBIT_TOKEN is the assigned source secret. Enter the same token in Explorer and connect. Use Refresh to see new traces. The token grants ingestion and reading, so share only with authorized operators. Sign out afterwards.

## CLI

Run `node cli.mjs doctor`. With the buyer configuration use `node cli.mjs trace UUID` to inspect a hosted purchase. Without ORBIT_URL it reads local SQLite. Use `node cli.mjs verify HASH` to query testnet RPC into the local store. The CLI never signs on mainnet. For local checkout use only the service, disposable accounts and commands in the [developer guide](https://orbitlens-gamma.vercel.app/developers). Payment needs explicit approval, a maximum in stroops and the configured payer and recipient. No purchase is necessary to judge the archive.

The package also installs stellar-orbitlens. With a compatible Stellar CLI and that executable on PATH use `stellar orbitlens doctor`, `stellar orbitlens trace UUID` or `stellar orbitlens verify HASH`. Native platform results are recorded in [acceptance](FINAL-ACCEPTANCE.md).


## Approved testnet checkout

Build first. Supply DEMO_PAYER privately to the buyer process only, using a disposable testnet account. Configure ORBIT_URL and ORBIT_TOKEN for a buyer collector you control. Review the exact merchant URL, recipient and cap in policy.json before running `node cli.mjs pay https://merchant.example/weather --policy policy.json --approve`. Replace both URL occurrences and the example recipient with your own authorized values.

```json
{
  "url": "https://merchant.example/weather",
  "network": "stellar:testnet",
  "protocol": "x402",
  "asset": "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  "recipient": "REPLACE_WITH_TESTNET_G_ACCOUNT",
  "max": "24000",
  "validation": "forecast"
}
```

The cap is a string in stroops per execution. Supported choices are x402 v2 Exact and mpp Stellar Charge, native test XLM, one challenge, simple paths, HTTPS or HTTP on 127.0.0.1. No redirects, query strings or fragments. Forecast checks temperature and unit C, json checks parseability, none skips validation. The CLI reports a receipt and trace. Inspect the collector for ledger status before contemplating a retry. Observer errors never start another checkout.

## Merchant evidence architecture

Run the updated migration on an isolated database. Register two distinct source names and independent random tokens with separate migration runs. Reserve private-seller- names for merchants. Set the collector's ORBIT_MERCHANT_PAIRS to `{"private-seller-demo":"private-buyer"}`. A restricted runtime also needs SELECT and INSERT grants and matching row policies on orbit.responses before activation. Keep the mapping unset on unmigrated deployments.

The buyer sends request, terms, receipt and optional validation to /api/v1/events. The paid request carries Orbit-Trace-ID, a correlation UUID with no authorization power. The merchant passes the UUID, protocol and merchant-only token to merchantObserver and posts its own path, transaction and response proof to /api/v1/merchant. Set ORBIT_URL and ORBIT_MERCHANT_TOKEN on the merchant process. See examples/merchant.mjs for DEMO_PORT and DEMO_RESOURCE configuration.

The collector associates a paired source with the same trace, protocol, resource and transaction. Missing claims stay unresolved. Contradictory associations prevent comparison. With a single buyer delivery proof, compare SHA-256 of decoded body bytes, byte length and normalized media category. No JSON canonicalization is performed. Whitespace can change a digest and low-entropy content may be guessable. Separate tokens establish source attribution within the collector. Both processes here shared an operator. Agreement cannot establish receipt by an end user, merchant identity outside that trust boundary, usefulness or truth. Legacy client-only events remain valid.
