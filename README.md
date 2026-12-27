# Orbit

**Collective procurement intelligence for autonomous agents.**  
*One agent learns. Every agent benefits.*

## The Problem
Autonomous agents pay for machine APIs (weather, structured extraction, summarization) over HTTP 402 rails such as x402 and MPP. A settled payment proves funds moved—not that the supplier delivered usable output. Without shared verified memory, every agent pays to calibrate the same suppliers over and over.

## The Solution
Orbit turns verified Stellar purchases into reusable, integrity-hardened procurement intelligence:
1. **Frozen Acceptance Criteria**: Before payment, the buyer freezes deterministic server-side validation rules (`app/orbit-lib/validator.ts`).
2. **Authoritative Server-Observed Execution**: Via `POST /api/procurement/orders/:id/execute-observed`, Orbit fetches the 402 challenge, lets the buyer sign locally (non-custodial), submits the paid request directly to the supplier with SSRF/redirect/size/timeout/prompt-injection protections, verifies Stellar settlement on RPC, verifies optional Ed25519 merchant signatures, and binds a signed 16-field canonical evidence record (`app/orbit-lib/observer.ts`).
3. **Portable Soroban Commitment Registry**: `contracts/evidence-registry` (`soroban-sdk v30.1.0`) anchors minimal evidence commitments and public revocation/supersession state on Stellar Testnet so separate organizations can verify evidence independently without trusting Orbit's database.
4. **Reputation Hardening**: Correlated-payer clustering, supplier self-purchase blocking, per-contributor caps, time decay, conflict detection, and 5-state evidence quality classification (`app/orbit-lib/reputation.ts`).

## What Makes Orbit Different (Honest Trade-Off)
We benchmark Orbit (**Baseline F**) fairly against five alternatives, including **Baseline E (Hardened Centralized Cache)** with identical validation and Sybil controls:
- **Vs. Independent Calibration (C)**: Orbit reduces cost per acceptable outcome by **87.60%** (100-agent synthetic weather workload), breaking even at **2 participating agents**.
- **Vs. Hardened Centralized Cache (E)**: Both make identical decisions; E is ~0.78% cheaper inside a single trusted organization. Orbit's advantage is **cross-organization portability, tamper-evident commitments, and independent verification** via Soroban.
- **No-Benefit Case Preserved**: When the cheapest supplier is already reliable (Extraction workload), Cheapest (A) beats all shared strategies.

## Why Stellar Matters
- **x402 & MPP Micro-Settlements**: Low fees and ~5s finality make \$0.001–\$0.003 machine API purchases viable.
- **Soroban Protocol 30 Registry**: Low-cost on-chain commitment, revocation, and supersession anchoring without putting private supplier payloads on-chain.

## Try the Interactive Procurement Network (30 Seconds, No Wallet or Credentials)
```bash
npm ci
npm run build
npm start
# Open http://localhost:3000 -> Click "Launch experiment" -> /demo
```
`/demo` runs completely stateless without `DATABASE_URL`. Watch the side-by-side **Interactive Procurement Network** replay (Independent Agents vs Agents using Orbit), stress-test all six adversarial scenarios, expand **Advanced comparison (A–F)** to inspect Hardened Centralized Cache (E) vs Orbit (F), and click **Verify selected commitment on Soroban** against live Stellar Testnet RPC.

## Genuine Stellar Testnet Evidence
- **Soroban Registry Contract**: [`CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH`](https://stellar.expert/explorer/testnet/contract/CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH) (Deploy tx `aa5ea4075d0233782f40374d2c3af26d7336dc576996c5f397f8d5891be67e5f`, ledger `6468036`)
- **5 Server-Observed, Merchant-Signed Purchases (MPP: 20,000 stroops = 0.002 native XLM; x402: 30,000 stroops = 0.003 native XLM; ledgers `6468039`–`6468053`; native testnet XLM amounts, not USD)** + **Revocation** (`24d32504...`, ledger `6468055`) + **Supersession** (`f4debb9e...`, ledger `6468056`)
- Full sanitized evidence archive: [`docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json`](docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json)

## Reproducibility Commands
```bash
# 1. Independently verify a live Soroban commitment (zero DB, zero wallet):
node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json

# 2. Run Phase A/C security, evidence authenticity & Sybil adversarial tests:
node --test orbit-hardening-test.mjs

# 3. Run Baselines A-F competitive economic benchmark:
node scripts/orbit-hardening-economics.mjs

# 4. Run full regression, procurement API, collective intelligence & browser suites:
npm run typecheck && npm run lint && npm test && npm run test:orbit && npm run test:orbit:phase3 && npm run test:orbit:collective

# 5. Run Soroban contract Rust unit tests (requires Rust toolchain):
cd contracts/evidence-registry && cargo test
```

## Architecture
- `app/orbit-lib/engine.ts` — Deterministic procurement decision engine (Wilson bounds, micro-USD BigInt arithmetic, abstention).
- `app/orbit-lib/validator.ts` — Allowlisted, bounded server-side response validator.
- `app/orbit-lib/observer.ts` — Non-custodial server-observed execution, SSRF/redirect/size/prompt-injection guards, Ed25519 merchant & observer signatures.
- `app/orbit-lib/reputation.ts` — Correlated-payer clustering, self-purchase exclusion, per-contributor caps, time decay, conflict detection, 5-state classification.
- `app/orbit-lib/soroban-registry.ts` & `contracts/evidence-registry/` — Protocol 30 Soroban commitment, revocation, and supersession registry.
- `app/api/procurement/[...path]/route.ts` — Multi-tenant procurement API (`migrations/001.sql`–`006.sql`).
- `app/demo/` — Public zero-wallet interactive judge experiment & live Soroban verifier.

## Material Limitations
- All live transactions run on **Stellar Testnet** with team-operated test accounts (\$0 mainnet spend); external paid commercial supplier validation has not been executed.
- Economic comparisons (A–F) are deterministic simulations using the real Orbit decision engine, not external market telemetry.
- Defense-in-depth reputation controls bound single-operator and correlated-payer manipulation, but wallet addresses cannot prove independent real-world ownership (not completely Sybil-immune).
- Pre-existing transitive dependency advisories (`toml` via `@stellar/stellar-sdk@15.1.0`, `mppx` EVM gas advisory) are documented with reachability analysis in `docs/orbit/final-hardening/09-SECURITY-ASSESSMENT.md`.

## License
MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
