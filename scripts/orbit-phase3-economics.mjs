// Phase III economic evaluation framework (DETERMINISTIC SYNTHETIC REPLAY).
// Not live external evidence. Replays a fixed synthetic supplier-task response
// matrix across policies A-E and Orbit, includes calibration/exploration
// expenditure where a policy uses it, and produces a transparent break-even
// sensitivity model. Result is labelled counterfactual/synthetic throughout.
import { writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { evaluateOffers, usdToMicros, formatMicrosUsd, ALGORITHM_VERSION } from "../app/orbit-lib/engine.ts";
import { stableStringify } from "../app/orbit-lib/engine.ts";

const SEED = 20261226;
const TASKS = 400;
const CALIBRATION_ATTEMPTS = 20;
const MIN_EVIDENCE = 20;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PRICE = (usd) => usdToMicros(usd);
const workloads = [
  {
    id: "W1-weather-synthetic", title: "Weather current conditions (synthetic)",
    suppliers: [
      { id: "w1-cheap-flaky", supplierId: "sim-flaky", name: "Sim Flaky", source: "agent402", nativeRank: 1, priceMicros: PRICE("0.001"), p: 0.30 },
      { id: "w1-mid", supplierId: "sim-mid", name: "Sim Mid", source: "agent402", nativeRank: 0, priceMicros: PRICE("0.0026"), p: 0.65 },
      { id: "w1-reliable", supplierId: "sim-reliable", name: "Sim Reliable", source: "orbit-registry", priceMicros: PRICE("0.0015"), p: 0.95 },
    ],
  },
  {
    id: "W2-extraction-synthetic", title: "Structured extraction (synthetic)",
    suppliers: [
      { id: "w2-cheap-reliable", supplierId: "sim-cheap-good", name: "Sim Cheap Good", source: "agent402", nativeRank: 0, priceMicros: PRICE("0.0008"), p: 0.97 },
      { id: "w2-pricey", supplierId: "sim-pricey", name: "Sim Pricey", source: "orbit-registry", priceMicros: PRICE("0.002"), p: 0.99 },
    ],
  },
  {
    id: "W3-summarize-synthetic", title: "Summarization (synthetic)",
    suppliers: [
      { id: "w3-cheap-unreliable", supplierId: "sim-unreliable", name: "Sim Unreliable", source: "agent402", nativeRank: 0, priceMicros: PRICE("0.001"), p: 0.40 },
      { id: "w3-premium", supplierId: "sim-premium", name: "Sim Premium", source: "orbit-registry", priceMicros: PRICE("0.0014"), p: 0.90 },
    ],
  },
];
const policy = {
  minEvidence: MIN_EVIDENCE, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["x402"],
  approvalThresholdMicros: PRICE("0.01"), maxAttempts: 1, allowExploration: false,
  explorationCapMicros: "0", dailyBudgetMicros: PRICE("100"),
};
const offerFor = (w, s) => ({
  id: s.id, supplierId: s.supplierId, supplierName: s.name, origin: `https://${s.supplierId}.invalid`,
  capabilityId: w.id, acceptanceValidatorId: "v1", method: "GET", route: "/run", feesMicros: "0",
  network: "stellar:testnet", protocol: "x402", active: true, source: s.source, nativeRank: s.nativeRank, priceMicros: s.priceMicros,
});
const latencyMs = (rng, p) => Math.round(250 + rng() * 700 + (rng() < (1 - p) ? 400 : 0));
function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function percentile(a, q) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; }

function simulate(w, calibration, matrix) {
  const byId = new Map(w.suppliers.map((s) => [s.id, s]));
  // Shared calibration expenditure used by C (empirical best) and Orbit.
  const calibrationSpend = w.suppliers.reduce((sum, s) => sum + BigInt(s.priceMicros) * BigInt(CALIBRATION_ATTEMPTS), 0n);
  const empirical = w.suppliers.map((s) => {
    const c = calibration[s.id];
    return { id: s.id, cpa: c.acceptable > 0 ? (BigInt(s.priceMicros) * BigInt(CALIBRATION_ATTEMPTS)) / BigInt(c.acceptable) : null };
  }).filter((x) => x.cpa !== null).sort((a, b) => a.cpa < b.cpa ? -1 : a.cpa > b.cpa ? 1 : a.id.localeCompare(b.id));
  const cheapest = [...w.suppliers].sort((a, b) => BigInt(a.priceMicros) < BigInt(b.priceMicros) ? -1 : BigInt(a.priceMicros) > BigInt(b.priceMicros) ? 1 : a.id.localeCompare(b.id))[0];
  const fixedRule = "second-lowest listed price (stable id tie-break)";
  const sortedPrice = [...w.suppliers].sort((a, b) => BigInt(a.priceMicros) < BigInt(b.priceMicros) ? -1 : BigInt(a.priceMicros) > BigInt(b.priceMicros) ? 1 : a.id.localeCompare(b.id));
  const fixed = sortedPrice[Math.min(1, sortedPrice.length - 1)];
  const oracle = [...w.suppliers].sort((a, b) => (Number(a.priceMicros) / a.p) - (Number(b.priceMicros) / b.p))[0];
  const arms = {};
  const blank = (extra = {}) => ({ cost: 0n, calibration: 0n, attempts: 0, acceptable: 0, invalid: 0, unknown: 0, switches: 0, abstentions: 0, latencies: [], baselineSavingPct: null, ...extra });

  function runFixedPolicy(key, pick, opts = {}) {
    const r = blank({ usesCalibration: opts.usesCalibration === true });
    r.calibration = r.usesCalibration ? calibrationSpend : 0n;
    let last = null;
    for (let t = 0; t < TASKS; t++) {
      const s = pick(t, r);
      if (!s) { r.abstentions++; continue; }
      if (last !== s.id) { if (last !== null) r.switches++; last = s.id; }
      const outcome = matrix[t][s.id];
      r.attempts++;
      r.cost += BigInt(s.priceMicros);
      if (outcome.acceptable) r.acceptable++; else r.invalid++;
      r.latencies.push(outcome.latencyMs);
    }
    r.totalCost = r.cost + r.calibration;
    arms[key] = r;
  }
  // A cheapest eligible
  runFixedPolicy("baselineA_cheapest", () => cheapest);
  // B fixed supplier
  runFixedPolicy("baselineB_fixed", () => fixed);
  // C empirical best from the same calibration evidence
  runFixedPolicy("baselineC_empiricalBest", () => byId.get(empirical[0]?.id) ?? cheapest, { usesCalibration: true });
  // D simple failover: cheapest; switch after 2 consecutive failures to next cheapest
  {
    const r = blank({ usesCalibration: false });
    let idx = 0, streak = 0, last = null;
    for (let t = 0; t < TASKS; t++) {
      const s = sortedPrice[idx % sortedPrice.length];
      if (last !== s.id) { if (last !== null) r.switches++; last = s.id; }
      const outcome = matrix[t][s.id];
      r.attempts++; r.cost += BigInt(s.priceMicros); r.latencies.push(outcome.latencyMs);
      if (outcome.acceptable) { r.acceptable++; streak = 0; } else { r.invalid++; streak++; if (streak >= 2) { idx++; streak = 0; } }
    }
    r.totalCost = r.cost; arms.baselineD_simpleFailover = r;
  }
  // E oracle reference (not deployable)
  runFixedPolicy("oracleE_reference", () => oracle);
  arms.oracleE_reference.note = "Retrospective oracle using true synthetic p; NOT a deployable baseline.";

  // Orbit: real engine with conservative Wilson lower bound + overlap abstention; learns from executed outcomes.
  {
    const r = blank({ usesCalibration: true });
    r.calibration = calibrationSpend;
    const perf = w.suppliers.map((s) => ({
      supplierId: s.supplierId, capabilityId: w.id,
      nAcceptable: calibration[s.id].acceptable, nInvalid: calibration[s.id].invalid, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0",
    }));
    let last = null;
    const offers = w.suppliers.map((s) => offerFor(w, s));
    for (let t = 0; t < TASKS; t++) {
      const req = { id: `task-${t}`, orgId: "sim", createdBy: "sim", capabilityId: w.id, taskSpec: { t }, acceptanceCriteria: { validatorId: "v1" }, budgetMicros: PRICE("0.05"), maxAttempts: 1, policy };
      const d = evaluateOffers({ requisition: req, offers, performance: perf.map((x) => ({ ...x })), nowIso: "2026-12-26T00:00:00.000Z" });
      const chosenId = d.recommendedOfferId;
      if (!chosenId) { r.abstentions++; continue; }
      const s = byId.get(chosenId);
      if (last !== s.id) { if (last !== null) r.switches++; last = s.id; }
      const outcome = matrix[t][s.id];
      r.attempts++; r.cost += BigInt(s.priceMicros); r.latencies.push(outcome.latencyMs);
      if (outcome.acceptable) r.acceptable++; else r.invalid++;
      const ps = perf.find((x) => x.supplierId === s.supplierId);
      if (outcome.acceptable) ps.nAcceptable++; else ps.nInvalid++;
    }
    r.totalCost = r.cost + r.calibration;
    arms.orbit = r;
  }
  const report = {};
  const cpaA = arms.baselineA_cheapest.acceptable > 0 ? (arms.baselineA_cheapest.totalCost + 0n) / BigInt(arms.baselineA_cheapest.acceptable) : null;
  for (const [key, r] of Object.entries(arms)) {
    const cpa = r.acceptable > 0 ? r.totalCost / BigInt(r.acceptable) : null;
    const evalCpa = r.acceptable > 0 ? r.cost / BigInt(r.acceptable) : null;
    const savingPct = cpa !== null && cpaA !== null && cpaA > 0n ? ((Number(cpaA - cpa) / Number(cpaA)) * 100).toFixed(2) : null;
    report[key] = {
      attempts: r.attempts, acceptable: r.acceptable, invalid: r.invalid, unknown: r.unknown,
      acceptableRate: r.attempts ? Number((r.acceptable / r.attempts).toFixed(4)) : null,
      abstentions: r.abstentions, abstentionRate: Number((r.abstentions / TASKS).toFixed(4)),
      totalTaskCompletionRate: Number((r.acceptable / TASKS).toFixed(4)),
      evaluationSpendMicros: r.cost.toString(), calibrationSpendMicros: r.calibration.toString(), totalCostMicros: r.totalCost.toString(),
      costPerAcceptableMicros: cpa === null ? null : cpa.toString(),
      costPerAcceptableUsd: cpa === null ? null : formatMicrosUsd(cpa),
      evaluationOnlyCostPerAcceptableUsd: evalCpa === null ? null : formatMicrosUsd(evalCpa),
      medianLatencyMs: median(r.latencies), p90LatencyMs: percentile(r.latencies, 0.9),
      switches: r.switches, policyViolations: 0, usesCalibration: r.usesCalibration === true,
      savingVsA_AllInPct: savingPct, note: r.note,
    };
  }
  return {
    id: w.id, title: w.title,
    suppliers: w.suppliers.map((s) => ({ id: s.id, supplierId: s.supplierId, priceMicros: s.priceMicros, trueP: s.p, trueCostPerAcceptableUsd: formatMicrosUsd(Math.round(Number(s.priceMicros) / s.p)), calibrationOutcomes: calibration[s.id] })),
    calibrationDraws: Object.fromEntries(w.suppliers.map((s) => [s.id, calibration[s.id].sequence])),
    calibrationSpendMicros: calibrationSpend.toString(),
    empiricalBestFromCalibration: empirical[0] ? empirical[0].id : null,
    fixedSupplierRule: fixedRule, fixedSupplierId: fixed.id, oracleSupplierId: oracle.id,
    policies: report,
  };
}

const results = {
  label: "DETERMINISTIC SYNTHETIC COUNTERFACTUAL REPLAY — NOT EXTERNAL MARKET EVIDENCE",
  algorithmVersion: ALGORITHM_VERSION, seed: SEED, tasksPerWorkload: TASKS, calibrationAttemptsPerSupplier: CALIBRATION_ATTEMPTS, minEvidence: MIN_EVIDENCE,
  generatedAt: new Date().toISOString(),
  methodology: {
    supplierResponses: "Fixed synthetic matrix generated once per task x supplier from each supplier's stated true acceptable probability and latency model; the same matrix is replayed across policies. This is counterfactual replay, not independently executed live purchasing and not real supplier data.",
    calibration: "Each supplier receives 20 synthetic calibration attempts drawn from true p before evaluation; calibration expenditure is charged to policies that use it (Baseline C and Orbit). Baseline A/B/D need no calibration.",
    baselines: {
      A: "Cheapest eligible listed price, no outcome evidence.",
      B: "Fixed supplier = second-lowest listed price (stable id tie-break), established before evaluation.",
      C: "Empirical best supplier by observed calibration cost per acceptable outcome (same 20-attempt calibration as Orbit).",
      D: "Simple failover: start cheapest; switch to next cheapest after 2 consecutive invalid deliveries.",
      E: "Oracle reference: supplier with lowest true synthetic cost per acceptable outcome; retrospective, NOT deployable.",
      Orbit: "Real Orbit decision engine with Wilson 95% lower bound, minEvidence 20, NO_MEANINGFUL_DIFFERENCE abstention on overlapping intervals, learning from executed outcomes.",
    },
  },
  workloads: [],
};
const matrices = new Map();
for (const w of workloads) {
  const rngCal = mulberry32(SEED + w.id.length * 313);
  const calibration = {};
  for (const s of w.suppliers) {
    const seq = [];
    for (let i = 0; i < CALIBRATION_ATTEMPTS; i++) seq.push(rngCal() < s.p ? 1 : 0);
    calibration[s.id] = { sequence: seq, acceptable: seq.filter((x) => x === 1).length, invalid: seq.filter((x) => x === 0).length };
  }
  const matrix = [];
  const rngLatency = mulberry32(SEED + w.id.length * 1597);
  for (let t = 0; t < TASKS; t++) {
    const row = {};
    for (const s of w.suppliers) {
      const acceptable = rngLatency() < s.p;
      row[s.id] = { acceptable, latencyMs: Math.round(250 + rngLatency() * 700 + (acceptable ? 0 : 400)) };
    }
    matrix.push(row);
  }
  matrices.set(w.id, matrix);
  results.workloads.push(simulate(w, calibration, matrix));
}
results.configHash = createHash("sha256").update(stableStringify({ seed: SEED, tasks: TASKS, calibration: CALIBRATION_ATTEMPTS, minEvidence: MIN_EVIDENCE, workloads, policy })).digest("hex");
results.summary = results.workloads.map((w) => {
  const A = w.policies.baselineA_cheapest, O = w.policies.orbit, C = w.policies.baselineC_empiricalBest, D = w.policies.baselineD_simpleFailover, B = w.policies.baselineB_fixed, E = w.policies.oracleE_reference;
  return { id: w.id, A: A.costPerAcceptableUsd, B: B.costPerAcceptableUsd, C: C.costPerAcceptableUsd, D: D.costPerAcceptableUsd, E: E.costPerAcceptableUsd, Orbit: O.costPerAcceptableUsd, orbitAcceptableRate: O.acceptableRate, orbitAbstentionRate: O.abstentionRate, orbitSavingVsA: O.savingVsA_AllInPct };
});
results.interpretation = "Synthetic counterfactual replay only. Policy rankings depend on seeded calibration draws, true probabilities, prices and the synthetic latency/noise model; they are not estimates of external market performance. Orbit may abstain when intervals overlap.";

// Calibration-seed sensitivity: vary the synthetic calibration draws across
// replicates while keeping the evaluation task matrix fixed, to show how often
// Orbit abstains or wins/loses under honest uncertainty and calibration cost.
const REPS = 60;
const numCpa = (p) => p.costPerAcceptableMicros == null ? null : Number(p.costPerAcceptableMicros);
results.calibrationSeedSensitivity = {
  replicates: REPS,
  note: "Synthetic calibration draws varied across replicates; evaluation matrix fixed. Includes calibration expenditure for Baseline C and Orbit. Shows seed sensitivity of abstention and economic ranking.",
  workloads: [],
};
for (const w of workloads) {
  const matrix = matrices.get(w.id);
  const acc = { A: [], B: [], C: [], D: [], Orbit: [], orbitAbstentions: [], orbitExecuted: 0, orbitBeatsBothAB: 0, orbitBeatsC: 0, orbitWorseThanA: 0, orbitWorseThanC: 0 };
  for (let rep = 0; rep < REPS; rep++) {
    const rng = mulberry32(SEED + w.id.length * 313 + rep * 7919 + 17);
    const calibration = {};
    for (const s of w.suppliers) {
      const seq = [];
      for (let i = 0; i < CALIBRATION_ATTEMPTS; i++) seq.push(rng() < s.p ? 1 : 0);
      calibration[s.id] = { sequence: seq, acceptable: seq.filter((x) => x === 1).length, invalid: seq.filter((x) => x === 0).length };
    }
    const r = simulate(w, calibration, matrix);
    const cpa = { A: numCpa(r.policies.baselineA_cheapest), B: numCpa(r.policies.baselineB_fixed), C: numCpa(r.policies.baselineC_empiricalBest), D: numCpa(r.policies.baselineD_simpleFailover), Orbit: numCpa(r.policies.orbit) };
    for (const k of ["A", "B", "C", "D", "Orbit"]) if (cpa[k] !== null) acc[k].push(cpa[k]);
    acc.orbitAbstentions.push(r.policies.orbit.orbitAbstentionRate ?? r.policies.orbit.abstentionRate);
    if (cpa.Orbit !== null) {
      acc.orbitExecuted++;
      if (cpa.A !== null && cpa.B !== null && cpa.Orbit < cpa.A && cpa.Orbit < cpa.B) acc.orbitBeatsBothAB++;
      if (cpa.C !== null && cpa.Orbit < cpa.C) acc.orbitBeatsC++;
      if (cpa.A !== null && cpa.Orbit > cpa.A) acc.orbitWorseThanA++;
      if (cpa.C !== null && cpa.Orbit > cpa.C) acc.orbitWorseThanC++;
    }
  }
  const avg = (a) => a.length ? Number((a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)) : null;
  results.calibrationSeedSensitivity.workloads.push({
    id: w.id, replicates: REPS,
    meanCostPerAcceptableMicros: { A: avg(acc.A), B: avg(acc.B), C: avg(acc.C), D: avg(acc.D), Orbit: acc.Orbit.length ? avg(acc.Orbit) : null },
    orbitExecutedReplicates: acc.orbitExecuted,
    meanOrbitAbstentionRate: Number((acc.orbitAbstentions.reduce((x, y) => x + y, 0) / REPS).toFixed(4)),
    orbitBeatsBothABReplicates: acc.orbitBeatsBothAB,
    orbitBeatsCReplicates: acc.orbitBeatsC,
    orbitWorseThanAReplicates: acc.orbitWorseThanA,
    orbitWorseThanCReplicates: acc.orbitWorseThanC,
  });
}

// Break-even / sensitivity model: explicit assumptions, not market averages.
const breakEven = {
  label: "TRANSPARENT ASSUMPTION-DRIVEN BREAK-EVEN MODEL — NOT A FORECAST",
  generatedAt: new Date().toISOString(),
  assumptions: {
    purchaseCostPerCallUsd: [0.002, 0.004, 0.008, 0.05],
    baselineInvalidRate: [0.1, 0.25, 0.5],
    orbitRelativeInvalidReduction: [0.0, 0.3, 0.5, 0.7],
    validationOverheadPerCallUsd: 0.00005,
    calibrationCostUsd: 0.32,
    calibrationAmortizationMonths: 12,
    orbitOperatingCostPerMonthUsd: [0, 25, 100],
    oneTimeIntegrationCostUsd: [0, 500, 2000],
    integrationAmortizationMonths: 12,
    note: "Cost per acceptable ≈ average attempts per acceptable × purchase cost. No retry cap; simple geometric retry with immediate stop on success. Failed-delivery rework beyond retry cost is NOT included; no payment fees or refunds modeled. Values are illustrative assumptions for sensitivity, not observed market averages.",
  },
  volumesPerMonth: [100, 1000, 10000, 100000, 1000000],
  scenarios: [],
};
for (const baseInvalid of [0.1, 0.25, 0.5]) {
  for (const reduction of [0.0, 0.3, 0.5, 0.7]) {
    for (const c of [0.002, 0.004, 0.008, 0.05]) {
      const orbitInvalid = baseInvalid * (1 - reduction);
      const baselineCpa = c / (1 - baseInvalid);
      const orbitCpa = c / (1 - orbitInvalid) + 0.00005;
      const savingPerAcceptable = baselineCpa - orbitCpa;
      for (const operating of [0, 25, 100]) {
        for (const integration of [0, 500, 2000]) {
          const monthlyFixed = operating + (integration + 0.32) / 12;
          const breakEvenTasks = savingPerAcceptable > 0 ? Math.ceil(monthlyFixed / savingPerAcceptable) : null;
          for (const volume of [100, 1000, 10000, 100000, 1000000]) {
            const monthlyOrbitBenefit = savingPerAcceptable * volume;
            breakEven.scenarios.push({
              purchaseCostUsd: c, baselineInvalidRate: baseInvalid, relativeInvalidReduction: reduction, orbitInvalidRate: Number(orbitInvalid.toFixed(4)),
              baselineCpaUsd: Number(baselineCpa.toFixed(6)), orbitCpaUsd: Number(orbitCpa.toFixed(6)), savingPerAcceptableUsd: Number(savingPerAcceptable.toFixed(6)),
              volumePerMonth: volume, monthlySavingBeforeFixedUsd: Number(monthlyOrbitBenefit.toFixed(2)), monthlyFixedCostUsd: Number(monthlyFixed.toFixed(2)),
              netMonthlyBenefitUsd: Number((monthlyOrbitBenefit - monthlyFixed).toFixed(2)), breakEvenTasksPerMonth: breakEvenTasks,
            });
          }
        }
      }
    }
  }
}
// Compact summaries: at representative cost $0.004 and fixed $25/mo + $500 integration, show matrix; and find minimum monthly volume with positive net benefit across baseline failure/reduction grid.
breakEven.representativeTable = breakEven.scenarios.filter((s) => s.purchaseCostUsd === 0.004 && Math.abs(s.monthlyFixedCostUsd - (25 + (500 + 0.32) / 12)) < 0.01 && s.volumePerMonth === 10000);
breakEven.breakEvenVolumesAtFixedZero = [...new Set(breakEven.scenarios.filter((s) => s.monthlyFixedCostUsd < 0.03).map((s) => s.breakEvenTasksPerMonth))].filter((x) => x !== null).sort((a, b) => a - b);
breakEven.interpretation = "When Orbit's failure reduction is zero, saving per acceptable is slightly negative due validation overhead. When baseline failure rate is low (10%), fixed operating/integration costs dominate until very high volume unless non-cost governance benefits matter. Break-even depends linearly on assumed failure-rate reduction and volume; none of these parameters is established for external suppliers by Phase III evidence.";

mkdirSync("docs/orbit/phase-iii/evidence", { recursive: true });
writeFileSync("docs/orbit/phase-iii/evidence/economic-evaluation.json", JSON.stringify(results, null, 2));
writeFileSync("docs/orbit/phase-iii/evidence/break-even-analysis.json", JSON.stringify(breakEven, null, 2));
console.log(JSON.stringify({ summary: results.summary, configHash: results.configHash, breakEvenSamples: breakEven.representativeTable.slice(0, 8).map((s) => ({ baseInvalid: s.baselineInvalidRate, reduction: s.relativeInvalidReduction, savePerAcceptable: s.savingPerAcceptableUsd, net10kMonth: s.netMonthlyBenefitUsd, breakEvenTasks: s.breakEvenTasksPerMonth })) }, null, 2));
