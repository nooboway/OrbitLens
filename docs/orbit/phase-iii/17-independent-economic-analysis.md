# 17 — Independent Economic Analysis

Status: **external independent paid analysis NOT EXECUTED** (no mainnet/paid authorization). This document analyzes the economic evidence that does exist and explicitly separates tiers. It is not an independent external economic validation.

## Evidence tiers

| Tier | Evidence | What it shows | Economic weight |
|---|---|---|---|
| Controlled testnet (Phase II, preserved) | 11 genuine Stellar testnet txs; all server-validated; merchant 8/1, budget 1/1; Orbit arm 1 accepted at 0.002 vs baseline 1 accepted after 2 attempts at 0.004 → 2,000 micro-USD (50%) | Mechanism can compute realized savings from genuine settlements/validation; settled-invalid costs count | Team-controlled shared-wallet, n=1 acceptable/arm, calibration spend excluded from 50% ratio; overall testnet spend across all 11 calls ~0.030 XLM; **not commercial evidence** |
| Synthetic counterfactual replay (Phase III) | 400 tasks/workload, policies A–E + Orbit, 20-attempt calibration, 60 calibration-seed replicates | See below | Synthetic assumptions; not external evidence, but direct test of current policy logic |
| Public/free preflight | Prices 0.004/0.008 USDC; x402 Stellar mainnet terms; public mainnet reference tx | Costs are fractions of a cent per call; suppliers exist; verification works read-only | Used for cost model inputs only; no delivery quality data |
| External paid pilot | None | — | None |

## Synthetic replay findings (primary seed + 60 calibration-seed replicates)

- **W1 weather synthetic**: primary seed Orbit abstained 100% (intervals overlap at 20 calibration attempts); across 60 replicates Orbit executed 41/60 with 31.7% mean abstention, matched C empirical CPA ($0.001847) when executed, never beat B fixed ($0.001578) or A ($0.002985); B fixed rule selected reliable supplier (same as oracle), so this workload's fixed baseline was particularly strong.
- **W2 extraction synthetic**: Orbit selected same cheap reliable supplier as A/C (all-in $0.000971 = 17.55% worse than A $0.000826 because of $0.00024 calibration spend); evaluation-only CPA equals A $0.000826. Across 60 reps Orbit worse than A 60/60; never beat A.
- **W3 summarize synthetic**: primary seed abstained 100%; across 60 reps executed 9/60 with 90% mean abstention; when executed under noisy calibration, sometimes selected cheap unreliable supplier producing mean CPA $0.009861 vs A $0.002597, B $0.001604, C $0.001761; never beat both A/B.
- **Bottom line synthetic**: Orbit's conservative Wilson/overlap abstention + calibration cost means it **does not demonstrate an all-in economic advantage over simple strategies** at 20-attempt calibration and these prices/failure rates. Seed sensitivity shows abstention/selection instability. This is a synthetic stress test, not proof about real suppliers, but it contradicts any assumption that current Orbit automatically saves money.

## Hypothesis outcomes

| Hypothesis | Status | Basis |
|---|---|---|
| H1 economic efficiency (all-in cost/acceptable lower than simple baselines) | **UNSUPPORTED / NOT ESTABLISHED** (synthetic negative or undefined; no external data; controlled 50% is n=1 team-controlled non-general) | Synthetic 08; external not executed |
| H2 reliability (higher acceptable probability) | **NOT ESTABLISHED**; synthetic W2 acceptable rate equals A (same supplier), W1/W3 abstain or noisy; no external data | 08 |
| H3 adaptation (detect changes without excessive switching) | **NOT EVALUATED externally**; engine updates counts and abandons recommendation on interval overlap; no time-series/change-point data | Code/tests only |
| H4 governance (prevents violations without unacceptable friction) | **PARTIALLY SUPPORTED technically** (policy/approval/budget/scope/tx uniqueness/race tests pass; browser approval flow works); operational friction/buyer value not measured | Phase II/III tests; no user study |
| H5 economic viability (benefit > overhead at realistic volume) | **UNSUPPORTED at current evidence**; break-even requires high failure rates/large volume or high call prices; observed prices $0.004–$0.008; synthetic shows calibration overhead hurting | 09; no external |

## What would be required for a defensible positive economic claim

1. Executed external purchases on multiple substitutable suppliers with verified settlements and server-observed or supplier-signed delivery validation.
2. Pre-registered design with sufficient independent tasks (hundreds per arm for 20% difference at reasonable CV) including calibration/exploration spend and overhead.
3. Orbit all-in cost per acceptable beating A, B, C and D by a practical margin with clustered uncertainty not overlapping; zero policy violations; complete evidence.
4. Sensitivity analyses robust to exclusion rules, supplier drift, rate-limit failures and refunds.
5. Separate demonstration of buyer willingness-to-pay/governance value for commercial viability.

None of these is satisfied; external economic advantage is **not established** and synthetic evidence leans negative for the optimization thesis.
