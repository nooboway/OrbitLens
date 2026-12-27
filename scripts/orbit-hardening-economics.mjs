// Orbit Final Hardening — Fair Competitive Benchmark (Baselines A–F) & Sensitivity Grid.
// Deterministic synthetic evaluation using the real Orbit decision engine.
// Explicitly compares E (Hardened centralized cache) vs F (Orbit with portable Soroban verification)
// and computes break-even agent count + sensitivity across frequency, failure rates, and registry costs.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { runCollectiveDemo } from "../app/orbit-lib/collective-demo.ts";

const workloads = ["weather", "extraction", "summarize"];
const agentCounts = [1, 2, 3, 5, 10, 25, 50, 100];
const scenarios = ["honest", "untrusted", "sybil", "stale", "degrading"];

const grid = [];
for (const workload of workloads) {
  for (const scenario of scenarios) {
    for (const agents of [1, 5, 25, 100]) {
      const res = runCollectiveDemo({ workload, agents, scenario, includeShared: true });
      grid.push({
        workload,
        scenario,
        agents,
        savingsVsIndependentPct: res.savingsVsIndependentPct,
        honestEFComparison: res.honestEFComparison,
        strategies: res.strategies.map((s) => ({
          key: s.key,
          name: s.name,
          totalCostUsd: s.totalCostUsd,
          totalCostMicros: s.totalCostMicros,
          costPerAcceptableUsd: s.costPerAcceptableUsd,
          costPerAcceptableMicros: s.costPerAcceptableMicros,
          calibrationSpendMicros: s.calibrationSpendMicros,
          verificationOverheadMicros: s.verificationOverheadMicros,
          coordinationOverheadMicros: s.coordinationOverheadMicros,
          registryOverheadMicros: s.registryOverheadMicros,
          acceptable: s.acceptable,
          invalid: s.invalid,
          abstentions: s.abstentions,
          untrustedAccepted: s.untrustedAccepted,
          staleExposed: s.staleExposed,
          decisionLatencyMs: s.decisionLatencyMs,
          independentVerification: s.independentVerification,
          crossOrgPortability: s.crossOrgPortability,
          trustedOperatorDependence: s.trustedOperatorDependence,
        })),
      });
    }
  }
}

// Break-even curve for weather (honest): smallest agent count where Orbit F total cost < Independent C total cost
const breakEvenCurve = agentCounts.map((agents) => {
  const r = runCollectiveDemo({ workload: "weather", agents, scenario: "honest", includeShared: true });
  const C = r.strategies.find((s) => s.key === "C");
  const E = r.strategies.find((s) => s.key === "E");
  const F = r.strategies.find((s) => s.key === "F");
  return {
    agents,
    independentTotalMicros: C.totalCostMicros,
    hardenedCacheTotalMicros: E.totalCostMicros,
    orbitTotalMicros: F.totalCostMicros,
    orbitBeatsIndependent: BigInt(F.totalCostMicros) < BigInt(C.totalCostMicros),
    orbitOverheadVsHardenedCacheMicros: (BigInt(F.totalCostMicros) - BigInt(E.totalCostMicros)).toString(),
  };
});

// Frequency sensitivity (tasks per agent = 5, 20, 50 at 25 agents weather honest)
const frequencySensitivity = [5, 20, 50].map((tasksPerAgent) => {
  const r = runCollectiveDemo({ workload: "weather", agents: 25, scenario: "honest", includeShared: true, tasksPerAgent });
  const C = r.strategies.find((s) => s.key === "C");
  const E = r.strategies.find((s) => s.key === "E");
  const F = r.strategies.find((s) => s.key === "F");
  return {
    tasksPerAgent,
    independentCpaUsd: C.costPerAcceptableUsd,
    hardenedCacheCpaUsd: E.costPerAcceptableUsd,
    orbitCpaUsd: F.costPerAcceptableUsd,
    savingsVsIndependentPct: r.savingsVsIndependentPct,
    registryShareOfOrbitTotalPct: ((Number(F.registryOverheadMicros) / Math.max(1, Number(F.totalCostMicros))) * 100).toFixed(3),
  };
});

const out = {
  generatedAt: new Date().toISOString(),
  classification: "SYNTHETIC_ECONOMIC_BENCHMARK",
  disclaimer:
    "Deterministic synthetic simulation using the real Orbit decision engine. NOT external commercial evidence. Hardened centralized cache (E) receives identical validation and Sybil controls as Orbit (F) and is slightly cheaper; Orbit's incremental advantage over E is independent cross-org verification, portability, and tamper-evident Soroban revocation.",
  configHash: createHash("sha256").update(JSON.stringify({ workloads, agentCounts, scenarios })).digest("hex"),
  breakEven: {
    firstAgentCountOrbitBeatsIndependent: breakEvenCurve.find((x) => x.orbitBeatsIndependent)?.agents ?? null,
    curve: breakEvenCurve,
  },
  frequencySensitivity,
  grid,
};

mkdirSync("docs/orbit/final-hardening/evidence", { recursive: true });
writeFileSync("docs/orbit/final-hardening/evidence/competitive-benchmark-a-f.json", JSON.stringify(out, null, 2));
console.log("COMPETITIVE BENCHMARK A-F GENERATED", JSON.stringify({
  configHash: out.configHash.slice(0, 16),
  breakEvenAgents: out.breakEven.firstAgentCountOrbitBeatsIndependent,
  gridRows: grid.length,
}));
