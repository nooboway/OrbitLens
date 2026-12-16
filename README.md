# OrbitLens
Observability infrastructure for Stellar’s machine economy.

**The payment succeeded. Did the purchase?**

An agent pays for a weather forecast. Stellar confirms the transfer. The response fails the buyer’s validation. [Inspect that purchase in Payment DNA](https://orbitlens-gamma.vercel.app/playground/2cfd9c64-5482-4107-baad-6d7335532455) without an account, wallet or new payment.

[Live app](https://orbitlens-gamma.vercel.app) · [About](https://orbitlens-gamma.vercel.app/about) · [Developer guide](https://orbitlens-gamma.vercel.app/developers) · [Submission materials](submission/README.md)

## Follow a purchase

OrbitLens combines the Agent Payments Dashboard and Checkout for the CLI ideas from Stellar Hacks: Full Orbit. A Node SDK records requests, challenges, receipts and delivery observations for x402 Exact and MPP Charge. The controlled CLI can execute testnet purchases. Explorer shows outcomes across a source. Reconciliation groups exceptions for investigation.

Payment DNA asks three questions. Did a specific Stellar transfer match the amount, asset and recipient? What evidence connects the receipt to the request? Did the client validate the resource? Only the first question can be checked independently on-chain.

![Payment, observation, verification and investigation flow](submission/ARCHITECTURE.svg)

## Run locally

Use Node 24 and npm 11. No database or credentials are required for the historical workspace.

```sh
git clone https://github.com/nooboway/OrbitLens.git
cd OrbitLens
npm ci
npm run build
npm start
```

Open [localhost](http://localhost:3000). Choose **Explore a real payment** and expand **Transfer event and XDR**. Compare [MPP with invalid delivery](https://stellar.expert/explorer/testnet/tx/763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc) and [x402 with validated delivery](https://stellar.expert/explorer/testnet/tx/c3e8b3a97a99c4d943c72c480588fa0e36419eb6ec3f81c07dfe2a1173e6a7ac).

Run `npm test` and `node submission/verify.mjs` for the assessment tests and archive checks. Add `--live` to the latter for testnet RPC lookups while records are retained.

## Connect an existing Node buyer

From the built checkout, run `npm pack`. Install the resulting tarball in the buyer using `npm install /path/to/orbitlens-1.0.0.tgz`. Configure ORBIT_URL and ORBIT_TOKEN on the buyer server.

```js
import { observer } from "orbitlens"
const trace = crypto.randomUUID()
const emit = observer(trace, "x402", { onError: console.warn })
await emit({ kind: "request", resource: "/forecast" })
```

Reuse that emitter throughout the purchase. The [complete client](examples/client.mjs) handles both rails. See [configuration and investigation](submission/INTEGRATION.md) and [architecture](docs/architecture.md).

## Scope

The public historical view includes 15 original interactions plus two CLI checkouts. Two local and two hosted acceptance traces are separate [evidence sets](submission/EVIDENCE.md). All 21 are controlled testnet interactions. The external mainnet snapshot is limited and excluded. Delivery and protocol observations rely on clients. Clock differences prevent reliable latency inference. No unrestricted checkout, MPP Sessions or mainnet signing.

[MIT](LICENSE) · [Third-party notices](submission/NOTICES.md) · [Dependency review](submission/DEPENDENCIES.md)


## Hardening preview

Use [the sprint walkthrough](submission/PRODUCT-DEMO.md#two-responses-one-failed-validation) for the new views. In Explorer choose Mainnet for a manual Agent402 wallet snapshot. Testnet remains the default. Run `node external-index.mjs` from the repository root to refresh locally before rebuilding. Leave the previous snapshot in place on failure.

After the production build, `node sprint-accept.mjs` replays two separately archived testnet checkouts against temporary local PostgreSQL-compatible storage and Next.js. It needs Chrome, free loopback ports 3498 and 55447 and access to Stellar for ledger lookup. Replay never signs or pays. See [checkout policy and merchant setup](submission/INTEGRATION.md#approved-testnet-checkout). The stable site and historical totals predate this branch.
