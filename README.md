# OrbitLens
The machine economy, in focus.

An agent can pay for a forecast and receive unusable JSON. OrbitLens connects client observations from x402 Exact and MPP Charge to independently retrieved Stellar transfer events. Payment DNA explains the financial match, reported protocol evidence and observed delivery separately.

[Live OrbitLens](https://orbitlens-gamma.vercel.app) · [Release checks](docs/status.md) · [Evidence inventory](docs/evidence-manifest.json)

The public explorer covers historical examples. Connect with a private source token to investigate hosted activity. The two hosted acceptance payments are separate from the historical totals. The [offline edition](public/index.html) is distributed in Git only.

## Run the application
Use Node 24 and npm. From the repository root run:

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000 and choose Inspect a payment discrepancy. The Next.js historical view combines the [15 original interactions](public/evidence.json) and [two CLI checkouts](docs/cli-evidence.json). Of 12 matched payments, six passed client validation, four failed and two lack delivery observations. The [standalone offline edition](public/index.html) preserves the original 15 interactions only.

For connected mode, configure [PostgreSQL and a private source](docs/status.md). Open Explorer, enter the source token and select Connect. Refresh reads the current source from the API. Select a trace to compare reported terms with independent settlement evidence. Sign out to clear the workspace. The two modes have separate totals.

## Instrument a Node application
Build and run npm pack, then install the generated tarball in the buyer project. Set ORBIT_URL to the collector origin and ORBIT_TOKEN to the assigned source credential. Keep tokens on the server.

```js
import { observer } from 'orbitlens'
const emit = observer(crypto.randomUUID(), 'mpp', { timeout: 3000, onError: console.warn })
await emit({kind:'request',resource:'/forecast'})
// Use the same emitter after the real payment call.
await emit({kind:'receipt',transaction:receipt.reference})
```

For x402 use protocol x402 and the settlement response transaction field. See [client](examples/client.mjs) and [merchant](examples/merchant.mjs). The SDK validates allowlisted events, returns an outcome and retries telemetry with the same event ID. It never resubmits a payment.

## CLI and tests
Run node cli.mjs doctor. Follow [deployment and checkout instructions](docs/status.md) to configure PostgreSQL, run controlled payments and inspect private traces. The local merchant accepts testnet XLM only. Keep credentials out of client bundles.

Run npm run lint, npm run typecheck, npm test, npm run build, node app-test.mjs, node collector-test.mjs and node browser-test.mjs. Browser tests use Chrome. See [the demonstration script](docs/submission.md) and [MIT license](LICENSE).
