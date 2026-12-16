# OrbitLens
The machine economy, in focus.

An agent can pay for a forecast and receive unusable JSON. OrbitLens connects client observations from x402 Exact and MPP Charge to independently retrieved Stellar transfer events. Payment DNA explains the financial match, reported protocol evidence and observed delivery separately.

## Run the application
Use Node 24 and npm. From the repository root run:

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000 and choose Inspect a payment discrepancy. The compiled public experience uses the [reviewed archive](public/evidence.json) without credentials. The original [offline edition](public/index.html) is also included. Ten purchases settled in the 15-trace archive. Four forecasts passed validation, four failed, and two lack delivery evidence. [Separate CLI verification](docs/cli-evidence.json) records two further testnet purchases.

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
