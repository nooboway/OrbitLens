# 06 — Experimental Methodology (Frozen Design; External Stage Not Executed)

Frozen artifacts: `experiment/preregistration.json`, `experiment/dataset-manifest.json`, `experiment/dataset-v1.json`, `experiment/mainnet-pilot-config.example.json`. Frozen before any paid execution; no paid external execution has occurred. Any deviation after authorization must be recorded in preregistration deviations with reason/effect.

## Unit of analysis and hypotheses

Primary unit: a task order (task fixture × purchasing policy trial). Secondary: supplier attempt. Hypotheses H1–H5 and nulls are in `experiment/preregistration.json`: H1 all-in cost per acceptable outcome, H2 acceptable delivery probability, H3 adaptation/switching, H4 governance/policy violations & friction, H5 economic viability vs overhead. Unsupported conditions: H1/H2 if Orbit all-in cost not lower or abstains; H3 if switching does not improve outcomes or excessive; H4 if any violation or governance blocks legitimate orders; H5 if benefit below overhead at target volumes.

## Dataset (versioned, synthetic authored benchmark v1)

20 tasks authored locally with fixed PRNG seed: 4 development, 8 calibration, 4 evaluation, 4 held-out confirmation. Each task is short forecast-style text with numeric temperature/humidity ground truth by construction; no PII, no scraped data, no real forecast claim. Dataset hash `e667abef…` in manifest. Separation: development never used in calibration/evaluation; calibration tasks may be used for supplier calibration; evaluation tasks are never shown during calibration; heldout tasks reserved for optional confirmation and excluded from primary analysis unless explicitly preregistered. Repeated attempts on identical tasks are technical repeats nested under task; task-level dependence must be handled (cluster/bootstrap by task; small task count acknowledged). Dataset is **not** leaked to supplier selection or validator tuning beyond field schema declared to suppliers at request time.

## Arms and baseline definitions (same constraints/information)

- **Baseline A — Cheapest eligible**: lowest listed normalized price among hard-eligible offers; no outcome evidence.
- **Baseline B — Fixed supplier**: predetermined eligible supplier per documented rule. For synthetic evaluation: second-lowest listed price with stable id tie-break. For external pilot: first hard-eligible offer in Agent402 `/api/route` native order for the same frozen universe (expected SiteCheck, likely identical to A—must be reported explicitly).
- **Baseline C — Empirical best**: supplier with lowest observed all-in cost per acceptable outcome using the **same calibration evidence** available to Orbit (no extra calls beyond shared calibration).
- **Baseline D — Simple failover**: cheapest eligible; after two consecutive invalid deliveries switch to next cheapest eligible; reset streak on success.
- **Baseline E — Oracle reference**: retrospective best-achievable using true performance unavailable at decision time; **not deployable**; never presented as competitor; for the external world an oracle cannot be computed without knowing true supplier quality, so external pilot may omit E or approximate only in analysis with explicit caveat.
- **Orbit**: frozen engine (`orbit-decision-1.0.0`), minEvidence 20 for pilot, conservative Wilson lower-bound expected cost per acceptable outcome, exploration disabled after calibration, abstains (`NO_MEANINGFUL_DIFFERENCE`/`INSUFFICIENT_EVIDENCE`) where evidence insufficient/overlapping. By design an abstention is a valid outcome, not a purchase.

All deployable arms share budget caps, timeout, retry policy (max 1 retry per order for pilot), allowed asset/network, supplier universe, acceptance criteria and task fixtures. Calibration expenditure is incurred once by buyer and included in all-in cost for policies using it (C, Orbit); A/B/D use none. Pairwise comparison is policy-level execution for external pilot; the synthetic replay is counterfactual replay on a shared outcome matrix and labelled accordingly (not independent live purchasing).

## External pilot design (conditional on authorization)

1. **Preflight/revalidate** suppliers, prices, payTo, asset, terms; abort on drift beyond approved config.
2. **Wallet/config check**: dedicated wallet, USDC balance + XLM reserve, approved config/proof; no production keys.
3. **Calibration** (separate from evaluation): 20 attempts per supplier (40 calls) across the 8 calibration tasks (2–3 repeats each, randomized/interleaved supplier order) to reach minEvidence 20. Every attempt: pay via x402 mainnet, record tx, independently verify mainnet settlement, submit response material to Orbit validator, record provenance/settlement/outcome/spend; failures preserved. If fewer than 2 suppliers produce server-validated acceptable responses or terms drift → stop before comparative stage.
4. **Comparative evaluation**: 4 trials per deployable arm per evaluation task structure (12 orders for A, B, Orbit; C/D derived from same executed data/calibration as applicable without extra paid calls; if C/D use same policy decisions as A/B report overlap honestly). Task/supplier/arm order randomized/interleaved with recorded seed; retries max 1; timeouts 15s; unknown/timeout classification explicit; repeated tasks accounted as dependence.
5. **Held-out confirmation** (optional, only if budget remains and prespecified): 4 tasks could be added, never used to tune selection; report separately.
6. **Stopping rules**: any unauthorized spend/policy violation/settlement mismatch → stop; cumulative ceiling $2 or config ceiling reached → stop; terms differ from approved → halt; budget state uncertain → halt; no expansion for disappointing results; if Orbit abstains, report no recommendation and do not force purchases.
7. **Primary analysis**: all-in cost per acceptable = total executed spend including calibration/exploration/retries/fees/validation overhead minus verified refunds / acceptable delivered outcomes; undefined if zero acceptable (report economically unsuccessful, not zero). Secondary metrics in `07-statistical-analysis-plan.md`.
8. **Deviations**: log any deviation with timestamp, cause, potential effect.

## Sample size and pitfalls

Planned pilot 52 primary calls (40 calibration + 12 comparative) is exploratory. Effective independent evaluation tasks = 4; repeats per task/arm = 4; this cannot establish market-wide generalizability, statistically significant superiority, rare failure rates, precise long-term savings or small differences. Synthetic planning shows Orbit can abstain a majority of the time at 20-attempt calibration due interval overlap—so an external pilot may yield mostly abstention/frustration and wasted calibration spend; this is disclosed in authorization request. Larger confirmation would need hundreds of independent task observations; see `07`.

Other controls: temporal drift (interleave, record timestamps, short pilot window), correlated failures (report task-level clustering; don't assume independence for confidence intervals; sensitivity analysis), unequal task difficulty (frozen tasks, paired same task across policies/counterfactual), rate limits/caching (record HTTP status/latency; no re-use of cached responses as new successes unless supplier explicitly serves cached result—label), network instability (distinguish pre-settlement transport failure vs settled invalid/unknown), selection/survivorship bias (include all attempted purchases/failures; no post-hoc dropping), payment fee/refund tracking (record actual USDC atomic + XLM fees; refunds only verified on-chain).
