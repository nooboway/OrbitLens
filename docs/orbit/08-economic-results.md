# 08 — Economic Results

Two evidence tiers are reported separately. Neither is an external-market result; the external Agent402 pilot is **NOT RUN** (blocked on mainnet expenditure authorization). Mainnet spend: **$0**. Paid Agent402 spend: **$0**.

## Tier 1 — Controlled Stellar testnet comparative run (GENUINE on-chain, team-controlled merchants)

Evidence: `docs/orbit/evidence/testnet-lifecycle.json`. Chain: Stellar testnet. 11 genuine transactions; the comparative section uses transactions from ledgers 6448178–6448202. Both supplier labels share the same team merchant wallet; the "budget" supplier is not an independent external seller.

Pre-experiment calibration produced genuine verified outcomes:
- `controlled-testnet-merchant`: 7 acceptable, 1 invalid from real testnet deliveries after 2 lifecycle cases + 5 x402 calibration purchases (later 8 acceptable after the Orbit arm).
- `controlled-testnet-budget`: 0 outcomes at comparative decision time (cold-start `INSUFFICIENT_EVIDENCE`), price $0.002 (MPP).

Comparative decision (minEvidence = 5, networks `stellar:testnet`, protocols x402/mpp, exploration allowed with $0.002 cap):
- Recommended: `controlled-testnet-merchant` offer `offer-testnet-mpp-forecast` ($0.002) — proven, conservative expected cost per acceptable outcome from 7/1 evidence.
- Baseline A (cheapest eligible): `controlled-testnet-budget` at $0.002 — cheaper or equal price, no outcome evidence; rejected for outcome ranking.
- Baseline B (Agent402 native): null (no eligible Agent402 offer in the controlled fixture).

Executed outcomes (all independently verified on Stellar testnet):

| Arm | Attempts | Total verified cost | Acceptable outcomes | Cost per acceptable |
|---|---|---|---|---|
| Orbit C | 1 accepted MPP forecast (ledger 6448198) | $0.002 | 1 | $0.002 |
| Baseline A | 1 settled invalid MPP (ledger 6448200) + 1 accepted MPP (ledger 6448202) | $0.004 | 1 | $0.004 |

Realized savings recorded by the API (`POST /orders/:id/savings` from finalized verified baseline orders): **2,000 micro-USD = 50.00% lower cost per acceptable outcome vs Baseline A**, `claimable = true`. The other 10 order savings rows remain `claimable = false` because their baselines were not observed. This is a real computation from tests, but the sample is n=1 acceptable outcome per arm and uses a team-controlled merchant; it is a **mechanism demonstration, not evidence of external market advantage**.

## Tier 2 — Simulated controlled evaluation (SYNTHETIC; explanatory only)

Evidence: `docs/orbit/evidence/controlled-evaluation.json`, produced by `npm run eval:orbit` (`scripts/orbit-evaluation.mjs`). Synthetic suppliers, deterministic seed 20261225, 400 trials per arm per workload, fixed 3-attempt calibration, engine used for every Orbit/Baseline choice, savings via engine `computeRealizedSavings` on arm aggregates.

| Workload (synthetic) | Baseline A cost/acceptable | Baseline B cost/acceptable | Orbit C cost/acceptable | C vs A | C vs B | Meets ≥15% both? |
|---|---|---|---|---|---|---|
| W1 Weather | $0.003149 | $0.002737 | $0.002110 | +32.99% | +22.91% | YES |
| W2 Extraction (cheapest is already reliable) | $0.000816 | $0.000820 | $0.000829 | −1.59% | −1.10% | NO |
| W3 Summarize | $0.002469 | $0.002547 | $0.001734 | +29.77% | +31.92% | YES |

Pre-registered rule (≥15% better than both baselines on ≥2 of 3 workloads) is met on W1 and W3; W2 shows no advantage because the cheapest supplier was already reliable and sampling noise makes Orbit marginally worse. This is exactly the expected boundary of the mechanism: outcome-adjusted selection helps when cheap offers fail often, not when price and quality align.

## Interpretation and limits

- **Supported (directional, controlled/simulated only):** the decision engine, policy/approval flow, independent settlement verification, outcome recording and realized-savings formula work together and can produce a lower cost per acceptable outcome when the cheapest supplier is unreliable.
- **Not established:** external market savings on Agent402 suppliers; statistical confidence for the testnet run (n=1 acceptable per arm); behavior on mainnet/mainnet-priced offers; retries across separate orders; refunds; unknown-heavy external suppliers.
- **Cold-start finding:** with the current engine, exploration only occurs when no proven supplier exists. Once a supplier is proven, unproven cheaper offers get no traffic; real pilots need the pre-registered explicit calibration phase (or a future periodic exploration policy).
- **No fabricated claims:** projected savings fields are labelled as estimates and are never `claimable`; no supplier percentages exist below `minEvidence`; no simulated row is counted in on-chain performance or savings.
