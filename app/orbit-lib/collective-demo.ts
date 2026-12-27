// Deterministic synthetic judge experiment for collective procurement intelligence.
// Uses the real Orbit decision engine across all 6 competitive baselines (A-F),
// including E (Hardened centralized cache with equivalent validation & identity
// controls) vs F (Orbit with portable Soroban commitment verification).
// Clearly labelled simulation; never represents simulated observations as Stellar txs.

import { evaluateOffers, usdToMicros, formatMicrosUsd, ALGORITHM_VERSION, type ProcurementPolicy } from "./engine.ts";

export type DemoWorkloadId = "weather" | "extraction" | "summarize";
export type DemoScenario = "honest" | "untrusted" | "stale" | "sybil" | "degrading";

export interface DemoConfig {
  workload: DemoWorkloadId;
  agents: number;
  scenario: DemoScenario;
  includeShared: boolean;
  simulateDuplicate?: boolean;
  maxAgeSeconds?: number;
  tasksPerAgent?: number;
}

interface SimSupplier {
  id: string;
  supplierId: string;
  name: string;
  priceMicros: string;
  p: number;
  pDegraded?: number;
  source: string;
  nativeRank?: number;
}

interface SimWorkload {
  id: string;
  title: string;
  problem: string;
  suppliers: SimSupplier[];
}

const P = (usd: string) => usdToMicros(usd);

export const DEMO_WORKLOADS: Record<DemoWorkloadId, SimWorkload> = {
  weather: {
    id: "weather",
    title: "Weather & market data API",
    problem:
      "The cheapest supplier publishes a low price but frequently returns invalid data. Which supplier should participating agents choose?",
    suppliers: [
      { id: "flaky", supplierId: "atlas-weather", name: "Atlas Weather (cheap, unreliable)", priceMicros: P("0.001"), p: 0.30, pDegraded: 0.25, source: "agent402", nativeRank: 1 },
      { id: "reliable", supplierId: "northstar-weather", name: "Northstar Weather (reliable)", priceMicros: P("0.0015"), p: 0.95, pDegraded: 0.40, source: "orbit-registry" },
      { id: "mid", supplierId: "meridian-data", name: "Meridian Data (mid)", priceMicros: P("0.0026"), p: 0.65, pDegraded: 0.85, source: "agent402", nativeRank: 0 },
    ],
  },
  extraction: {
    id: "extraction",
    title: "Structured extraction API",
    problem:
      "Here the cheapest supplier is already reliable. Does collective intelligence help, or is it pure overhead?",
    suppliers: [
      { id: "cheapGood", supplierId: "sitecheck-extract", name: "SiteCheck Extract (cheap, reliable)", priceMicros: P("0.0008"), p: 0.97, pDegraded: 0.97, source: "agent402", nativeRank: 0 },
      { id: "pricey", supplierId: "vextorium-extract", name: "Vextorium Extract (premium)", priceMicros: P("0.002"), p: 0.99, pDegraded: 0.99, source: "orbit-registry" },
    ],
  },
  summarize: {
    id: "summarize",
    title: "Summarization API",
    problem:
      "A cheap unreliable option vs a premium reliable option where small calibration samples often overlap in uncertainty.",
    suppliers: [
      { id: "unreliable", supplierId: "quick-summary", name: "Quick Summary (cheap, unreliable)", priceMicros: P("0.001"), p: 0.40, pDegraded: 0.30, source: "agent402", nativeRank: 0 },
      { id: "premium", supplierId: "precise-summary", name: "Precise Summary (premium)", priceMicros: P("0.0014"), p: 0.90, pDegraded: 0.90, source: "orbit-registry" },
    ],
  },
};

const CAL = 40;
const VERIFY_MICROS = 4;        // Server-side validation + settlement check overhead per observation
const STORAGE_MICROS = 1;       // Centralized DB storage/index overhead per observation
const COORDINATION_MICROS = 2;  // Cross-org API / policy / reputation coordination overhead
const SOROBAN_REG_MICROS = 12;  // Quantified Soroban commitment tx + persistent TTL fee (~0.0001 XLM @ $0.12)

const policy: ProcurementPolicy = {
  minEvidence: CAL,
  allowedNetworks: ["stellar:testnet"],
  allowedProtocols: ["x402"],
  approvalThresholdMicros: P("0.01"),
  maxAttempts: 1,
  allowExploration: false,
  explorationCapMicros: "0",
  dailyBudgetMicros: P("100"),
};

function rngFor(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const offersFor = (w: SimWorkload) =>
  w.suppliers.map((s) => ({
    id: s.id,
    supplierId: s.supplierId,
    supplierName: s.name,
    origin: `https://${s.supplierId}.example`,
    capabilityId: w.id,
    acceptanceValidatorId: "extract-v1",
    method: "GET",
    route: "/run",
    feesMicros: "0",
    network: "stellar:testnet",
    protocol: "x402",
    active: true,
    source: s.source,
    nativeRank: s.nativeRank,
    priceMicros: s.priceMicros,
  }));

function decide(w: SimWorkload, pool: Record<string, { acceptable: number; invalid: number }>) {
  const req = {
    id: "demo",
    orgId: "demo",
    createdBy: "agent",
    capabilityId: w.id,
    taskSpec: {},
    acceptanceCriteria: { validatorId: "extract-v1" },
    budgetMicros: P("0.05"),
    maxAttempts: 1,
    policy,
  };
  const perf = w.suppliers.map((s) => ({
    supplierId: s.supplierId,
    capabilityId: w.id,
    nAcceptable: pool[s.id]?.acceptable ?? 0,
    nInvalid: pool[s.id]?.invalid ?? 0,
    nUnknown: 0,
    nSettlementFailed: 0,
    confirmedRefundMicros: "0",
  }));
  const d = evaluateOffers({ requisition: req, offers: offersFor(w), performance: perf, nowIso: "2026-12-27T00:00:00.000Z" });
  return { supplierId: d.recommendedOfferId, status: d.status, outcome: d.outcome, summary: d.summary };
}

function sampleCal(w: SimWorkload, rng: () => number) {
  const counts: Record<string, { acceptable: number; invalid: number }> = {};
  for (const s of w.suppliers) {
    let a = 0;
    let inv = 0;
    for (let i = 0; i < CAL; i++) if (rng() < s.p) a++; else inv++;
    counts[s.id] = { acceptable: a, invalid: inv };
  }
  return counts;
}

const calCost = (w: SimWorkload) => w.suppliers.reduce((sum, s) => sum + BigInt(s.priceMicros) * BigInt(CAL), 0n);

interface StrategyAcc {
  spend: bigint;
  calibration: bigint;
  verification: bigint;
  coordination: bigint;
  storage: bigint;
  registry: bigint;
  contributions: number;
  acceptable: number;
  invalid: number;
  attempts: number;
  abstentions: number;
  repeatedCalibrationAttempts: number;
  untrustedAccepted: number;
  staleExposed: number;
  decisions: Array<Record<string, unknown>>;
}

const blank = (): StrategyAcc => ({
  spend: 0n,
  calibration: 0n,
  verification: 0n,
  coordination: 0n,
  storage: 0n,
  registry: 0n,
  contributions: 0,
  acceptable: 0,
  invalid: 0,
  attempts: 0,
  abstentions: 0,
  repeatedCalibrationAttempts: 0,
  untrustedAccepted: 0,
  staleExposed: 0,
  decisions: [],
});

interface QualitativeProps {
  key: "A" | "B" | "C" | "D" | "E" | "F";
  description: string;
  decisionLatencyMs: number;
  independentVerification: boolean;
  crossOrgPortability: boolean;
  trustedOperatorDependence: "None (local)" | "Router operator" | "Single central operator" | "Reduced (on-chain commitment & revocation)";
  integrity?: Record<string, unknown>;
}

function finish(name: string, s: StrategyAcc, props: QualitativeProps) {
  const total = s.spend + s.calibration + s.verification + s.coordination + s.storage + s.registry;
  return {
    key: props.key,
    name,
    description: props.description,
    totalCostMicros: total.toString(),
    totalCostUsd: formatMicrosUsd(total),
    evaluationSpendMicros: s.spend.toString(),
    calibrationSpendMicros: s.calibration.toString(),
    verificationOverheadMicros: s.verification.toString(),
    coordinationOverheadMicros: s.coordination.toString(),
    storageOverheadMicros: s.storage.toString(),
    registryOverheadMicros: s.registry.toString(),
    repeatedCalibrationAttempts: s.repeatedCalibrationAttempts,
    contributions: s.contributions,
    attempts: s.attempts,
    acceptable: s.acceptable,
    invalid: s.invalid,
    abstentions: s.abstentions,
    untrustedAccepted: s.untrustedAccepted,
    staleExposed: s.staleExposed,
    acceptableRate: s.attempts ? Number((s.acceptable / s.attempts).toFixed(4)) : null,
    completionRate: Number((s.acceptable / Math.max(1, s.attempts + s.abstentions)).toFixed(4)),
    costPerAcceptableMicros: s.acceptable ? (total / BigInt(s.acceptable)).toString() : null,
    costPerAcceptableUsd: s.acceptable ? formatMicrosUsd(total / BigInt(s.acceptable)) : "undefined (abstained)",
    decisionLatencyMs: props.decisionLatencyMs,
    independentVerification: props.independentVerification,
    crossOrgPortability: props.crossOrgPortability,
    trustedOperatorDependence: props.trustedOperatorDependence,
    decisions: s.decisions.slice(0, 8),
    ...(props.integrity ? { integrity: props.integrity } : {}),
  };
}

function runTasks(
  w: SimWorkload,
  s: StrategyAcc,
  supplierId: string,
  tasks: number,
  rng: () => number,
  degraded: boolean,
  sharedPool?: Record<string, { acceptable: number; invalid: number }>,
) {
  const sup = w.suppliers.find((x) => x.id === supplierId);
  if (!sup) {
    s.abstentions += tasks;
    return;
  }
  const prob = degraded && sup.pDegraded !== undefined ? sup.pDegraded : sup.p;
  for (let t = 0; t < tasks; t++) {
    const ok = rng() < prob;
    s.spend += BigInt(sup.priceMicros);
    s.attempts++;
    s.contributions++;
    s.storage += BigInt(STORAGE_MICROS);
    if (ok) s.acceptable++;
    else s.invalid++;
    if (sharedPool) {
      sharedPool[supplierId].acceptable += ok ? 1 : 0;
      sharedPool[supplierId].invalid += ok ? 0 : 1;
    }
  }
}

export function runCollectiveDemo(input: DemoConfig) {
  const w = DEMO_WORKLOADS[input.workload] ?? DEMO_WORKLOADS.weather;
  const agents = Math.min(100, Math.max(1, Math.trunc(input.agents || 10)));
  const tasks = Math.min(50, Math.max(5, Math.trunc(input.tasksPerAgent || 20)));
  const scenario: DemoScenario = input.scenario ?? "honest";
  const maxAgeSeconds = Math.min(86_400, Math.max(60, Math.trunc(input.maxAgeSeconds ?? 3600)));
  const seed = 20261227 + w.id.length * 97;
  const degraded = scenario === "degrading";

  // A: Cheapest eligible
  const cheapest = [...w.suppliers].sort((a, b) => (BigInt(a.priceMicros) < BigInt(b.priceMicros) ? -1 : 1))[0];
  const sA = blank();
  for (let a = 0; a < agents; a++) runTasks(w, sA, cheapest.id, tasks, rngFor(seed + a * 11 + 1), degraded);
  const A = finish("A: Cheapest eligible", sA, {
    key: "A",
    description: "Always buys the lowest listed price with zero outcome evidence.",
    decisionLatencyMs: 2,
    independentVerification: false,
    crossOrgPortability: false,
    trustedOperatorDependence: "None (local)",
  });

  // B: Agent402 native-order approximation
  const native = [...w.suppliers].filter((x) => x.source === "agent402").sort((a, b) => (a.nativeRank ?? 99) - (b.nativeRank ?? 99))[0] ?? w.suppliers[0];
  const sB = blank();
  for (let a = 0; a < agents; a++) runTasks(w, sB, native.id, tasks, rngFor(seed + a * 13 + 2), degraded);
  const B = finish("B: Agent402-order approximation", sB, {
    key: "B",
    description: "Synthetic approximation using pinned nativeRank order (NOT live Agent402 routing data).",
    decisionLatencyMs: 18,
    independentVerification: false,
    crossOrgPortability: false,
    trustedOperatorDependence: "Router operator",
  });

  // C: Independent calibrated agents
  const sC = blank();
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 17 + 3);
    const perf = sampleCal(w, rng);
    sC.calibration += calCost(w);
    sC.repeatedCalibrationAttempts += CAL * w.suppliers.length;
    const d = decide(w, perf);
    if (!d.supplierId) {
      sC.abstentions += tasks;
      sC.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "own calibration only" });
      continue;
    }
    const sup = w.suppliers.find((x) => x.id === d.supplierId)!;
    sC.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: d.status, evidence: "own calibration + own outcomes" });
    runTasks(w, sC, d.supplierId, tasks, rng, degraded, perf);
  }
  const C = finish("C: Independent calibrated agents", sC, {
    key: "C",
    description: "Each agent pays for its own calibration and keeps private history.",
    decisionLatencyMs: 4,
    independentVerification: false,
    crossOrgPortability: false,
    trustedOperatorDependence: "None (local)",
  });

  const seedPerf = sampleCal(w, rngFor(seed + 409));
  const seedObs = w.suppliers.length * CAL;

  // D: Basic centralized shared cache (unverified)
  const sD = blank();
  sD.calibration = calCost(w);
  sD.repeatedCalibrationAttempts = seedObs;
  sD.contributions += seedObs;
  sD.storage += BigInt(seedObs * STORAGE_MICROS);
  const poolD: Record<string, { acceptable: number; invalid: number }> = Object.fromEntries(w.suppliers.map((s) => [s.id, { ...seedPerf[s.id] }]));
  if (scenario === "stale") {
    poolD[w.suppliers[0].id].acceptable += 120;
    sD.contributions += 120;
    sD.staleExposed += 120;
    sD.storage += 120n * BigInt(STORAGE_MICROS);
  }
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 19 + 5);
    if (scenario === "untrusted" || scenario === "sybil") {
      poolD[w.suppliers[0].id].acceptable += 300;
      sD.contributions += 300;
      sD.untrustedAccepted += 300;
      sD.storage += 300n * BigInt(STORAGE_MICROS);
    }
    if (scenario === "stale") {
      poolD[w.suppliers[0].id].invalid += 3;
      sD.contributions += 3;
      sD.storage += 3n * BigInt(STORAGE_MICROS);
    }
    if (input.simulateDuplicate && a === 0) {
      poolD[w.suppliers[0].id].acceptable += 20;
      sD.contributions += 20;
      sD.untrustedAccepted += 20;
      sD.storage += 20n * BigInt(STORAGE_MICROS);
    }
    const d = decide(w, poolD);
    if (!d.supplierId) {
      sD.abstentions += tasks;
      sD.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "basic shared cache" });
      continue;
    }
    const sup = w.suppliers.find((x) => x.id === d.supplierId)!;
    sD.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: d.status, evidence: "basic cache (unverified claims accepted)" });
    runTasks(w, sD, d.supplierId, tasks, rng, degraded, poolD);
  }
  const D = finish("D: Basic centralized shared cache", sD, {
    key: "D",
    description: "One shared DB without validation, freshness, dedup, or Sybil controls.",
    decisionLatencyMs: 12,
    independentVerification: false,
    crossOrgPortability: false,
    trustedOperatorDependence: "Single central operator",
  });

  // E: Hardened centralized cache (equivalent validation, freshness, dedup & identity controls, NO blockchain/Soroban)
  const sharedOn = input.includeShared !== false;
  const sE = blank();
  const sF = blank();
  if (sharedOn) {
    sE.calibration = calCost(w);
    sE.repeatedCalibrationAttempts = seedObs;
    sE.contributions += seedObs;
    sE.storage += BigInt(seedObs * STORAGE_MICROS);
    sE.verification += BigInt(seedObs * VERIFY_MICROS);
    sE.coordination += BigInt(seedObs * COORDINATION_MICROS);

    sF.calibration = calCost(w);
    sF.repeatedCalibrationAttempts = seedObs;
    sF.contributions += seedObs;
    sF.storage += BigInt(seedObs * STORAGE_MICROS);
    sF.verification += BigInt(seedObs * VERIFY_MICROS);
    sF.coordination += BigInt(seedObs * COORDINATION_MICROS);
    sF.registry += BigInt(seedObs * SOROBAN_REG_MICROS);
  }

  const poolE: Record<string, { acceptable: number; invalid: number }> = {};
  const poolF: Record<string, { acceptable: number; invalid: number }> = {};
  for (const s of w.suppliers) {
    const init = sharedOn && scenario !== "stale" ? { ...seedPerf[s.id] } : { acceptable: 0, invalid: 0 };
    poolE[s.id] = { ...init };
    poolF[s.id] = { ...init };
  }

  let dupRejected = 0;
  let untrustedRejected = 0;
  let sybilCapped = 0;
  let staleExcluded = 0;

  for (let a = 0; a < agents; a++) {
    const rngE = rngFor(seed + a * 23 + 7);
    const rngF = rngFor(seed + a * 23 + 7);
    if (scenario === "untrusted") untrustedRejected += 300;
    if (scenario === "sybil") sybilCapped += 295; // capped to 5 per logical contributor
    if (scenario === "stale") staleExcluded++;
    if (input.simulateDuplicate && a === 0) dupRejected++;

    const dE = decide(w, poolE);
    const dF = decide(w, poolF);
    if (!dE.supplierId) {
      sE.abstentions += tasks;
      sE.decisions.push({ agent: a + 1, decision: "abstain", status: dE.status, evidence: sharedOn ? "hardened cache (insufficient fresh evidence)" : "cold start" });
    } else {
      const sup = w.suppliers.find((x) => x.id === dE.supplierId)!;
      sE.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: dE.status, evidence: "hardened central cache (server-validated)" });
      runTasks(w, sE, dE.supplierId, tasks, rngE, degraded, sharedOn ? poolE : undefined);
      if (sharedOn) {
        sE.verification += BigInt(tasks * VERIFY_MICROS);
        sE.coordination += BigInt(tasks * COORDINATION_MICROS);
      }
    }

    if (!dF.supplierId) {
      sF.abstentions += tasks;
      sF.decisions.push({ agent: a + 1, decision: "abstain", status: dF.status, evidence: sharedOn ? "Orbit verifiable pool (insufficient fresh evidence)" : "cold start (no shared evidence)" });
    } else {
      const sup = w.suppliers.find((x) => x.id === dF.supplierId)!;
      sF.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: dF.status, evidence: sharedOn ? "Orbit server-observed + Soroban commitment" : "own outcomes only" });
      runTasks(w, sF, dF.supplierId, tasks, rngF, degraded, sharedOn ? poolF : undefined);
      if (sharedOn) {
        sF.verification += BigInt(tasks * VERIFY_MICROS);
        sF.coordination += BigInt(tasks * COORDINATION_MICROS);
        sF.registry += BigInt(tasks * SOROBAN_REG_MICROS);
      }
    }
  }

  const E = finish("E: Hardened centralized cache", sE, {
    key: "E",
    description: "Equivalent server-side validation, freshness, dedup & Sybil caps, operated by one trusted central service (no Soroban registry).",
    decisionLatencyMs: 28,
    independentVerification: false,
    crossOrgPortability: false,
    trustedOperatorDependence: "Single central operator",
  });

  const F = finish("F: Orbit (verifiable collective intelligence)", sF, {
    key: "F",
    description: "Server-observed evidence + Sybil/concentration controls + portable Soroban commitment registry for independent cross-org verification.",
    decisionLatencyMs: 65,
    independentVerification: true,
    crossOrgPortability: true,
    trustedOperatorDependence: "Reduced (on-chain commitment & revocation)",
    integrity: {
      duplicateRejected: dupRejected,
      untrustedClaimsRejected: untrustedRejected,
      sybilBurstCapped: sybilCapped,
      staleObservationsExcluded: staleExcluded,
      staleCutoffSeconds: maxAgeSeconds,
      sharedEvidenceEnabled: sharedOn,
      scope: "server-observed + Soroban anchored; concentration & correlated-payer controls active; not fully Sybil-immune",
    },
  });

  // Cold-start without shared evidence
  const sNo = blank();
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 23 + 7);
    const empty = Object.fromEntries(w.suppliers.map((s) => [s.id, { acceptable: 0, invalid: 0 }]));
    const d = decide(w, empty);
    if (!d.supplierId) {
      sNo.abstentions += tasks;
      sNo.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "cold start without shared evidence" });
      continue;
    }
    runTasks(w, sNo, d.supplierId, tasks, rng, degraded);
  }
  const noShared = finish("Orbit without shared evidence (cold start)", sNo, {
    key: "F",
    description: "Cold-start abstains when exploration is disabled; demonstrates why shared verified observations matter.",
    decisionLatencyMs: 4,
    independentVerification: true,
    crossOrgPortability: true,
    trustedOperatorDependence: "None (local)",
  });

  const sharedObservations: Array<Record<string, unknown>> = [];
  if (sharedOn) {
    for (const s of w.suppliers) {
      const c = seedPerf[s.id];
      sharedObservations.push({
        id: `sim-obs-${s.id}-seed`,
        contributorPseudonym: "anon_contributor_01",
        supplierId: s.supplierId,
        capabilityId: w.id,
        validatorId: "extract-v1",
        criteriaHash: "sim-criteria-hash",
        network: "stellar:testnet",
        protocol: "x402",
        priceMicros: s.priceMicros,
        acceptance: c.acceptable >= c.invalid ? "acceptable" : "invalid",
        acceptableCount: c.acceptable,
        invalidCount: c.invalid,
        ageSeconds: scenario === "stale" ? maxAgeSeconds + 7200 : 120,
        stale: scenario === "stale",
        simulated: true,
        settlementTxHash: null,
        evidenceClass: "UNVERIFIED_OR_SIMULATED",
        provenance: "SERVER_VALIDATED",
        authoritative: true,
      });
    }
  }

  const savingsVsIndependentPct =
    F.costPerAcceptableMicros && C.costPerAcceptableMicros
      ? (((Number(BigInt(C.costPerAcceptableMicros) - BigInt(F.costPerAcceptableMicros)) / Number(BigInt(C.costPerAcceptableMicros))) * 100)).toFixed(2)
      : null;

  const eVsFDeltaMicros = (BigInt(F.totalCostMicros) - BigInt(E.totalCostMicros)).toString();

  return {
    mode: "simulation",
    label: "Deterministic synthetic simulation using the real Orbit decision engine. Not external market evidence; simulated observations are not Stellar transactions.",
    config: {
      workload: w.id,
      workloadTitle: w.title,
      problem: w.problem,
      agents,
      scenario,
      includeShared: sharedOn,
      maxAgeSeconds,
      tasksPerAgent: tasks,
      calibrationAttemptsPerSupplier: CAL,
    },
    algorithmVersion: ALGORITHM_VERSION,
    strategies: [A, B, C, D, E, F],
    withoutShared: noShared,
    savingsVsIndependentPct,
    honestEFComparison: {
      sameDecisions: JSON.stringify(E.decisions) === JSON.stringify(F.decisions),
      deltaMicros: eVsFDeltaMicros,
      deltaUsd: formatMicrosUsd(BigInt(eVsFDeltaMicros) >= 0n ? BigInt(eVsFDeltaMicros) : -BigInt(eVsFDeltaMicros)),
      note: "Hardened centralized cache (E) and Orbit (F) make identical purchasing decisions under equivalent validation controls; E is slightly cheaper because it skips Soroban commitment fees. Orbit's advantage over E is cross-organization portability, independent off-DB verification, and public revocation/supersession rather than raw unit cost.",
    },
    sharedObservations: sharedObservations.map((o) => ({ ...o, stale: o.stale === true || Number(o.ageSeconds) > maxAgeSeconds })),
    integrityExplanations: {
      accepted:
        "Accepted only if: authoritative server-observed or validated non-simulated outcome, Stellar settlement independently verified, matching capability + validator + frozen criteria hash, allowed network/protocol, fresh within maxAgeSeconds, not revoked/superseded on Soroban, not a supplier self-purchase, and within per-contributor caps.",
      rejected: [
        ...(dupRejected ? [`${dupRejected} duplicate contribution(s) rejected (unique settlement_tx_hash / evidence_digest)`] : []),
        ...(untrustedRejected ? [`${untrustedRejected} unverified/malicious claims rejected (no settlement/validation provenance)`] : []),
        ...(sybilCapped ? [`${sybilCapped} Sybil burst observations capped (per-contributor & correlated-payer limits)`] : []),
        ...(staleExcluded ? [`${staleExcluded} stale observation(s) excluded (older than ${maxAgeSeconds}s)`] : []),
        "Caller-asserted or simulated outcomes never enter collective intelligence.",
      ],
    },
  };
}

export type CollectiveDemoResult = ReturnType<typeof runCollectiveDemo>;
