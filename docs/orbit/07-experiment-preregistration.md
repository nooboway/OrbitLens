# 07 — Experiment Preregistration

Status: preregistered design fixed before running the controlled/simulated evaluation recorded in `08-economic-results.md`. The **external Agent402 market pilot was not run** because mainnet expenditure authorization is not available. This document is the protocol the owner can approve for that pilot.

## Question

Does Orbit's outcome-adjusted supplier selection reduce **realized cost per acceptable outcome** compared with two price-only baselines on digital-service procurement workloads, without policy, budget, or evidence-integrity violations?

## Workloads and fixed inputs

| ID | Workload | Capability | Acceptance validator |
|---|---|---|---|
| W1 | Weather current conditions, Austin TX | `weather.current` | `weather-json-v1` (temperature, unit, city) |
| W2 | Structured extraction from a fixed public page | `page.extract` | `extract-v1` (schema fields) |
| W3 | Summarize a fixed public document | `summarize` | summary-v1 (required sections) |

Fixed inputs per workload are hashed and recorded before spending. Drop a workload (and report it) if it has fewer than 3 qualified candidates at the frozen snapshot; no substitution after seeing outcomes.

## Arms

- **Baseline A — cheapest eligible**: lowest normalized attempt cost among hard-eligible offers in the snapshot, ignoring outcome evidence. Tie-break by offer id.
- **Baseline B — Agent402 native routing**: first hard-eligible `source: "agent402"` offer in `/api/route` native result order (`include: "external"`, same network/filter/universe as C). Pre-register direct-pay vs `route-execute` tier; record both if authorized (direct-pay is the primary comparison).
- **Orbit C**: decision engine (`orbit-decision-1.0.0`) with policy `minEvidence = 3` for pilot calibration (`5` for production), hard-eligible offers only, conservative Wilson-lower-bound expected cost per acceptable outcome, approved exploration cap, approval threshold. Same retry/budget/latency policy across arms.

## Calibration and exclusions

- Cold-start calibration: up to 5 qualified suppliers × 3 attempts per workload (max 15 calls/workload) before comparative trials; each outcome independently verified and appended. Until `minEvidence` is reached suppliers remain `INSUFFICIENT_EVIDENCE`; no invented scores.
- Exclusions fixed in advance: HTTP transport failures with no on-chain settlement are recorded but excluded from cost-per-acceptable denominator only if no spend occurred; settled-but-invalid deliveries are **always included**; duplicates by normalized supplier host collapse to one supplier; malformed listings that fail schema are excluded and reported; unknown deliveries are never counted as acceptable.
- Trial order randomized/shuffled across arms; timestamps and candidate snapshot recorded.

## Primary and secondary metrics

Primary: realized cost per acceptable outcome per arm/workload = total verified spend / count of independently verified acceptable deliveries; savings vs A and B = `(baseline_cpa - orbit_cpa) / baseline_cpa`, reported with absolute amounts and n.
Secondary: acceptable rate, evidence completeness (settlement + acceptance + trace link / attempts), policy/budget violations (must be 0), projected-vs-realized savings discrepancy, provider availability warnings.

## Decision rule

Claim a directional advantage only if **(a)** Orbit's realized cost per acceptable outcome is lower than **both** A and B on **at least 2 of 3 workloads by a pre-registered margin of ≥ 15%**, **(b)** zero policy/budget/approval violations, **(c)** no fabricated or missing evidence, and **(d)** results reproduce from raw evidence. Otherwise report **no advantage** and narrow or drop the savings claim.

Kill criteria (stop immediately and report): unauthorized spend, fabricated outcome, policy bypass, inability to independently verify settlement/delivery, or cumulative spend exceeding the approved cap.

## Budget (external pilot; NOT AUTHORIZED, NOT SPENT)

Phase 0 estimate ~$0.50–$1.30 equivalent with a proposed hard ceiling of **$5** (no paid Agent402 requests without separate approval). Testnet controlled run used $0 mainnet and only friendbot testnet XLM. Actual external spend to date: **$0**.

## What was actually preregistered before Phase I evaluation

- The controlled testnet comparative definition: reliable supplier = `controlled-testnet-merchant` (x402/mpp weather offers at $0.003/$0.002), cheap baseline supplier = `controlled-testnet-budget` (mpp at $0.002), minEvidence 5, reliable calibrated with 5 additional genuine x402 accepted purchases, Orbit arm = engine-recommended proven offer, baseline A arm = cheapest eligible (budget supplier), baseline B = Agent402 native (none eligible among controlled offers → null). Exclusions and accounting identical to the section above (invalid settled attempts included in cost; both suppliers share one team wallet and are labelled as such).
- The simulated evaluation (`scripts/orbit-evaluation.mjs`): synthetic suppliers, seed 20261225, 400 trials/arm/workload, fixed deterministic 3-attempt calibration per supplier, minEvidence 3, single-attempt execution, Bernoulli draws at fixed true probabilities, savings computed with engine `computeRealizedSavings` on arm aggregates. Simulation is explanatory only and is not presented as market evidence.
