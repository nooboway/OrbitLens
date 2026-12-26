# 07 — Statistical Analysis Plan

Status: frozen with preregistration; external pilot **not executed** (no mainnet authorization). Synthetic evaluation results are reported separately as deterministic counterfactual replay. This plan avoids claiming significance from inadequate samples.

## Estimands and endpoints

- **Primary (H1)**: all-in total procurement cost per acceptable delivered outcome for each policy over the frozen evaluation tasks, including successful/failed/retry purchase payments, calibration/exploration expenditure (for policies using it), payment/network fees, validation overhead, minus verified on-chain refunds. If acceptable outcomes = 0, report **undefined / economically unsuccessful**, never $0. Report absolute totals, counts, calibration spend, evaluation-only cost per acceptable, and all-in cost per acceptable separately.
- **Secondary**: acceptable delivery rate, invalid delivery rate, unknown delivery rate (explicit), supplier availability (HTTP/settlement success vs delivery), median and p90 latency (sample-size permitting), retry frequency, abstention frequency, supplier switching frequency, budget utilization, policy violations (must be 0), verified refund recovery, decision/validation overhead, total task completion rate. Always report raw counts with percentages.
- **H2 reliability**: difference in acceptable rate/probability per order under equivalent constraints; report paired by task where possible.
- **H3 adaptation**: switching frequency and post-switch outcome change; descriptive only at pilot n.
- **H4 governance**: policy violations/unauthorized attempts blocked, approval friction (latency/abandoned orders), separation-of-duties checks; binary pass/fail plus counts, no inferential claim.
- **H5 viability**: break-even volumes under explicit assumptions; external observed savings vs overhead if data permit.

## Uncertainty methods

- Wilson 95% intervals for binomial proportions (acceptable/invalid/unknown) with raw counts; caveat small n yields wide intervals and boundary effects.
- Paired policy differences: report paired differences per task/order and task-clustered bootstrap 95% interval (resample tasks, not repeated calls within task) where ≥4 distinct tasks; with 4 tasks bootstrap interval is coarse—label descriptive.
- Because technical repeats share task and supplier state, do not treat all repeated calls as independent. Compute effective n and disclose; no p-values or "statistically significant superiority" claims from n=4 tasks. If intervals heavily overlap, report `NO_MEANINGFUL_DIFFERENCE`; if data insufficient, `INSUFFICIENT_EVIDENCE`.
- Sensitivity analysis: vary exclusion of transport failures (with/without spend), include/exclude calibration in all-in metric (report both), drop/retain ambiguous timeouts per pre-registered classification, compare per-task versus clustered estimates; report direction/magnitude changes.
- Refunds: deduct only verified on-chain refunds; if refund verification unavailable for an order, do not net an unverified claim.

## Decision rules (external pilot, pre-registered)

No claim of advantage unless Orbit's all-in cost per acceptable is lower than both A and B (and where available C/D) by a pre-registered practical margin on the primary workload with zero policy violations and complete evidence, **and** uncertainty/cluster sensitivity does not contradict it. Given planned n, even a favorable point estimate will be labelled **directional/exploratory**, not statistically established. If Orbit abstains or all-in cost is equal/worse, report `NO_MEANINGFUL_DIFFERENCE` / no advantage honestly. Do not expand budget or sample because early results disappoint.

## Sample-size reality check

- Pilot: 40 calibration calls (20 per supplier over 8 calibration tasks, repeated) + 12 comparative calls (4 trials × 3 deployable arms/policies over 4 evaluation tasks; C/D derived without extra calls) = 52 primary calls; worst-case retry buffer ~78; effective independent tasks 4; independent-ish trial orders ≤12.
- Rough normal approximation for comparing two means (CPA) with two-sided α=0.05 and 80% power: n per arm ≈ 15.7 × (CV/Δ_rel)². Detecting a 20% relative difference with CV 0.5 requires ≈98 independent observations per arm; CV 1.0 requires ≈392 per arm. Detecting 10% differences requires 4× that. This ignores clustering/task dependence and heavy tails, so true requirements are larger. A $2 budget at $0.004–$0.008/call cannot support this; therefore stronger confirmation requires a materially larger budget or much higher-value workload where failures cost dollars, not fractions of cents.
- Synthetic 60-replicate calibration sensitivity (Phase III `economic-evaluation.json`): Orbit abstained on average 31.7% of evaluation decisions in W1 and 90.0% in W3, executed 100% in W2 but all-in cost was ~17.5% worse than cheapest because it selected the same supplier plus calibration overhead; Orbit never beat both A and B across replicates in any workload. This is synthetic, not external evidence, but directly informs power/abstention risk for the external pilot.

## Missing data / exclusions

Pre-registered: pre-settlement transport failures with no on-chain spend are recorded and may be excluded from cost numerator only because zero spend occurred (still count as availability failure); settled invalid deliveries always count as spend and invalid outcome; unknown delivery remains unknown, counted as non-acceptable in conservative evidence and included in spend; duplicate identical merchant/host listing collapsed; excluded suppliers listed with reasons; any post-hoc exclusion must be reported with effect and is not allowed for primary endpoint.
