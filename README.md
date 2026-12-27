# OrbitLens
Observability infrastructure for Stellar’s machine economy.

**The payment succeeded. Did the purchase?**

An agent pays for a weather forecast. Stellar confirms the transfer. The response fails the buyer’s validation. [Inspect that purchase in Payment DNA](https://orbitlens-gamma.vercel.app/playground/2cfd9c64-5482-4107-baad-6d7335532455) without an account, wallet or new payment.

[Live app](https://orbitlens-gamma.vercel.app) · [About](https://orbitlens-gamma.vercel.app/about) · [Developer guide](https://orbitlens-gamma.vercel.app/developers) · [Submission materials](submission/README.md)

## Built for Stellar's 2026 Evolution

The Stellar Hacks organizers suggested **Agent Payments Dashboard** and **Checkout for the CLI**. OrbitLens connects them through Payment DNA. A developer starts an approved x402 Exact or MPP Charge purchase using Node or the Stellar CLI plugin. Developer instrumentation records the request, receipt and response fingerprints. Reconciliation compares the expected transfer with Stellar RPC events and keeps buyer validation separate from the ledger result.

[Valid x402 forecast](https://orbitlens-gamma.vercel.app/payments/370d8adc-36c9-45b3-a212-7541755d2e20) · [Invalid MPP forecast](https://orbitlens-gamma.vercel.app/payments/d2881845-0a7a-47f7-a901-7b9e11929895)

Both archived purchases settled. Both participants reported matching fingerprints. Only one response contained a usable forecast.

> Stellar enables machines to pay. OrbitLens helps developers understand what happened when they did.

![Payment, observation, verification and investigation flow](submission/ARCHITECTURE.svg)

## Orbit — collective procurement intelligence (final sprint)

**What one agent learns, every agent benefits from.** Autonomous agents buy the same paid APIs over and over and each pays to learn whether a supplier actually delivers acceptable results. Orbit turns verified purchases into collective procurement intelligence: Agent A's Stellar settlement is independently verified and the delivered response is validated server-side against acceptance criteria frozen before payment; only authoritative, settlement-linked evidence enters the shared layer (metadata, digests, verdicts — never private response bodies). Agent B, starting cold, retrieves applicable evidence scoped by capability, validator, acceptance criteria hash, network/protocol and freshness, sees provenance and limitations, and makes an informed decision explained by the observations that affected it. Duplicate settlement transactions, caller-asserted claims, stale observations and out-of-scope workloads are rejected/excluded and reported.

**Judge experience (no account, wallet, API key or payment):** `npm ci && npm run build && npm start`, open `/`, click **Run experiment** → `/demo`. The interactive experiment runs the real Orbit decision engine in labelled deterministic simulation mode (choose workload, 1–100 agents, honest/untrusted/stale evidence, freshness window; test duplicate, untrusted claims, stale exclusion, cold start and no-benefit case) and separately displays genuine controlled Stellar testnet evidence (5 purchases, x402 + MPP, ledgers 6452634–6452650) where Agent A's verified evidence changes Agent B's recommendation and purchase. `/demo` needs no database; operator workspace `/orbit` still uses Postgres/actor tokens as documented below.

**Honest boundaries:** simulation is synthetic and not external market evidence; when contributors are honest, a conventional shared cache makes the same decisions and is equal or slightly cheaper (Orbit pays verification overhead); Orbit's verified advantage is integrity under untrusted/stale contributions; shared intelligence is **not Sybil-resistant** and evidence digests prove integrity within the service, not supplier-origin truth; controlled testnet merchants/orgs share a team wallet and response material is client-submitted then server-validated (`serverObserved:false`); mainnet spend $0; paid Agent402 $0; no paid infra; existing hackathon submission and production deployment untouched; existing BUIDL edit/replace vs separate submission unresolved. Details/evidence: [`docs/orbit/final/`](docs/orbit/final/) (competitive research, economic validation, mechanism/trust, acceptance, submission draft; economic JSON and testnet evidence under `docs/orbit/final/evidence/`). Tests: `npm run test:orbit:collective`, `npm run e2e:orbit:collective`, `npm run eval:orbit:final`, `npm run package:orbit:final`.

## Orbit — procurement intelligence (Phase I, branch `feature/orbit-procurement`)

The branch adds **Orbit**, procurement intelligence for autonomous agents, on top of OrbitLens settlement/delivery evidence. The homepage presents the Orbit proposition and `/orbit` is the procurement workspace with five areas: Overview; Requests and sourcing; Suppliers and performance; Purchase orders and evidence; Policies and savings. Legacy OrbitLens routes (`/explorer`, `/payments/...`, `/developers`, `/about`) remain available.

What is implemented and verified on Stellar testnet: outcome-adjusted supplier selection (conservative expected cost per acceptable outcome with Wilson bounds, cold-start `INSUFFICIENT_EVIDENCE` and overlapping-interval `NO_MEANINGFUL_DIFFERENCE`), evidence-backed capability performance from server-validated outcomes only, policy-controlled orders with scoped one-time approvals, per-purchase caps and atomic daily organization + supplier budget reservations, independent Stellar settlement verification, **server-side deterministic delivery validation** against acceptance criteria frozen before authorization (allowlisted versioned validator registry, bounded response material, request/response digests, redaction), delivery provenance (`SERVER_VALIDATED` / `CALLER_ASSERTED` / `MERCHANT_ATTESTED` / `UNVERIFIED`) with legacy caller-asserted observations kept separate and non-authoritative, optional scoped merchant corroboration, and realized savings only from executed server-validated baseline + Orbit outcomes. Agent402 free discovery is read-only with caching, stale-data warnings and graceful 429/503/outage fallback.

Run procurement tests (after `npm run build`): `npm run test:orbit` (engine, Agent402 adapter, validator framework, migration 003+004, isolated PGlite Phase I/Phase II API/policy/financial invariant and degraded-dependency tests), `npm run test:orbit:browser` (Playwright desktop/mobile, isolated DB), `npm run test:orbit:testnet` (genuine Stellar testnet x402/MPP lifecycle using disposable friendbot accounts and the existing controlled merchant/client, server-validated delivery and merchant attestation), `npm run verify:orbit-evidence` (read-only RPC re-verification of recorded testnet transactions), `npm run eval:orbit` (labelled simulated evaluation), `npm run preflight:orbit` (free live Agent402/supplier quote preflight), `npm run review:orbit` (screenshots, PDF and MP4 visual review package). Provision actors with `scripts/orbit-provision.mjs` and seed offers with `scripts/orbit-seed-offers.mjs`; see `.env.example`.

Honest limits: no external Agent402 paid market pilot has been run (requires explicit mainnet expenditure authorization; preflight and authorization request are in `docs/orbit/phase-ii/06-external-pilot-preflight.md`); controlled testnet evidence uses team-controlled merchants sharing one testnet wallet; the simulated evaluation is synthetic; server-side validation runs on client-submitted response bytes after settlement (optional merchant corroboration is not independent validation); no independent security audit; no automatic retry execution; non-testnet execution is rejected. Full Phase II status, security findings, financial invariants, economics, operational guidance and acceptance record are in [`docs/orbit/phase-ii/`](docs/orbit/phase-ii/00-executive-status.md); Phase I docs/evidence remain under `docs/orbit/`. Nothing has been merged, pushed or deployed.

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

The public historical view includes 15 original interactions plus two CLI checkouts. Two local and two hosted acceptance traces are separate [evidence sets](submission/EVIDENCE.md). Two public paired investigations bring the total to 23 controlled testnet interactions across five datasets. 18 unique settlements totaled 0.038 XLM. Nine passed client validation, seven failed and two lacked a delivery result. Five challenges stopped before settlement. The external mainnet snapshot is limited and excluded. Commercial evidence relies on participant reports. Clock differences prevent reliable latency inference. No unrestricted checkout, MPP Sessions or mainnet signing.

[MIT](LICENSE) · [Third-party notices](submission/NOTICES.md) · [Dependency review](submission/DEPENDENCIES.md)


## Replay and indexing

Use [the sprint walkthrough](submission/PRODUCT-DEMO.md#two-responses-one-failed-validation) for the new views. In Explorer choose Mainnet for a manual Agent402 wallet snapshot. Testnet remains the default. Run `node external-index.mjs` from the repository root to refresh locally before rebuilding. Leave the previous snapshot in place on failure.

After the production build, `node sprint-accept.mjs` replays two separately archived testnet checkouts against temporary local PostgreSQL-compatible storage and Next.js. It needs Chrome, free loopback ports 3498 and 55447 and access to Stellar for ledger lookup. Replay never signs or pays. See [checkout policy and merchant setup](submission/INTEGRATION.md#approved-testnet-checkout).

## Production health monitoring

See [production health monitoring](docs/health-monitoring.md) for the read-only PostgreSQL health endpoint, the eight-hour GitHub Actions schedule, failure-notification setup, Supabase free-tier pause limitations and project recovery steps.
