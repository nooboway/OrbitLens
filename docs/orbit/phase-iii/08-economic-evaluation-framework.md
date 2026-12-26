# 08 — Economic Evaluation Framework and Results

Script: `scripts/orbit-phase3-economics.mjs` (`npm run eval:orbit:phase3`). Outputs: `evidence/economic-evaluation.json`, `evidence/break-even-analysis.json`. **Label: deterministic synthetic counterfactual replay — NOT external market evidence.** No live external supplier call or mainnet payment occurred.

## Framework

- Integer micro-USD accounting; prices/policies match engine units.
- **Policies evaluated**:
  - A Cheapest eligible (no outcome evidence).
  - B Fixed supplier = second-lowest listed price (stable id tie-break), established before evaluation.
  - C Empirical best supplier from the same 20-attempt calibration evidence Orbit receives.
  - D Simple failover: cheapest, switch to next cheapest after 2 consecutive invalid deliveries.
  - E Oracle reference using true synthetic p (retrospective; **not deployable**, never presented as competitor).
  - Orbit: real `evaluateOffers` engine, Wilson 95% lower bound, minEvidence 20, conservative expected cost per acceptable, `NO_MEANINGFUL_DIFFERENCE` abstention on overlapping intervals, learning from executed outcomes.
- **Dataset**: fixed synthetic supplier-task response matrix per workload (400 tasks, seed 20261226), replayed across policies (counterfactual replay). 20 calibration attempts per supplier sampled from true p; calibration spend ($0.24 per workload for two/three suppliers: 20 × sum prices) charged to C and Orbit only. Baseline B's fixed-supplier rule happens to pick the strong provider in W1/W3, making B equal to oracle there—reported explicitly.
- **Primary metric**: all-in cost per acceptable outcome = (evaluation spend + calibration spend) / acceptable outcomes; undefined if zero acceptable (reported as abstention/unsuccessful, not $0). Evaluation-only CPA also reported. Secondary: acceptable rate, abstentions, task completion, median/p90 latency, switches, policy violations (0 by construction).

## Main replay results (single fixed seed)

| Workload (synthetic) | A cheapest | B fixed | C empirical best | D failover | E oracle (not deployable) | Orbit all-in | Orbit result |
|---|---|---|---|---|---|---|---|
| W1 weather (3 suppliers: flaky cheap $0.001 p=.30; reliable $0.0015 p=.95; mid $0.0026 p=.65) | $0.002985 | $0.001578 | $0.001847 | $0.001687 | $0.001578 | **undefined (null)** | Abstained on 100% of tasks (NO_MEANINGFUL_DIFFERENCE on 20-attempt calibration) |
| W2 extraction (cheap $0.0008 p=.97; pricey $0.002 p=.99) | $0.000826 | $0.002015 | $0.000971 | $0.000904 | $0.000826 | **$0.000971** | Recommended cheap reliable (same as A); calibration cost makes all-in **17.55% worse than A**; evaluation-only CPA equals A |
| W3 summarize (cheap $0.001 p=.40; premium $0.0014 p=.90) | $0.002597 | $0.001604 | $0.001742 | $0.001623 | $0.001604 | **undefined (null)** | Abstained on 100% of tasks |

## Calibration-seed sensitivity (60 replicates, evaluation matrix fixed)

| Workload | Mean CPA A / B / C / D / Orbit(µUSD) | Orbit executed reps | Mean Orbit abstention rate | Orbit beat both A&B reps | Orbit beats C reps | Orbit worse than A reps |
|---|---|---|---|---|---|---|
| W1 | 2985 / 1578 / 1847 / 1687 / 1847 (when executed) | 41/60 | 31.7% | 0 | 0 | 0 (tie C; B better) |
| W2 | 826 / 2015 / 971 / 904 / 971 | 60/60 | 0% | 0 | 0 | 60 |
| W3 | 2597 / 1604 / 1761 / 1623 / **9861** | 9/60 | 90.0% | 0 | 0 | 3 (worse than C 3 times when executed) |

Interpretation:
- Orbit **never beat both A and B in any replicate of any synthetic workload** when all-in calibration cost and conservative uncertainty/abstention are applied.
- W1/W3: Orbit frequently abstains because conservative lower-bound/optimistic-upper-bound intervals overlap at 20 calibration attempts; when W3 did execute under noisy calibration, it sometimes selected the cheaper unreliable supplier, producing very high realized cost per acceptable (mean $0.00986 vs $0.0016–0.0026 for C/A).
- W2: Orbit correctly selects the cheap reliable supplier (same as A), but shared calibration expenditure makes it 17.5% more expensive than A; C also pays calibration and is 17.5% worse than A; D without calibration is only ~9% worse than A.
- The synthetic environment is one seed/matrix; exact numbers vary with seed (sensitivity table shows distributions). The qualitative finding—**economic advantage of Orbit over simple baselines is not demonstrated, and small-sample conservative abstention plus calibration overhead are significant obstacles**—is robust across these runs and should guide the product verdict.

## Savings classification discipline

| Type | Status in Phase III |
|---|---|
| Advertised price differences | Observed in preflight ($0.004 vs $0.008); not savings |
| Projected savings | Stored estimate only; never claimable |
| Simulated savings | Present in synthetic replay (negative/undefined for Orbit all-in); clearly labelled synthetic |
| Counterfactual savings estimates | Synthetic replay only; not external |
| Controlled realized savings | Phase II testnet 2,000 micro-USD (50%) remains team-controlled shared-wallet single-comparison demo; not commercial |
| Independently observed realized savings (external) | **NONE — external pilot NOT EXECUTED** |
| Net economic benefit after overhead | Negative/undefined in synthetic; unmeasured externally |

## Limitations

Synthetic probabilities/prices/latencies are assumptions, not market estimates; fixed matrix induces correlation across policies (counterfactual replay, not independent live purchases); B fixed rule happened to select the best supplier in W1/W3; no payment fees/refunds/rate limits/model quality variance; 400 tasks not enough for rare-event estimates; external pilot with n=4 evaluation tasks/arm would have even less power. This framework is useful for testing mechanics and decision logic, not for market validation.
