# 24 — Executive Decision

Date: 2026-12-26. Branch: `feature/orbit-phase-iii-validation` (local, not pushed/merged/deployed). External paid pilot: **NOT EXECUTED** (no authorization). Mainnet spend $0; paid API $0; infra $0. Internal review only, not independent professional audit.

## Recommended primary strategic direction

# **REPOSITION**

Reposition Orbit from a **standalone outcome-adjusted procurement/savings platform** to a **procurement assurance and governance layer for autonomous agent spending**, delivered as an embedded/API component with open-source core primitives. The **economic optimization thesis is weak on available evidence**; the **governance/delivery-assurance capability has stronger technical evidence and a clearer (though unvalidated) buyer pain signal**.

### Why not CONTINUE / CONTINUE WITH LIMITED VALIDATION as primary?
- The central research question—can Orbit improve procurement outcomes after quality, reliability, latency, risk, evaluation expenditure and overhead?—is **not answered positively**. Synthetic counterfactual replay with honest uncertainty/calibration shows Orbit **never beat both cheapest and fixed baselines** across 60 replicates; it frequently abstained at 20 calibration attempts (mean 31.7% W1, 90.0% W3; 100% primary seed) and where it executed on W2 its all-in cost was **17.55% worse than cheapest** because it chose the same supplier plus calibration overhead. Controlled testnet 50% remains an n=1 team-controlled shared-wallet demonstration, excluded calibration, not market evidence. External paid pilot is not authorized/executed.
- Continuing the current thesis as-is would rely on unverified supplier behavior and sunk engineering effort—rejected.
- The narrow governance/assurance capability is already implemented and tested (scoped approvals, atomic budgets, settlement verification, server-side delivery validation, provenance separation, audit evidence) and maps to a verified gap (Coinbase AgentKit README explicitly lacks approval/spend caps/allowlists and warns of prompt-injection transfers), though crowded by AP2/Kong/Zip/Stripe SPT/Skyfire. That supports repositioning, not a claim of proven commercial viability.

## Separate dimensions (do not conflate)

| Dimension | Verdict | Basis |
|---|---|---|
| Technical feasibility | **Established for controlled/testnet scope** | Phase I/II/III tests, 11 genuine Phase II testnet txs re-verified, server-side validation/provenance/rate limits/read-only mainnet verification/disabled runner controls. Not product-market proof. |
| Economic advantage | **NOT ESTABLISHED; synthetic evidence negative/undefined** | 08/09/17; no external paid data; controlled demo n=1; calibration overhead + abstention + fixed/cheap baselines often as good/better. |
| Commercial viability | **UNPROVEN / weak for standalone platform** | No buyer interviews/WTP; crowded operational competitors; tiny per-call prices require huge volume or high failure costs; governance value plausible but unvalidated. |
| Production readiness | **NOT READY for public production/mainnet** | External pilot not executed; response-authenticity residual; process-local rate limit; no independent audit; pre-existing advisories; mainnet runner disabled; no deploy/merge/push; hackathon submission path unresolved. |
| Hackathon suitability | **CONDITIONAL/UNRESOLVED** | Technical artifact and honest docs/testnet evidence are suitable for repo; existing BUIDL edit/replace permission unresolved; do not modify submission without organizer/owner confirmation. |

## Smallest next step after repositioning (no mainnet authorization required)

1. **Buyer discovery for governance/assurance** (5–10 structured interviews with agent platform/enterprise agent-fleet teams; no fabricated demand): test whether approval/spend caps/audit evidence + settlement-linked delivery validation is a real budgeted pain, and what integration form (API/embedded/open-source component) they prefer.
2. **Pick one concrete governance pilot scenario** where direct server-observed evidence is possible (e.g., an agent runtime or gateway that proxies paid API calls): integrate Orbit policy/approval/budget + validator/provenance in-line, so response bytes are server-observed (fixes authenticity weakness) and outcome evidence is real without client submission.
3. **Only if a design partner commits** and evidence suggests value, revisit a paid external economic pilot with larger sample budget; do not spend mainnet funds on current 52-call pilot expecting savings evidence. If owner nonetheless wants technical integration validation, the prepared pilot (14) remains available at low cost (~$0.30–$0.40) with hard cap $2, but purely as feasibility check.
4. De-emphasize savings/optimization claims in product/README; emphasize governance/evidence/approval/settlement integrity; keep honest labels for controlled/synthetic evidence. Add visible "external commercial validation not performed" banner if UI next touched; no redesign performed now.

## Acceptance gate matrix

| Gate | Classification | Evidence |
|---|---|---|
| A Baseline integrity | **PASS** | 00: checkpoints, branch, tests reproduced, no material regression; historical submission verify pass |
| B Supplier feasibility | **CONDITIONAL PASS** | 04/05: one narrow workload (fixed-text numeric extraction) with 2 Stellar-mainnet x402 suppliers confirmed by free 402/OpenAPI; partial equivalence (different models/wrappers, terms/rate limits unknown); other workloads excluded; no paid response observed |
| C Experimental integrity | **PASS** (design) | 06/07/preregistration/dataset manifest frozen/hashes, baselines A–E defined, stopping rules, power limited disclosed; execution not performed (D) |
| D Economic evidence | **FAIL** (no demonstrated advantage; synthetic negative; external NOT EXECUTED) | 08/09/16/17: synthetic replay never beat both A/B; abstention/calibration overhead; controlled 50% n=1 team-controlled demo; external $0 |
| E Evidence authenticity | **CONDITIONAL PASS** | 10: honest provenance, tests; server validates client-submitted bytes, not supplier-authenticated origin; optional merchant attestation not independent; direct server-observed runner not live |
| F Financial & security integrity | **CONDITIONAL PASS** | 11/12: no unresolved confirmed critical/high in disabled-mainnet/testnet scope; budget/approval/tx uniqueness/refund bounds/rate limiter tests pass; residual process-local rate limit, no independent audit, pre-existing toml/mppx advisories, refund positive path untested; mainnet execution disabled |
| G Commercial differentiation | **CONDITIONAL PASS** | 02/19: narrow buyer-outcome evidence/provenance + settlement-linked governance not found combined in primary sources; but routing/gateways/mandates/procurement/FinOps are operational and overlapping; weak moat, no commercial validation |
| H Buyer viability | **INSUFFICIENT EVIDENCE** | 03/19: no interviews/WTP; public pain signal from AgentKit missing caps/approvals + crowded governance competitors; plausible but unproven |
| I Operational sustainability | **CONDITIONAL PASS** | 21: $0 incremental free-tier possible for low-volume validation; free-tier pause/public RPC/Agent402 throttle/dependency maintenance/owner workload/limited monitoring require owner management; no paid infra added |
| J Hackathon eligibility | **INSUFFICIENT EVIDENCE / UNRESOLVED** | 20: official rules re-fetched; existing BUIDL edit/replace vs separate submission unresolved; no modification made; organizer message prepared not sent |
| K Owner acceptance | **NOT EXECUTED** | No owner authorization for mainnet spend/deploy/merge/push/submission change; waiting at checkpoint |

## Owner decisions required (only these)

1. **Strategic direction**: accept REPOSITION to procurement assurance/governance (embedded/API, open-source core) or direct an alternative (e.g., stop/archive, or authorize a larger paid economic validation if you believe market conditions justify it).
2. **External pilot**: **decline/defer** or **authorize** the minimal mainnet feasibility pilot with hard cap $2.00 (dedicated wallet ~$0.50 USDC + 2 XLM, expected irreversible ~$0.30–$0.40) **plus** approval to implement the disabled live runner with direct server-observed evidence capture (not present now). Silence is not approval.
3. **Hackathon submission path**: confirm with organizer whether existing OrbitLens BUIDL may be edited/replaced or Orbit must be separate/not submitted; draft message in `20`; no submission change without confirmation.
4. **Production/merge/deploy**: remain unauthorized; no action taken. If later desired, resolve residual risks (server-observed evidence, distributed rate limit, dependency advisories, independent audit, feature flag for legacy homepage) first.

## Confidence and limitations

High confidence in technical baseline preservation, test results, provenance labeling honesty and the negative synthetic replay mechanics (reproducible). Moderate confidence that economic optimization is weak at observed micro-call prices/small calibration budgets; lower confidence about real external supplier behavior because no paid calls occurred and only two partially equivalent suppliers were qualified. Low/uncertain buyer demand and WTP (no interviews). Synthetic model assumptions are explicit and not market forecasts. Public-market research limited by failed vendor page fetches and no paid analyst reports. This review is internal, not an independent audit or legal/compliance advice.
