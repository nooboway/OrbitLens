# 09 — Break-even and Sensitivity Analysis

Model output: `evidence/break-even-analysis.json` (`scripts/orbit-phase3-economics.mjs`). **Assumption-driven sensitivity model — not a forecast or market average.**

## Model

For purchase cost per call `c`, baseline invalid rate `fB`, Orbit invalid rate `fO = fB × (1 − relative reduction)`, validation overhead per call `v = $0.00005`:
- Baseline cost per acceptable ≈ `c / (1 − fB)` (geometric attempts until success, no retry cap, rework beyond retry excluded).
- Orbit cost per acceptable ≈ `c / (1 − fO) + v`.
- Saving per acceptable `s = baseline CPA − orbit CPA` (negative when reduction=0 due validation overhead).
- Monthly fixed cost = operating cost (`$0 / $25 / $100` scenarios) + amortized one-time integration + calibration (`($0 / $500 / $2000 + $0.32) / 12`).
- Net monthly benefit = `s × volume − monthlyFixed`; break-even tasks = `ceil(monthlyFixed / s)` if `s > 0` else never.
- Volumes: 100, 1,000, 10,000, 100,000, 1,000,000 requests/month. Costs: $0.002, $0.004, $0.008, $0.05 per call. Baseline invalid rates 10%, 25%, 50%; relative invalid reduction 0, 30%, 50%, 70%.
- Excluded from model: payment network fees (tiny on Stellar), failed-payment write-offs, refunds, model-quality variation, labor/engineering maintenance beyond integration, support/security compliance costs, and value of governance/audit benefits. If those are included, Orbit looks worse economically; governance value must be assessed separately.

## Representative results at c = $0.004, monthly fixed $67.19 ($25 operating + $500 integration and calibration amortized over 12 months), volume 10,000/month

| Baseline invalid rate | Relative invalid reduction | Saving per acceptable | Net monthly benefit at 10k calls | Break-even tasks/month |
|---|---|---|---|---|
| 10% | 0% | −$0.00005 | −$67.19 | never |
| 10% | 30% | +$0.000093 | −$65.76 | ~714,000 |
| 10% | 50% | +$0.000184 | −$64.85 | ~362,600 |
| 10% | 70% | +$0.000271 | −$63.99 | ~246,300 |
| 25% | 0% | −$0.00005 | −$67.19 | never |
| 25% | 30% | +$0.000435 | −$62.34 | ~153,400 |
| 25% | 50% | +$0.000712 | −$59.57 | ~93,700 |
| 25% | 70% | +$0.000959 | −$57.10 | ~69,500 |

At zero fixed cost and cost $0.004:
- 10% baseline failure, 70% reduction: saving ~$0.00027/call → break-even ~0 (positive at any volume with zero overhead), but 10k/month yields only ~$2.70/month benefit — negligible.
- 50% baseline failure, 50% reduction: saving ~$0.002/call → ~$20/month at 10k, ~$2,000/month at 1M before fixed overhead.
- At cost $0.05/call and 50% baseline failure/50% reduction, saving ~$0.025/call: ~$250/month at 10k calls, ~$25,000/month at 1M — positive at lower volumes, but high per-call prices with high failures must be demonstrated, and Orbit does not yet have external evidence.

## Conditions where Orbit generates value vs costs more

**Positive economic value plausible only if all hold:** (1) multiple substitutable suppliers; (2) failure/invalid-delivery rate materially high (e.g., ≥25–50%) and costly relative to call price; (3) Orbit reliably reduces failure rate (≥30–50%) or selects better supplier without frequent abstention; (4) volume high enough (tens of thousands to hundreds of thousands of calls/month for sub-cent calls) or call price high enough ($0.05+) to amortize calibration/integration/operating costs; (5) evidence collection cost/overhead remains small. None of these is established for external suppliers.

**Negligible value:** low failure rates (≤10%), tiny savings per call at 10k/month (cents to a few dollars), reliable cheapest supplier already adequate (cf. synthetic W2 where Orbit ties A evaluation-only and loses all-in due calibration).

**Costs more than simple routing:** calibration overhead ($0.24–$0.32 per workload), abstention causing no purchase/operational friction, validation compute/engineering/maintenance, integration cost ($500–$2,000 assumption), and cases where simple failover or fixed supplier (Baseline B/D) captures most of the benefit (synthetic W1/W3 B/D best).

**Governance benefits could justify adoption despite limited direct savings:** unauthorized-spend prevention, prompt-injection risk mitigation (AgentKit explicitly lacks caps/approvals/allowlists), audit evidence, separation of duties, supplier allowlists. Those benefits are not monetized in this model and require buyer validation; they support a repositioning toward procurement assurance/governance. Even there, Kong/AP2/Stripe SPT/Skyfire/Zip offer adjacent capabilities.

## Verdict

At observed preflight prices ($0.004–$0.008 per extraction call), direct economic savings from outcome-adjusted selection are **small per call and easily outweighed by calibration, integration and operational overhead** unless failure rates are high and volume is large. Phase III has no external evidence that these conditions hold. Break-even cannot be claimed; the model identifies what would need to be true.
