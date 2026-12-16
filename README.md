# OrbitLens
**The machine economy, in focus.** A Stellar transaction can settle while the API returns an unusable response. OrbitLens lets a developer investigate that discrepancy across an HTTP request, payment challenge, settlement receipt, independent ledger lookup and client-side resource check.

**Open [the historical explorer](public/index.html) in a browser.** The archive embeds real recorded testnet observations. No installation, network connection, API key or wallet is needed. Select **Reconciliation**, filter to x402 or MPP, and open an invalid forecast. The merchant charged 0.001, 0.002 or 0.003 test XLM and returned JSON missing the promised fields. The ledger and client tell different parts of the story. The raw records are in [evidence.json](public/evidence.json).

## Reproduce locally
Use Node 24.15 or compatible Node 24, with npm. From this directory run:
```sh
npm ci
npm run build
npm test
```
For a fresh local collector, put a random token of at least 32 characters in `.env` as ORBIT_TOKEN. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Run `npm start` and open http://127.0.0.1:4318. SQLite is created on first use. Choose Load private source with the configured token to see new observations. The default view is the reviewed archive. The historical explorer is separately available from public/index.html.

## Instrument an application
An independent Node application can copy [instrument.mjs](instrument.mjs) and set ORBIT_TOKEN in its environment. Use a random trace UUID per commercial interaction, label the protocol x402 or mpp, and emit only allowlisted fields. Example:
```js
import { observer } from './instrument.mjs'
const emit = observer(crypto.randomUUID(), 'x402')
await emit({kind:'request',resource:'/forecast'})
```
The [standalone client](examples/client.mjs) demonstrates challenge terms, a receipt and schema validation. The [merchant](examples/merchant.mjs) has no OrbitLens dependency. Its localhost endpoints implement official MPP Charge and x402 exact-scheme verification and settlement. Both are controlled examples with disposable credentials.

## Live testnet demonstration
This command creates three disposable Friendbot accounts and attempts two payments each of 0.002 and 0.003 test XLM, plus testnet fees. Run only with authorization. Leave ports 4318 and 4319 available. Keys live in process memory and child environments. The command starts and stops its own collector and merchant.
```sh
node live-run.mjs --authorize-disposable-testnet
```
The runner defaults to demo.sqlite. Set ORBIT_DB to demo.sqlite for subsequent CLI reads. A failed response can follow a successful settlement. Inspect recorded receipts before starting any new run. Use `node cli.mjs verify <hash>` for a read-only RPC lookup and `node cli.mjs trace <uuid>` for local evidence. Public RPC history may expire. `node capture.mjs` rebuilds the reviewed archive using docs/archive-selection.json. Review all selected records before publication.

## Architecture and coverage
Client → authenticated local ingestion → SQLite trace events. Receipt → independent Stellar testnet RPC → decoded contract transfers. Reconciliation compares one unambiguous transfer with the reported challenge. It separately reports protocol evidence and client-observed delivery. The client supplies the trace association. Distinct transfers can support separate purchases. Overlapping claims remain ambiguous. Independent challenge binding remains open.

The Explorer shows observed local records. Its validated-delivery count uses the client's forecast check. The archive includes deliberate unpaid challenges. [Research](docs/research.md) and [status](docs/status.md) explain SDK compatibility, tests and remaining limitations. Vercel configuration serves the read-only public archive. See [Phase II acceptance and deployment](docs/status.md) for source administration, plugin usage and limitations.

## Browser verification
With Chrome installed, run `node browser-test.mjs` after building. The test opens the archive at desktop and phone widths and inspects a settled payment with invalid delivery.


