# Orbit Phase III — Index

Branch `feature/orbit-phase-iii-validation` (local; Phase II checkpoint `phase-ii-checkpoint-fafaaf1` / tag `orbit-phase-ii`; Phase I checkpoint `phase-i-checkpoint-11d0a58` / tag `orbit-phase-i`). Status: free validation + targeted hardening + disabled mainnet pilot preparation complete; paid external pilot **NOT EXECUTED** (no authorization). Recommended direction: **REPOSITION** (procurement assurance & governance layer). See `24-executive-decision.md`.

## Deliverables

| Doc | Topic |
|---|---|
| [00-baseline-verification.md](00-baseline-verification.md) | Branch/checkpoint, reproduced Phase II baseline, discrepancies |
| [01-market-research.md](01-market-research.md) | Independent primary-source research summary |
| [02-competitive-landscape.md](02-competitive-landscape.md) | Capability matrix & differentiation assessment |
| [03-buyer-segments-and-product-thesis.md](03-buyer-segments-and-product-thesis.md) | Buyer segments, 8 thesis questions |
| [04-external-supplier-discovery.md](04-external-supplier-discovery.md) | Fresh free supplier revalidation |
| [05-supplier-equivalence-assessment.md](05-supplier-equivalence-assessment.md) | Workload equivalence & risks |
| [06-experimental-methodology.md](06-experimental-methodology.md) | Frozen design, arms, controls, stopping rules |
| [07-statistical-analysis-plan.md](07-statistical-analysis-plan.md) | Estimands, uncertainty, power/sample realities |
| [08-economic-evaluation-framework.md](08-economic-evaluation-framework.md) | Synthetic counterfactual replay A–E vs Orbit, calibration sensitivity |
| [09-break-even-and-sensitivity-analysis.md](09-break-even-and-sensitivity-analysis.md) | Assumption-driven break-even model |
| [10-delivery-authenticity-and-trust-model.md](10-delivery-authenticity-and-trust-model.md) | Threat model, guarantees, provenance, residual authenticity |
| [11-security-assessment.md](11-security-assessment.md) | Focused internal security review, dependency advisories |
| [12-security-remediation-and-residual-risks.md](12-security-remediation-and-residual-risks.md) | Phase III hardening and residual risks |
| [13-mainnet-pilot-readiness.md](13-mainnet-pilot-readiness.md) | What is ready vs missing; disabled runner; read-only verification |
| [14-pilot-budget-and-authorization.md](14-pilot-budget-and-authorization.md) | Mandatory owner checkpoint package & budget |
| [15-free-validation-results.md](15-free-validation-results.md) | Free validation methods/results/transferability |
| [16-independent-pilot-results.md](16-independent-pilot-results.md) | **NOT EXECUTED** report |
| [17-independent-economic-analysis.md](17-independent-economic-analysis.md) | Evidence tiers, hypothesis outcomes, external gap |
| [18-product-and-integration-assessment.md](18-product-and-integration-assessment.md) | Comprehension, evidence presentation, integration effort |
| [19-commercial-model-and-positioning.md](19-commercial-model-and-positioning.md) | Options A–E, monetization, conflicts, positioning |
| [20-hackathon-eligibility.md](20-hackathon-eligibility.md) | Official rules recheck, unresolved BUIDL path, draft message |
| [21-operational-sustainability.md](21-operational-sustainability.md) | Free-tier, dependencies, recovery, owner workload |
| [22-adversarial-review-and-claim-verification.md](22-adversarial-review-and-claim-verification.md) | Internal adversarial claim matrix |
| [23-final-acceptance-and-regression.md](23-final-acceptance-and-regression.md) | Final tests/integrity verification |
| [24-executive-decision.md](24-executive-decision.md) | Gates, REPOSITION decision, owner decisions |

## Evidence / artifacts

- `evidence/research-sources.json` — primary research sources S01–S21 with URLs, access date, maturity, limitations, relevance
- `evidence/supplier-registry.json`, `evidence/workload-specifications.json` — fresh free preflight (2026-12-26)
- `evidence/economic-evaluation.json`, `evidence/break-even-analysis.json` — synthetic replay + break-even model (deterministic)
- `evidence/mainnet-readonly-reference-tx.json` — public mainnet reference tx read-only verification (not Orbit purchase)
- `evidence/mainnet-pilot-dry-run.json`, `evidence/mainnet-pilot-refusal.json` — disabled runner evidence
- `evidence/rpc-verification-phase-ii-evidence.json` — read-only re-verification of Phase II testnet txs
- `evidence/degraded-dependencies.json`, `evidence/browser-screenshots/`, `evidence/browser-acceptance-report.txt` — Phase III test outputs
- `experiment/preregistration.json`, `experiment/dataset-manifest.json`, `experiment/dataset-v1.json`, `experiment/mainnet-pilot-config.example.json`

## Scripts / tests added in Phase III

- `app/orbit-lib/rate-limit.ts`, `app/orbit-lib/mainnet-verification.ts`, `app/orbit-lib/pilot-controls.ts`
- `scripts/orbit-phase3-suppliers.mjs` (`npm run preflight:orbit:phase3`)
- `scripts/orbit-phase3-economics.mjs` (`npm run eval:orbit:phase3`)
- `scripts/orbit-phase3-experiment-files.mjs` (`npm run experiment:orbit:phase3`)
- `scripts/orbit-mainnet-pilot.mjs` (`npm run pilot:orbit:dry-run`; `--execute` disabled/refuses)
- `orbit-phase3-controls-test.mjs`, `orbit-phase3-rate-limit-api-test.mjs` (`npm run test:orbit:phase3`)

Owner review package: `docs/orbit/phase-iii/owner-review/` and copied to `C:\Users\dev\Downloads\Orbit-Phase-III-Review\` (verified paths in final response).
