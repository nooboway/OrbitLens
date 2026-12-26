# 05 — Economic Model and Savings Integrity Review

Implementation: `app/orbit-lib/engine.ts` (`orbit-decision-1.0.0`). Evidence: `docs/orbit/evidence/controlled-evaluation.json` (re-run identical), `docs/orbit/phase-ii/evidence/testnet-lifecycle.json`, `docs/orbit/evidence/testnet-lifecycle.json` (Phase I preserved).

## Mathematical review

| Aspect | Finding | Status |
|---|---|---|
| Integer micro-USD precision | All price/fee/budget/savings use BigInt micro-USD strings; `usdToMicros` accepts ≤ 6 decimals and rejects malformed/negative; ceil division for cost bounds; no float money | Correct; tested |
| Wilson interval | 95% Wilson score interval z=1.96; conservative `pLow` uses total including unknown and failed settlement as non-acceptable; optimistic `pHigh` uses Wilson upper bound on known delivery-only (`nAcceptable/(nAcceptable+nInvalid)`), with unknown share reported | Correct for stated semantics; small-sample wide intervals correctly reflected |
| Minimum evidence | Below `minEvidence` state `INSUFFICIENT_EVIDENCE`, all probabilities/expected cost null; no numeric score | Correct; tests at 0, 1, n−1, n; UI labels |
| Small-sample uncertainty | Conservative expected cost = net attempt cost / pLow (equiv. cost per eventually acceptable outcome under capped geometric retry when stopping on success); optimistic lower cost = net attempt cost / pHigh. Overlap between top proven supplier and best different proven supplier → `NO_MEANINGFUL_DIFFERENCE`, no automatic recommendation | Added Phase II; tests 14–16 |
| Cold-start behavior | Exploration only when **no** proven supplier exists, only if `allowExploration` and attempt cost ≤ `explorationCap`; orders require approval; no invented scores. Once any proven supplier exists, unproven offers receive no automatic traffic | Known limitation documented; real pilot needs explicit calibration phase; testnet uses x402-only calibration requisition |
| Unknown delivery treatment | Unknown counted in conservative denominator as non-acceptable; optimistic excludes unknown and displays unknown share; unknown is never counted acceptable and stays distinct state | Correct; tests |
| Refund-adjusted expenditure | Confirmed refunds only; per-attempt refund averaged over nTotal; Phase II only credits authoritative outcomes after on-chain refund verification | Formula conservative/approximate for unequal refunds; documented residual |
| Failed settlement treatment | Counted as failed attempts in evidence denominator; actual settled spend counted separately in savings via order spent (settlement mismatch not spent; verified settlement invalid/unknown spent counted) | Reasonable; documented |
| Capped retry assumptions | `completion = 1-(1-p)^K`, expected attempts `(1-(1-p)^K)/p`, expected total spend; cost per acceptable = net/pLow; assumes independent attempts; limitation emitted | Formula consistent; execution currently finalizes after one attempt, so retries across orders are not automated — expected cost ranking models a K-attempt policy but actual retry is manual/future. This is a documentation/consistency caveat, not a hidden claim |
| Correlated failures | Not modeled explicitly; limitation states correlated failures invalidate independence and require fresh assessment; overlap rule reduces overconfidence | Residual limitation |
| Supplier capability segmentation | Performance keyed `(org, supplierId, capabilityId)`; offers capability/validator must match requisition; UI per capability | Correct |
| Price normalization | Direct price + fees micro-USD; confirmed refund netting; Agent402 `executeVia` markup preserved separately as provider metadata, not conflated; unknown protocol/network never inferred | Partial: no FX/atomic-to-USD conversion/metered ceiling/outlier handling; external pilot must pre-register conversion; documented |
| Deterministic decision hash | SHA-256 over stable-serialized requisition, offers, performance, nowIso; decision id derived; order snapshots decision/offer/policy/criteria; baselines frozen | Correct; tested |
| Projected vs observed savings | Projected uses advertised baseline single-attempt cost vs Orbit expected cost — labelled estimate, never claimable; realized requires server-validated observed outcomes on both sides | Correct; API/testnet verified |
| Ranking bias toward poorly observed suppliers | Conservative lower bound plus optimism overlap check avoids favor poorly observed suppliers; cold-start not ranked; however false confidence can still arise from small n and caller-submitted response material authenticity residual | Acceptable with documentation; no unjustified conclusive superiority when intervals overlap |

### Outcomes supported

- `RECOMMENDED`: proven supplier (or explicit bounded exploration) selected with explanation, baselines and interval.
- `NO_MEANINGFUL_DIFFERENCE`: top proven suppliers from different suppliers have overlapping cost-per-acceptable intervals; no automatic recommendation; eligible offers require approval.
- `INSUFFICIENT_EVIDENCE`: no proven supplier and exploration not enabled/within cap.
- `NO_ELIGIBLE_OFFER`: every candidate failed hard policy constraints (with per-offer reasons).

## Savings integrity taxonomy

| Category | Current status | Label in product/docs |
|---|---|---|
| 1. Projected acquisition-cost savings | Stored at decision/outcome time from advertised baseline cost vs expected cost; never claimable | "Projected estimate — not realized" |
| 2. Observed comparative expenditure differences | Computable when both arms executed; in Phase II realized savings derived only when both arms are SERVER_VALIDATED authoritative non-simulated | `claimable=true` only then |
| 3. Controlled testnet results | Phase II: 11 genuine txs, Orbit 1 accepted at 2,000 micros vs baseline 1 accepted at 4,000 micros (2 settled attempts, one invalid) → 2,000 micros (50.00%). Phase I preserved same controlled 50% result | Explicitly "team-controlled, shared-wallet, single-comparison testnet demonstration; not commercial evidence" |
| 4. Simulated results | Synthetic suppliers seed 20261225, 400 trials/arm, 3 workloads, deterministic 20-attempt-per-supplier calibration (minEvidence 20; small samples like 3–10 trigger overlap/no-recommendation): W1 +49.73%/+59.96% vs A/B; W2 −1.59%/−1.10% (no advantage); W3 +38.56%/+40.44%; meets ≥15% on 2/3 | Explicitly simulated explanatory only. (Phase I numbers +32.99/+22.91, −1.59/−1.10, +29.77/+31.92 were reproduced before Phase II changed the overlap rule/calibration.) |
| 5. Genuine external supplier results | **NOT EXECUTED** — pending owner mainnet authorization | No claim |

- Calibration/exploration expenditure inclusion: the controlled testnet evaluation cost accounting in the comparative table includes only the Orbit arm and baseline arm orders used for the comparison; calibration cost (5 x402 accepted purchases + 2 lifecycle calibration purchases and 1 invalid) is **not** included in the 50% savings denominator because the controlled demonstration isolates arm comparison. In an external pilot, pre-registered overall economic evaluation must include calibration/exploration spend; this is a known methodological gap in the controlled demo and is explicitly labelled. Overall testnet spend across all 11 calls is 0.030 testnet XLM (accounting value) vs 0.002 Orbit arm — so amortized over all exploration the demo is not a net saving.
- 50% result must not be used as general commercial performance claim; all docs/UI/visual package repeat the controlled-fixture caveat.
- Percentage improvement not reported where denominator invalid: `computeRealizedSavings` returns null/claimable false when orbit or baseline acceptable ≤ 0, or baseline cost zero; savings endpoint refuses non-authoritative evidence.

## Recomputed sanity checks

- Phase II controlled testnet: baseline spent = 800? Actual ledger tokens 2000+2000 micro at 0.002 each = 4000; acceptable 1; CPA 4000. Orbit 2000/1 = 2000. Diff 2000. 2000/4000 = 50.00%. RPC re-verification confirmed all 11 txs and arithmetic.
- Simulated results deterministic on re-run (seed fixed; timestamp only variation). Phase II initially found that with 3-attempt calibration the new overlap rule returns NO_MEANINGFUL_DIFFERENCE and Orbit makes zero purchases; calibration was therefore set to 20 attempts/supplier so intervals can separate clearly. This is an important finding for the external pilot: 3 calibration attempts per supplier are insufficient to establish a recommendation under honest uncertainty reporting.

## Recommendations before any commercial savings claim

1. Run an authorized external pilot with pre-registered fixed workload, calibration spend included in total economics, ≥2 suppliers on same acceptance criteria, and honest report if no advantage (especially if Baseline A/B select same supplier).
2. Consider periodic exploration budget or explicit calibration phase in production policy; current cold-start strategy can permanently ignore better unproven suppliers once a mediocre proven supplier exists.
3. Increase evidence thresholds (≥5–10) and sample sizes before treating differences as conclusive; keep overlap/no-meaningful-difference messaging.
4. Add trusted response-origin evidence (signed receipts/merchant attestations) before relying on supplier ranking for consequential spend.
