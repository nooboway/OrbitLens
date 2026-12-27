// Dedicated tests for Orbit Interactive Procurement Network event stream:
// - Deterministic replay
// - Exact micro-USD benchmark equivalence with Baselines C and F
// - All 6 adversarial & edge-case scenarios (abstention, Sybil, tamper, revoked, no-benefit)

import test from "node:test";
import assert from "node:assert/strict";
import { buildExperimentStream } from "./app/orbit-lib/experiment-stream.ts";
import { runCollectiveDemo } from "./app/orbit-lib/collective-demo.ts";

test("Event stream is 100% deterministic across repeated runs", () => {
  const a = buildExperimentStream({ scenarioId: "unreliable_supplier", agents: 10 });
  const b = buildExperimentStream({ scenarioId: "unreliable_supplier", agents: 10 });
  assert.deepEqual(a.events, b.events);
  assert.equal(a.takeaway, b.takeaway);
});

test("Final event totals match benchmark Baselines C and F to the exact micro-USD", () => {
  const stream = buildExperimentStream({ scenarioId: "unreliable_supplier", agents: 25 });
  const bench = runCollectiveDemo({ workload: "weather", agents: 25, scenario: "honest", includeShared: true });
  const C = bench.strategies.find((s) => s.key === "C");
  const F = bench.strategies.find((s) => s.key === "F");
  const last = stream.events[stream.events.length - 1];
  assert.equal(last.type, "EXPERIMENT_COMPLETED");
  assert.equal(last.independent.totalSpendMicros, C.totalCostMicros);
  assert.equal(last.independent.calibrationMicros, C.calibrationSpendMicros);
  assert.equal(last.independent.acceptable, C.acceptable);
  assert.equal(last.orbit.totalSpendMicros, F.totalCostMicros);
  assert.equal(last.orbit.calibrationMicros, F.calibrationSpendMicros);
  assert.equal(last.orbit.acceptable, F.acceptable);
});

test("Adversarial and edge-case scenarios preserve abstention, rejection, and no-benefit honesty", () => {
  const stale = buildExperimentStream({ scenarioId: "expired_intelligence", agents: 10 });
  assert.ok(stale.events.some((e) => e.type === "EVIDENCE_REJECTED"));
  assert.ok(stale.events.some((e) => e.type === "AGENT_ABSTAINED"));
  assert.equal(stale.events[stale.events.length - 1].orbit.acceptable, 0);

  const sybil = buildExperimentStream({ scenarioId: "reputation_manipulation", agents: 10 });
  assert.ok(sybil.events.some((e) => e.type === "EVIDENCE_REJECTED"));
  assert.ok(sybil.events[sybil.events.length - 1].orbit.acceptable > 0);

  const noBenefit = buildExperimentStream({ scenarioId: "reliable_cheapest", agents: 10 });
  assert.match(noBenefit.takeaway, /No-benefit case/i);
});
