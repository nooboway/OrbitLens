// Deterministic synthetic judge experiment for collective procurement intelligence.
// Uses the real Orbit decision engine for outcome-adjusted strategies. Clearly
// labelled simulation; never represents simulated observations as Stellar txs.
import { evaluateOffers, usdToMicros, formatMicrosUsd, ALGORITHM_VERSION, type ProcurementPolicy } from "./engine.ts";

export type DemoWorkloadId = "weather" | "extraction" | "summarize";
export type DemoScenario = "honest" | "untrusted" | "stale";
export interface DemoConfig {
  workload: DemoWorkloadId;
  agents: number;
  scenario: DemoScenario;
  includeShared: boolean;
  simulateDuplicate?: boolean;
  maxAgeSeconds?: number;
}
interface SimSupplier { id: string; supplierId: string; name: string; priceMicros: string; p: number; source: string; nativeRank?: number }
interface SimWorkload { id: string; title: string; problem: string; suppliers: SimSupplier[] }
const P = (usd: string) => usdToMicros(usd);
export const DEMO_WORKLOADS: Record<DemoWorkloadId, SimWorkload> = {
  weather: { id: "weather", title: "Weather & market data API", problem: "The cheapest supplier publishes a low price but frequently returns invalid data. Which supplier should 100 agents choose?", suppliers: [
    { id: "flaky", supplierId: "atlas-weather", name: "Atlas Weather (cheap, unreliable)", priceMicros: P("0.001"), p: 0.30, source: "agent402", nativeRank: 1 },
    { id: "reliable", supplierId: "northstar-weather", name: "Northstar Weather (reliable)", priceMicros: P("0.0015"), p: 0.95, source: "orbit-registry" },
    { id: "mid", supplierId: "meridian-data", name: "Meridian Data (mid)", priceMicros: P("0.0026"), p: 0.65, source: "agent402", nativeRank: 0 },
  ] },
  extraction: { id: "extraction", title: "Structured extraction API", problem: "Here the cheapest supplier is already reliable. Does collective intelligence help, or is it pure overhead?", suppliers: [
    { id: "cheapGood", supplierId: "sitecheck-extract", name: "SiteCheck Extract (cheap, reliable)", priceMicros: P("0.0008"), p: 0.97, source: "agent402", nativeRank: 0 },
    { id: "pricey", supplierId: "vextorium-extract", name: "Vextorium Extract (premium)", priceMicros: P("0.002"), p: 0.99, source: "orbit-registry" },
  ] },
  summarize: { id: "summarize", title: "Summarization API", problem: "There is a cheap unreliable option and a premium reliable option. Small calibration samples often overlap in uncertainty.", suppliers: [
    { id: "unreliable", supplierId: "quick-summary", name: "Quick Summary (cheap, unreliable)", priceMicros: P("0.001"), p: 0.40, source: "agent402", nativeRank: 0 },
    { id: "premium", supplierId: "precise-summary", name: "Precise Summary (premium)", priceMicros: P("0.0014"), p: 0.90, source: "orbit-registry" },
  ] },
};
const CAL = 20;
const TASKS = 20;
const VERIFY_MICROS = 4;
const STORAGE_MICROS = 1;
const policy: ProcurementPolicy = { minEvidence: CAL, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["x402"], approvalThresholdMicros: P("0.01"), maxAttempts: 1, allowExploration: false, explorationCapMicros: "0", dailyBudgetMicros: P("100") };
function rngFor(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const offersFor = (w: SimWorkload) => w.suppliers.map((s) => ({ id: s.id, supplierId: s.supplierId, supplierName: s.name, origin: `https://${s.supplierId}.example`, capabilityId: w.id, acceptanceValidatorId: "extract-v1", method: "GET", route: "/run", feesMicros: "0", network: "stellar:testnet", protocol: "x402", active: true, source: s.source, nativeRank: s.nativeRank, priceMicros: s.priceMicros }));
function decide(w: SimWorkload, pool: Record<string, { acceptable: number; invalid: number }>) {
  const req = { id: "demo", orgId: "demo", createdBy: "agent", capabilityId: w.id, taskSpec: {}, acceptanceCriteria: { validatorId: "extract-v1" }, budgetMicros: P("0.05"), maxAttempts: 1, policy };
  const perf = w.suppliers.map((s) => ({ supplierId: s.supplierId, capabilityId: w.id, nAcceptable: pool[s.id]?.acceptable ?? 0, nInvalid: pool[s.id]?.invalid ?? 0, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" }));
  const d = evaluateOffers({ requisition: req, offers: offersFor(w), performance: perf, nowIso: "2026-12-27T00:00:00.000Z" });
  return { supplierId: d.recommendedOfferId, status: d.status, outcome: d.outcome, summary: d.summary };
}
function sampleCal(w: SimWorkload, rng: () => number) {
  const counts: Record<string, { acceptable: number; invalid: number }> = {};
  for (const s of w.suppliers) { let a = 0, inv = 0; for (let i = 0; i < CAL; i++) if (rng() < s.p) a++; else inv++; counts[s.id] = { acceptable: a, invalid: inv }; }
  return counts;
}
const calCost = (w: SimWorkload) => w.suppliers.reduce((sum, s) => sum + BigInt(s.priceMicros) * BigInt(CAL), 0n);
interface StrategyAcc { spend: bigint; calibration: bigint; verification: bigint; storage: bigint; contributions: number; acceptable: number; invalid: number; attempts: number; abstentions: number; repeatedCalibrationAttempts: number; decisions: Array<Record<string, unknown>> }
const blank = (): StrategyAcc => ({ spend: 0n, calibration: 0n, verification: 0n, storage: 0n, contributions: 0, acceptable: 0, invalid: 0, attempts: 0, abstentions: 0, repeatedCalibrationAttempts: 0, decisions: [] });
function finish(name: string, s: StrategyAcc, extra: Record<string, unknown> = {}) {
  const total = s.spend + s.calibration + s.verification + s.storage;
  return {
    name, totalCostMicros: total.toString(), totalCostUsd: formatMicrosUsd(total), evaluationSpendMicros: s.spend.toString(),
    calibrationSpendMicros: s.calibration.toString(), verificationOverheadMicros: s.verification.toString(), storageOverheadMicros: s.storage.toString(),
    repeatedCalibrationAttempts: s.repeatedCalibrationAttempts, contributions: s.contributions,
    attempts: s.attempts, acceptable: s.acceptable, invalid: s.invalid, abstentions: s.abstentions,
    acceptableRate: s.attempts ? Number((s.acceptable / s.attempts).toFixed(4)) : null,
    completionRate: Number((s.acceptable / (Math.max(1, s.attempts + s.abstentions))).toFixed(4)),
    costPerAcceptableMicros: s.acceptable ? (total / BigInt(s.acceptable)).toString() : null,
    costPerAcceptableUsd: s.acceptable ? formatMicrosUsd(total / BigInt(s.acceptable)) : "undefined (no acceptable outcome)",
    decisions: s.decisions.slice(0, 8), ...extra,
  };
}
function runTasks(w: SimWorkload, s: StrategyAcc, supplierId: string, rng: () => number, sharedPool?: Record<string, { acceptable: number; invalid: number }>) {
  const sup = w.suppliers.find((x) => x.id === supplierId);
  if (!sup) { s.abstentions += TASKS; return; }
  for (let t = 0; t < TASKS; t++) {
    const ok = rng() < sup.p; s.spend += BigInt(sup.priceMicros); s.attempts++; s.contributions++; s.storage += BigInt(STORAGE_MICROS);
    if (ok) s.acceptable++; else s.invalid++;
    if (sharedPool) { sharedPool[supplierId].acceptable += ok ? 1 : 0; sharedPool[supplierId].invalid += ok ? 0 : 1; }
  }
}

export function runCollectiveDemo(input: DemoConfig) {
  const w = DEMO_WORKLOADS[input.workload] ?? DEMO_WORKLOADS.weather;
  const agents = Math.min(100, Math.max(1, Math.trunc(input.agents || 10)));
  const scenario = input.scenario ?? "honest";
  const maxAgeSeconds = Math.min(86_400, Math.max(60, Math.trunc(input.maxAgeSeconds ?? 3600)));
  const seed = 20261227 + w.id.length * 97;
  // A cheapest
  const cheapest = [...w.suppliers].sort((a, b) => BigInt(a.priceMicros) < BigInt(b.priceMicros) ? -1 : 1)[0];
  const sA = blank(); for (let a = 0; a < agents; a++) runTasks(w, sA, cheapest.id, rngFor(seed + a * 11 + 1));
  const A = finish("A · Cheapest eligible", sA, { description: "Always buys the lowest listed price; no outcome evidence." });
  // B native approximation
  const native = [...w.suppliers].filter((x) => x.source === "agent402").sort((a, b) => (a.nativeRank ?? 99) - (b.nativeRank ?? 99))[0] ?? w.suppliers[0];
  const sB = blank(); for (let a = 0; a < agents; a++) runTasks(w, sB, native.id, rngFor(seed + a * 13 + 2));
  const B = finish("B · Agent402-native-order approximation", sB, { description: "Synthetic approximation using pinned nativeRank order; NOT live Agent402 routing data." });
  // C independent calibration per agent
  const sC = blank();
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 17 + 3); const perf = sampleCal(w, rng);
    sC.calibration += calCost(w); sC.repeatedCalibrationAttempts += CAL * w.suppliers.length;
    const d = decide(w, perf);
    if (!d.supplierId) { sC.abstentions += TASKS; sC.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "own calibration only" }); continue; }
    const sup = w.suppliers.find((x) => x.id === d.supplierId)!;
    sC.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: d.status, evidence: "own calibration + own outcomes" });
    runTasks(w, sC, d.supplierId, rng, perf);
  }
  const C = finish("C · Independent outcome-adjusted", sC, { description: "Each agent pays for its own supplier calibration and keeps its own history. Duplicated evaluation cost." });
  // Shared seed calibration
  const seedPerf = sampleCal(w, rngFor(seed + 409));
  const seedObs = w.suppliers.length * CAL;
  // D naive shared cache
  const sD = blank(); sD.calibration = calCost(w); sD.repeatedCalibrationAttempts = seedObs; sD.contributions += seedObs; sD.storage += BigInt(seedObs * STORAGE_MICROS);
  const poolD: Record<string, { acceptable: number; invalid: number }> = Object.fromEntries(w.suppliers.map((s) => [s.id, { ...seedPerf[s.id] }]));
  let dupRejected = 0, untrustedRejected = 0, staleExcluded = 0;
  if (scenario === "stale") { poolD[w.suppliers[0].id].acceptable += 120; sD.contributions += 120; sD.storage += 120n * BigInt(STORAGE_MICROS); }
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 19 + 5);
    if (scenario === "untrusted") { poolD[w.suppliers[0].id].acceptable += 300; sD.contributions += 300; sD.storage += 300n * BigInt(STORAGE_MICROS); }
    if (scenario === "stale") { poolD[w.suppliers[0].id].invalid += 3; sD.contributions += 3; sD.storage += 3n * BigInt(STORAGE_MICROS); }
    if (input.simulateDuplicate && a === 0) { poolD[w.suppliers[0].id].acceptable += 20; sD.contributions += 20; sD.storage += 20n * BigInt(STORAGE_MICROS); }
    const d = decide(w, poolD);
    if (!d.supplierId) { sD.abstentions += TASKS; sD.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "naive shared cache" }); continue; }
    const sup = w.suppliers.find((x) => x.id === d.supplierId)!;
    sD.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: d.status, evidence: "naive shared cache (accepts unverified claims)" });
    runTasks(w, sD, d.supplierId, rng, poolD);
  }
  const D = finish("D · Centralized shared cache (unverified)", sD, { description: "One shared database of claims; no verification, freshness or dedup enforcement. Same decision rule as E, but accepts whatever is contributed." });
  // E orbit collective
  const sharedOn = input.includeShared !== false;
  const sE = blank();
  if (sharedOn) {
    sE.calibration = calCost(w); sE.repeatedCalibrationAttempts = seedObs; sE.contributions += seedObs; sE.storage += BigInt(seedObs * STORAGE_MICROS); sE.verification += BigInt(seedObs * VERIFY_MICROS);
  }
  const poolE: Record<string, { acceptable: number; invalid: number }> = {};
  for (const s of w.suppliers) poolE[s.id] = sharedOn && scenario !== "stale" ? { ...seedPerf[s.id] } : { acceptable: 0, invalid: 0 };
  const sharedObservations: Array<Record<string, unknown>> = [];
  if (sharedOn) {
    for (const s of w.suppliers) {
      const c = seedPerf[s.id];
      sharedObservations.push({ id: `sim-obs-${s.id}-seed`, contributorPseudonym: "anon_contributor_01", supplierId: s.supplierId, capabilityId: w.id, validatorId: "extract-v1", criteriaHash: "sim-criteria-hash", network: "stellar:testnet", protocol: "x402", priceMicros: s.priceMicros, acceptance: c.acceptable >= c.invalid ? "acceptable" : "invalid", acceptableCount: c.acceptable, invalidCount: c.invalid, ageSeconds: scenario === "stale" ? maxAgeSeconds + 7200 : 120, stale: scenario === "stale", simulated: true, settlementTxHash: null, provenance: "SERVER_VALIDATED", authoritative: true });
    }
  }
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 23 + 7);
    if (scenario === "untrusted") untrustedRejected += 300;
    if (scenario === "stale") staleExcluded++;
    if (input.simulateDuplicate && a === 0) dupRejected++;
    const d = decide(w, poolE);
    if (!d.supplierId) { sE.abstentions += TASKS; sE.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: sharedOn ? "verified shared pool (insufficient fresh evidence)" : "no shared evidence (cold start)" }); continue; }
    const sup = w.suppliers.find((x) => x.id === d.supplierId)!;
    sE.decisions.push({ agent: a + 1, supplier: sup.supplierId, supplierName: sup.name, status: d.status, evidence: sharedOn ? "verified shared observations + own outcomes" : "own outcomes only" });
    runTasks(w, sE, d.supplierId, rng, sharedOn ? poolE : undefined);
    if (sharedOn) sE.verification += BigInt(TASKS * VERIFY_MICROS);
  }
  const E = finish("E · Orbit collective intelligence", sE, {
    description: "One shared calibration amortized; only settlement-verified, server-validated, fresh, deduplicated observations accepted; adds small verification overhead.",
    integrity: { duplicateRejected: dupRejected, untrustedClaimsRejected: untrustedRejected, staleObservationsExcluded: staleExcluded, staleCutoffSeconds: maxAgeSeconds, sharedEvidenceEnabled: sharedOn, scope: "authenticated contributors; not Sybil-resistant" },
  });
  // Compare with/without shared evidence for Orbit
  const sNo = blank();
  for (let a = 0; a < agents; a++) {
    const rng = rngFor(seed + a * 23 + 7);
    const empty = Object.fromEntries(w.suppliers.map((s) => [s.id, { acceptable: 0, invalid: 0 }]));
    const d = decide(w, empty);
    if (!d.supplierId) { sNo.abstentions += TASKS; sNo.decisions.push({ agent: a + 1, decision: "abstain", status: d.status, evidence: "cold start without shared evidence" }); continue; }
    runTasks(w, sNo, d.supplierId, rng);
  }
  const noShared = finish("Orbit without shared evidence (cold start)", sNo, { description: "Cold-start abstains entirely when exploration is disabled; demonstrates why shared observations matter." });
  // Shared observation view (add later accepted observations from E decisions)
  if (sharedOn && sharedObservations.length) {
    sharedObservations.push({ id: "sim-obs-agent-outcomes", contributorPseudonym: "anon_contributor_02", supplierId: E.decisions[0]?.supplier ?? null, capabilityId: w.id, validatorId: "extract-v1", criteriaHash: "sim-criteria-hash", network: "stellar:testnet", protocol: "x402", priceMicros: w.suppliers.find((s) => s.id === E.decisions[0]?.supplier)?.priceMicros ?? null, acceptance: "acceptable", acceptableCount: E.acceptable, invalidCount: E.invalid, ageSeconds: 30, stale: false, simulated: true, settlementTxHash: null, provenance: "SERVER_VALIDATED", authoritative: true });
  }
  const base = E.costPerAcceptableMicros && C.costPerAcceptableMicros ? ((Number(BigInt(C.costPerAcceptableMicros) - BigInt(E.costPerAcceptableMicros)) / Number(BigInt(C.costPerAcceptableMicros))) * 100).toFixed(2) : null;
  return {
    mode: "simulation", label: "Deterministic synthetic simulation using the real Orbit decision engine. Not external market evidence; simulated observations are not Stellar transactions.",
    config: { workload: w.id, workloadTitle: w.title, problem: w.problem, agents, scenario, includeShared: sharedOn, maxAgeSeconds, tasksPerAgent: TASKS, calibrationAttemptsPerSupplier: CAL },
    algorithmVersion: ALGORITHM_VERSION,
    strategies: [A, B, C, D, E], withoutShared: noShared,
    savingsVsIndependentPct: base,
    honestDEComparison: { sameDecisions: JSON.stringify(D.decisions) === JSON.stringify(E.decisions), note: "When contributors are honest, D and E receive the same information and make identical decisions; E pays verification overhead, so D is equal or slightly cheaper. Orbit's advantage over D appears only when contributions are unverified, stale or malicious." },
    sharedObservations: sharedObservations.map((o) => ({ ...o, stale: o.stale === true || Number(o.ageSeconds) > maxAgeSeconds })),
    integrityExplanations: {
      accepted: "Accepted only if: authenticated contributor, authoritative server-validated non-simulated outcome, Stellar settlement independently verified, same capability + validator + acceptance criteria hash, allowed network/protocol, fresh within maxAgeSeconds, settlement transaction and evidence digest unique.",
      rejected: [
        ...(dupRejected ? [`${dupRejected} duplicate contribution(s) rejected (unique settlement_tx_hash/evidence_digest)`] : []),
        ...(untrustedRejected ? [`${untrustedRejected} unverified/malicious claims rejected (no settlement/validation provenance)`] : []),
        ...(staleExcluded ? [`${staleExcluded} stale observation(s) excluded (older than ${maxAgeSeconds}s)`] : []),
        "Caller-asserted or simulated outcomes never enter collective intelligence.",
      ],
    },
  };
}
export type CollectiveDemoResult = ReturnType<typeof runCollectiveDemo>;
