# Phase D — Fair Competitive Benchmark (Baselines A through F)

**Script:** [scripts/orbit-hardening-economics.mjs](file:///C:/Users/dev/OrbitLens/scripts/orbit-hardening-economics.mjs)  
**Artifact:** [competitive-benchmark-a-f.json](file:///C:/Users/dev/OrbitLens/docs/orbit/final-hardening/evidence/competitive-benchmark-a-f.json) (`configHash: 9f5cc04b7ec820d4`)  
**Classification:** Deterministic synthetic benchmark using the real Orbit decision engine (NOT external commercial evidence).

## 1. Answering the Centralized Cache Objection
Comparing Orbit only against a naive unverified cache (Baseline D) is unfair. We therefore implemented **Baseline E (Hardened Centralized Cache)** with **identical** server-side validation, freshness cutoffs, deduplication, and Sybil/concentration controls as **Baseline F (Orbit)**, differing only in that E operates as a single trusted database without Soroban commitment/storage fees.

## 2. Six-Baseline Comparison (Weather Workload, 100 Agents, Honest, 20 Tasks/Agent, 40-Attempt Calibration)

| Baseline | Total Cost | Cost / Acceptable | Acceptable / Abstained | Registry Cost | Decision Latency | Independent Verify | Cross-Org Portable | Trusted Operator Dependence |
|---|---:|---:|---:|---:|---:|---|---|---|
| **A: Cheapest eligible** | \$2.0020 | \$0.003439 | 582 / 0 | \$0 | 2 ms | No | No | None (local) |
| **B: Agent402-order approx.** | \$5.2020 | \$0.003998 | 1,301 / 0 | \$0 | 18 ms | No | No | Router operator |
| **C: Independent calibrated** | \$23.0418 | \$0.013756 | 1,675 / 240 | \$0 | 4 ms | No | No | None (local) |
| **D: Basic central cache** | \$3.2061 | \$0.001688 | 1,899 / 0 | \$0 | 12 ms | No | No | Single central operator |
| **E: Hardened central cache** | **\$3.2188** | **\$0.001693** | **1,901 / 0** | \$0 | 28 ms | No | No | Single central operator |
| **F: Orbit (verifiable)** | **\$3.2443** | **\$0.001706** | **1,901 / 0** | \$0.0254 | 65 ms | **Yes (Soroban)** | **Yes** | **Reduced (on-chain commitment & revocation)** |

## 3. Adversarial & No-Benefit Scenarios
- **Untrusted fake claims (Weather, 25 agents)**: Basic cache D is poisoned (\$0.004747/acceptable, 150 acceptable). Both Hardened Cache E (\$0.002009) and Orbit F (\$0.002024) reject fake claims and deliver **477 acceptable outcomes** (85.14% lower CPA than Independent C's \$0.013618).
- **Sybil burst (Weather, 25 agents)**: Same result — D is poisoned; E and F cap Sybil bursts and preserve 477 acceptable outcomes.
- **Stale history after supplier degradation (Weather, 25 agents)**: D spends on stale history (\$0.022214/acceptable, 460 abstained). E and F exclude expired observations and abstain safely (500 abstained, \$0 bad task spend — honest completion trade-off).
- **No-benefit case (Extraction, 100 agents, cheapest already reliable)**: Cheapest A (\$0.000821/acceptable) beats D (\$0.000881), E (\$0.000884), and F (\$0.000897). Orbit provides **no economic benefit** when the cheapest supplier is already reliable.

## 4. Honest Differentiation Conclusion
Orbit's advantage is **economic relative to independent calibration (C)** (up to **87.60%** lower CPA at 100 agents, break-even at **2 agents**) and **portability + independent verifiability relative to a hardened centralized cache (E)**. When all agents belong to one company that trusts its own database, **Baseline E is slightly more economical (by ~0.78%)**. Orbit (F) is justified when separate organizations require tamper-evident cross-org verification and public revocation without trusting a single mutable database operator.
