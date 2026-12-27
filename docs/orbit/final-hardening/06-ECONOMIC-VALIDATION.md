# Phase E — Economic Validation, Controlled Testnet Experiment & External Pilot Proposal

## 1. Evidence Taxonomy (Never Combined)
Orbit strictly separates four distinct evidence tiers:
1. **Synthetic economic scenarios** (`competitive-benchmark-a-f.json`, `final-economic-evaluation.json`): Deterministic simulation using the real decision engine.
2. **Controlled Stellar Testnet experiments** (`hardening-testnet-evidence.json`, `collective-testnet-evidence.json`): Real Stellar Testnet transactions and Soroban contract invocations using team-operated test accounts and \$0 mainnet funds.
3. **External supplier experiments**: **Not yet executed** (proposal below awaits explicit owner expenditure authorization).
4. **Actual commercial evidence**: **None** (explicitly classified as incomplete).

## 2. Controlled Testnet Experiment Results
Executed via `node scripts/orbit-hardening-e2e-testnet.mjs` (recorded in [hardening-testnet-evidence.json](file:///C:/Users/dev/OrbitLens/docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json)):
- **Distinct Testnet Keypairs**: `payerA` (`GDR7...AN2`), `payerB` (`GBBD...XOA5`), `merchantRecipient` (`GCGP...QLZJ`), `registryAttester` (`GB5G...ZAK7`). Disclosed clearly as **team-operated**.
- **Measured Execution (Native Testnet XLM vs Synthetic USD — Never Conflated)**:
  - 5 genuine server-observed purchases on Stellar Testnet: 2 MPP invalid @ **20,000 stroops (0.002 native XLM)** and 3 x402 acceptable @ **30,000 stroops (0.003 native XLM)** (ledgers `6468039`–`6468053`). *Unit note:* `20,000 stroops = 0.002 XLM` is a native XLM testnet amount, **not** automatically `\$0.002 USD` (at an illustrative reference rate of \$0.12/XLM, 0.002 XLM ≈ \$0.00024 USD; synthetic benchmark prices in micro-USD are separate from native testnet XLM stroop amounts).
  - 1 Soroban contract deployment (`CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH`, ledger `6468036`, actual testnet deploy fee **261,028 stroops = 0.0261028 XLM**).
  - 5 Soroban commitment registrations + 1 revocation (`24d32504...`, ledger `6468055`) + 1 supersession (`f4debb9e...`, ledger `6468056`).
- **Cross-Org Learning Proven**: Agent B (`org-beta`) abstained cold (`INSUFFICIENT_EVIDENCE`), retrieved Agent A's (`org-alpha`) 4 server-observed, merchant-signed, Soroban-anchored observations (honestly flagged `CONCENTRATED_EVIDENCE` at 1 contributor), selected Northstar Forecast, and contributed its own 5th verified observation.

## 3. Break-Even & Sensitivity Analysis (Synthetic Benchmark A–F)
- **Break-even point**: Orbit F beats Independent Calibration C starting at **2 participating agents** in the weather workload (amortizing 40-attempt seed calibration across agents).
- **Frequency sensitivity (25 agents, weather honest)**:
  - `5 tasks/agent`: Independent C \$0.050143 vs Orbit F \$0.003357 (**93.31% lower CPA**; Soroban registry = 0.742% of Orbit total).
  - `20 tasks/agent`: Independent C \$0.013618 vs Orbit F \$0.002024 (**85.14% lower CPA**; Soroban registry = 0.770% of Orbit total).
  - `50 tasks/agent`: Independent C \$0.006472 vs Orbit F \$0.001771 (**72.64% lower CPA**; Soroban registry = 0.781% of Orbit total).
- **Prior Phase III & No-Benefit Findings Preserved**: All prior unfavorable Phase III findings and the extraction no-benefit case (Cheapest A \$0.000821 < Orbit F \$0.000897) remain intact.

## 4. External Supplier Pilot Proposal (Awaiting Owner Authorization — NOT EXECUTED)
No mainnet or paid Agent402 requests have been executed. If the owner wishes to add external supplier validation before or after the hackathon:
- **Proposed suppliers**: 2–3 public x402-compatible weather/extraction endpoints discovered via `agent402` `/api/find`.
- **Required network & asset**: Stellar Mainnet (`stellar:pubnet`), USDC SAC or native XLM SAC as required by supplier 402 challenge.
- **Exact spending cap**: **\$2.00 USD hard ceiling** (per-purchase cap \$0.05, daily org cap \$2.00, daily supplier cap \$0.75).
- **Number of requests**: 30 total requests (10 calibration requests per supplier × 2–3 suppliers, plus 5–10 comparative decision executions).
- **Expected evidence**: Real third-party HTTP responses validated server-side via `/execute-observed`, real Stellar Mainnet settlement tx hashes, and optional Soroban commitment anchoring.
- **Experimental controls**: Frozen criteria (`weather-json-v1` / `extraction-fields-v1`), identical prompts across suppliers, read-only dry-run preflight (`npm run pilot:orbit:dry-run`) before any live spend.
- **Expected limitations**: Small sample size (n=30) proves live interoperability, not broad market statistics.
- **Refund & failure handling**: Non-refundable micro-payments by default; abort immediately if any 402 challenge exceeds \$0.05 or recipient/asset changes; `orbit-pilot-controls` halts on any unresolved settlement state.
- **Status**: **PAUSED — Waiting for explicit owner authorization.** External commercial market validation is honestly classified as **INCOMPLETE**.
