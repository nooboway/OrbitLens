// SIMULATED controlled evaluation using the real Orbit decision engine.
// This is NOT external market evidence and NOT a paid pilot. It exercises the
// preregistered arm/baseline/savings definitions on deterministic synthetic
// suppliers with fixed calibration outcomes and sampled trial outcomes.
// Genuine on-chain controlled testnet evidence lives in testnet-lifecycle.json.
import { writeFileSync, mkdirSync } from "node:fs";
import {
  ALGORITHM_VERSION,
  evaluateOffers,
  assessPerformance,
  computeRealizedSavings,
  usdToMicros,
  formatMicrosUsd,
} from "../app/orbit-lib/engine.ts";

const SEED = 20261225;
const TRIALS = 400;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const offer = (o) => ({
  capabilityId: o.capabilityId,
  acceptanceValidatorId: "v1",
  method: "GET",
  route: "/run",
  feesMicros: "0",
  network: "stellar:testnet",
  protocol: "x402",
  active: true,
  source: "orbit-registry",
  ...o,
});
const policy = {
  minEvidence: 20,
  allowedNetworks: ["stellar:testnet"],
  allowedProtocols: ["x402"],
  approvalThresholdMicros: usdToMicros("0.01"),
  maxAttempts: 2,
  allowExploration: true,
  explorationCapMicros: usdToMicros("0.005"),
  dailyBudgetMicros: usdToMicros("5"),
};

const workloads = [
  {
    id: "W1-weather",
    name: "Weather current conditions (synthetic)",
    offers: [
      offer({ id: "w1-cheap-flaky", supplierId: "sim-flaky", supplierName: "Sim Flaky", origin: "https://sim-flaky.invalid", capabilityId: "weather.current", priceMicros: usdToMicros("0.001"), source: "agent402", nativeRank: 1, p: 0.3, calibration: [1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0] }),
      offer({ id: "w1-mid", supplierId: "sim-mid", supplierName: "Sim Mid", origin: "https://sim-mid.invalid", capabilityId: "weather.current", priceMicros: usdToMicros("0.0026"), source: "agent402", nativeRank: 0, p: 0.65, calibration: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0] }),
      offer({ id: "w1-reliable", supplierId: "sim-reliable", supplierName: "Sim Reliable", origin: "https://sim-reliable.invalid", capabilityId: "weather.current", priceMicros: usdToMicros("0.0015"), source: "orbit-registry", p: 0.95, calibration: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0] }),
    ],
    trueCostPerAcceptableMicros: (o) => Math.round(Number(o.priceMicros) / o.p),
  },
  {
    id: "W2-extraction",
    name: "Structured web extraction (synthetic)",
    offers: [
      offer({ id: "w2-cheap-reliable", supplierId: "sim-cheap-good", supplierName: "Sim Cheap Good", origin: "https://sim-cheap-good.invalid", capabilityId: "page.extract", priceMicros: usdToMicros("0.0008"), source: "agent402", nativeRank: 0, p: 0.97, calibration: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0] }),
      offer({ id: "w2-pricey", supplierId: "sim-pricey", supplierName: "Sim Pricey", origin: "https://sim-pricey.invalid", capabilityId: "page.extract", priceMicros: usdToMicros("0.002"), source: "orbit-registry", p: 0.99, calibration: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1] }),
    ],
    trueCostPerAcceptableMicros: (o) => Math.round(Number(o.priceMicros) / o.p),
  },
  {
    id: "W3-summarize",
    name: "Summarization (synthetic)",
    offers: [
      offer({ id: "w3-cheap-unreliable", supplierId: "sim-unreliable", supplierName: "Sim Unreliable", origin: "https://sim-unreliable.invalid", capabilityId: "summarize", priceMicros: usdToMicros("0.001"), source: "agent402", nativeRank: 0, p: 0.4, calibration: [1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0] }),
      offer({ id: "w3-premium", supplierId: "sim-premium", supplierName: "Sim Premium", origin: "https://sim-premium.invalid", capabilityId: "summarize", priceMicros: usdToMicros("0.0014"), source: "orbit-registry", p: 0.9, calibration: [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0] }),
    ],
    trueCostPerAcceptableMicros: (o) => Math.round(Number(o.priceMicros) / o.p),
  },
];

const results = {
  label: "SIMULATED — synthetic suppliers, not external market evidence, not a paid pilot",
  algorithmVersion: ALGORITHM_VERSION,
  generatedAt: new Date().toISOString(),
  seed: SEED,
  trialsPerArm: TRIALS,
  methodology: {
    calibration: "Deterministic 20-attempt outcomes per supplier (minEvidence=20) before comparative trials; calibration outcomes are fixed synthetic fixtures. Phase II's interval-overlap rule means small calibration samples (e.g. 3 or 10) often produce NO_MEANINGFUL_DIFFERENCE and no automatic recommendation.",
    trials: "Each arm executes one single-attempt purchase per trial according to its pre-registered selection rule. Outcomes are Bernoulli draws at each supplier's fixed synthetic true acceptable probability. Retries are not simulated at execution; retry expectation enters Orbit ranking.",
    arms: {
      A: "Baseline A: cheapest hard-eligible offer (from engine decision.baselines.cheapestEligible).",
      B: "Baseline B: first eligible Agent402 offer in native /api/route order (engine decision.baselines.agent402Native).",
      C: "Orbit: engine recommendation (proven outcome-adjusted, else bounded exploration); supplier performance updates after each verified synthetic outcome.",
    },
    savings: "Realized arm savings computed with engine computeRealizedSavings from arm-level observed total cost and acceptable counts vs baseline A; directional only.",
  },
  workloads: [],
};

function summarizeArm(offerObj, rng, p) {
  return { offerId: offerObj.id, priceMicros: String(offerObj.priceMicros), p, n: TRIALS };
}

for (const w of workloads) {
  const rng = mulberry32(SEED + w.id.length * 101);
  const capId = w.offers[0].capabilityId;
  // Reference decision (no performance needed for hard-eligible baselines).
  const refDecision = evaluateOffers({
    requisition: { id: "sim-ref", orgId: "sim", createdBy: "sim", capabilityId: capId, taskSpec: { text: "synthetic" }, acceptanceCriteria: { validatorId: "v1" }, budgetMicros: usdToMicros("0.05"), maxAttempts: 2, policy },
    offers: w.offers,
    performance: [],
    nowIso: "2026-12-25T00:00:00.000Z",
  });
  const baselineAOfferId = refDecision.baselines.cheapestEligible.offerId;
  const baselineBOfferId = refDecision.baselines.agent402Native.offerId;
  if (!baselineAOfferId || !baselineBOfferId) throw Error("baseline missing for " + w.id);
  const byId = new Map(w.offers.map((o) => [o.id, o]));

  // Orbit calibration performance (fixed calibration outcomes).
  const performance = w.offers.map((o) => ({
    supplierId: o.supplierId, capabilityId: capId,
    nAcceptable: o.calibration.filter((x) => x === 1).length,
    nInvalid: o.calibration.filter((x) => x === 0).length,
    nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0",
  }));

  const arms = {
    baselineA: { offerId: baselineAOfferId, cost: 0n, acceptable: 0, trials: 0 },
    baselineB: { offerId: baselineBOfferId, cost: 0n, acceptable: 0, trials: 0 },
    orbit: { cost: 0n, acceptable: 0, trials: 0, offerCounts: {}, decisionsByKind: { proven: 0, exploration: 0, none: 0 }, calibrationPerformance: performance.map((p) => ({ ...p })) },
  };
  // Baseline A and B run identically over independent outcome draws.
  for (const [armKey, offerId] of [["baselineA", baselineAOfferId], ["baselineB", baselineBOfferId]]) {
    const o = byId.get(offerId);
    const r = mulberry32(SEED + w.id.length * 977 + (armKey === "baselineA" ? 1 : 2));
    for (let t = 0; t < TRIALS; t++) {
      arms[armKey].cost += BigInt(o.priceMicros);
      if (r() < o.p) arms[armKey].acceptable++;
      arms[armKey].trials++;
    }
  }
  // Orbit arm: decide each trial from current performance, then observe outcome and update.
  const req = { id: "sim", orgId: "sim", createdBy: "sim", capabilityId: capId, taskSpec: { text: "synthetic" }, acceptanceCriteria: { validatorId: "v1" }, budgetMicros: usdToMicros("0.05"), maxAttempts: 2, policy };
  const rngOrbit = mulberry32(SEED + w.id.length * 977 + 3);
  const decisionSample = [];
  for (let t = 0; t < TRIALS; t++) {
    const d = evaluateOffers({ requisition: req, offers: w.offers, performance, nowIso: "2026-12-25T00:00:00.000Z" });
    const offerId = d.recommendedOfferId;
    if (!offerId) { arms.orbit.decisionsByKind.none++; continue; }
    const o = byId.get(offerId);
    arms.orbit.decisionsByKind[d.recommendationKind]++;
    arms.orbit.offerCounts[offerId] = (arms.orbit.offerCounts[offerId] || 0) + 1;
    const acceptable = rngOrbit() < o.p;
    arms.orbit.cost += BigInt(o.priceMicros);
    arms.orbit.trials++;
    if (acceptable) arms.orbit.acceptable++;
    const p = performance.find((x) => x.supplierId === o.supplierId);
    if (acceptable) p.nAcceptable++; else p.nInvalid++;
    if (t === 0) decisionSample.push({ trial: 0, recommendedOfferId: offerId, kind: d.recommendationKind, status: d.status, summary: d.summary });
  }
  const perfReport = (arm) => ({
    offerIds: arm.offerId ? [arm.offerId] : Object.keys(arm.offerCounts),
    trials: arm.trials,
    totalCostMicros: arm.cost.toString(),
    acceptable: arm.acceptable,
    acceptableRate: arm.trials ? Number((arm.acceptable / arm.trials).toFixed(4)) : null,
    costPerAcceptableMicros: arm.acceptable ? (arm.cost / BigInt(arm.acceptable)).toString() : null,
    costPerAcceptableUsd: arm.acceptable ? formatMicrosUsd((arm.cost / BigInt(arm.acceptable)).toString()) : null,
  });
  const a = perfReport(arms.baselineA);
  const b = perfReport(arms.baselineB);
  const c = perfReport(arms.orbit);
  const savA = computeRealizedSavings({ orbitCostMicros: arms.orbit.cost.toString(), orbitAcceptable: arms.orbit.acceptable, baselineKind: "cheapest_eligible", baselineCostMicros: arms.baselineA.cost.toString(), baselineAcceptable: arms.baselineA.acceptable, notes: ["SIMULATED arm-level aggregate vs Baseline A."] });
  const savB = computeRealizedSavings({ orbitCostMicros: arms.orbit.cost.toString(), orbitAcceptable: arms.orbit.acceptable, baselineKind: "agent402_native", baselineCostMicros: arms.baselineB.cost.toString(), baselineAcceptable: arms.baselineB.acceptable, notes: ["SIMULATED arm-level aggregate vs Baseline B."] });
  const marginA = savA.realizedSavingsPct == null ? null : Number(savA.realizedSavingsPct);
  const marginB = savB.realizedSavingsPct == null ? null : Number(savB.realizedSavingsPct);
  results.workloads.push({
    id: w.id,
    name: w.name,
    candidates: w.offers.map((o) => ({ offerId: o.id, supplierId: o.supplierId, source: o.source, nativeRank: o.nativeRank ?? null, priceMicros: o.priceMicros, trueP: o.p, trueCostPerAcceptableMicros: String(w.trueCostPerAcceptableMicros(o)), calibrationOutcomes: o.calibration })),
    referenceDecision: {
      status: refDecision.status,
      baselineAOfferId,
      baselineBOfferId,
      baselineAAttemptCostMicros: refDecision.baselines.cheapestEligible.attemptCostMicros,
      baselineBAttemptCostMicros: refDecision.baselines.agent402Native.attemptCostMicros,
    },
    arms: { baselineA: a, baselineB: b, orbit: { ...c, offerCounts: arms.orbit.offerCounts, decisionKinds: arms.orbit.decisionsByKind } },
    orbitDecisionSample: decisionSample,
    realizedSavingsVsA: savA,
    realizedSavingsVsB: savB,
    meetsMarginVsBoth: marginA != null && marginB != null && marginA >= 15 && marginB >= 15,
  });
}

results.summary = {
  workloads: results.workloads.length,
  meetsPreRegisteredMarginOnAtLeast2of3: results.workloads.filter((w) => w.meetsMarginVsBoth).length >= 2,
  marginThresholdPct: 15,
  workloadsMeetingMargin: results.workloads.filter((w) => w.meetsMarginVsBoth).map((w) => w.id),
  interpretation: "Directional simulation only. It shows the mechanism can reduce cost per acceptable outcome when the cheapest supplier is unreliable and cold-start calibration identifies a better supplier; it also shows no advantage when the cheapest supplier is already reliable. External Agent402 market pilot has NOT been run (blocked pending explicit mainnet expenditure authorization).",
};
mkdirSync("docs/orbit/evidence", { recursive: true });
writeFileSync("docs/orbit/evidence/controlled-evaluation.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify({ summary: results.summary, workloads: results.workloads.map((w) => ({ id: w.id, A: w.arms.baselineA.costPerAcceptableUsd, B: w.arms.baselineB.costPerAcceptableUsd, C: w.arms.orbit.costPerAcceptableUsd, savingsVsA: w.realizedSavingsVsA.realizedSavingsPct, savingsVsB: w.realizedSavingsVsB.realizedSavingsPct, meets: w.meetsMarginVsBoth })) }, null, 2));
