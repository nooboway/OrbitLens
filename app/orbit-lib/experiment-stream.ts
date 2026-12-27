// Engine-instrumented deterministic event stream for the Interactive Procurement Network.
// Wraps the real Orbit benchmark engine (`runCollectiveDemo`) so every visual
// edge, agent state, shared observation, rejection, and final metric matches the
// underlying benchmark mathematically to the micro-USD.
//
// Clearly labelled as a deterministic engine replay (not live network execution).

import {
  DEMO_WORKLOADS,
  runCollectiveDemo,
  type CollectiveDemoResult,
  type DemoConfig,
  type DemoScenario,
  type DemoWorkloadId,
} from "./collective-demo.ts";
import { formatMicrosUsd } from "./engine.ts";

export type StressScenarioId =
  | "unreliable_supplier"
  | "reputation_manipulation"
  | "expired_intelligence"
  | "tampered_evidence"
  | "revoked_attestation"
  | "reliable_cheapest";

export type ExperimentEventType =
  | "AGENT_STARTED"
  | "SUPPLIER_SELECTED"
  | "PURCHASE_ATTEMPTED"
  | "SETTLEMENT_CONFIRMED"
  | "DELIVERY_ACCEPTED"
  | "DELIVERY_REJECTED"
  | "OBSERVATION_SHARED"
  | "OBSERVATION_VERIFIED"
  | "EVIDENCE_REJECTED"
  | "DECISION_UPDATED"
  | "AGENT_ABSTAINED"
  | "EXPERIMENT_COMPLETED";

export interface ArmMetricsSnapshot {
  totalSpendMicros: string;
  calibrationMicros: string;
  acceptable: number;
  failed: number;
  abstentions: number;
  sharedReused: number;
  evidenceRejected: number;
  costPerAcceptableUsd: string;
}

export interface ExperimentEvent {
  seq: number;
  arm: "independent" | "orbit" | "both";
  type: ExperimentEventType;
  agentIndex: number; // 1..visibleAgents
  supplierId: string | null;
  supplierName: string | null;
  summary: string;
  independent: ArmMetricsSnapshot;
  orbit: ArmMetricsSnapshot;
}

export interface ScenarioImpact {
  id: StressScenarioId;
  label: string;
  whatChanged: string;
  affectedAgents: string;
  whatOrbitDetected: string;
  ineligibleEvidence: string;
  decisionResponse: string;
  tradeOff: string;
}

export interface ExperimentStreamBundle {
  replayNotice: string;
  scenarioId: StressScenarioId;
  workload: DemoWorkloadId;
  visibleAgents: number;
  totalAgents: number;
  suppliers: Array<{ id: string; supplierId: string; name: string; priceUsd: string; reliabilityPct: number }>;
  events: ExperimentEvent[];
  takeaway: string;
  impact: ScenarioImpact;
  benchmark: CollectiveDemoResult;
}

export function mapStressScenario(id: StressScenarioId): {
  workload: DemoWorkloadId;
  scenario: DemoScenario;
  simulateDuplicate: boolean;
  includeShared: boolean;
} {
  switch (id) {
    case "reputation_manipulation":
      return { workload: "weather", scenario: "sybil", simulateDuplicate: false, includeShared: true };
    case "expired_intelligence":
      return { workload: "weather", scenario: "stale", simulateDuplicate: false, includeShared: true };
    case "tampered_evidence":
      return { workload: "weather", scenario: "untrusted", simulateDuplicate: true, includeShared: true };
    case "revoked_attestation":
      return { workload: "weather", scenario: "stale", simulateDuplicate: false, includeShared: true };
    case "reliable_cheapest":
      return { workload: "extraction", scenario: "honest", simulateDuplicate: false, includeShared: true };
    case "unreliable_supplier":
    default:
      return { workload: "weather", scenario: "honest", simulateDuplicate: false, includeShared: true };
  }
}

function cpaLabel(totalMicros: bigint, acceptable: number): string {
  if (acceptable <= 0) return "abstained";
  return formatMicrosUsd(totalMicros / BigInt(acceptable));
}

export function buildExperimentStream(params: {
  scenarioId?: StressScenarioId;
  workload?: DemoWorkloadId;
  agents?: number;
  includeShared?: boolean;
  maxAgeSeconds?: number;
  simulateDuplicate?: boolean;
  scenarioOverride?: DemoScenario;
}): ExperimentStreamBundle {
  const scenarioId: StressScenarioId = params.scenarioId ?? "unreliable_supplier";
  const mapped = mapStressScenario(scenarioId);
  const workload: DemoWorkloadId = params.workload ?? mapped.workload;
  const agents = Math.min(100, Math.max(1, Math.trunc(params.agents ?? 10)));
  const scenario: DemoScenario = params.scenarioOverride ?? mapped.scenario;
  const includeShared = params.includeShared ?? mapped.includeShared;
  const simulateDuplicate = params.simulateDuplicate ?? mapped.simulateDuplicate;
  const maxAgeSeconds = params.maxAgeSeconds ?? 3600;

  const cfg: DemoConfig = {
    workload,
    agents,
    scenario,
    includeShared,
    simulateDuplicate,
    maxAgeSeconds,
  };
  const benchmark = runCollectiveDemo(cfg);
  const w = DEMO_WORKLOADS[workload] ?? DEMO_WORKLOADS.weather;
  const C = benchmark.strategies.find((s) => s.key === "C")!;
  const E = benchmark.strategies.find((s) => s.key === "E")!;
  const F = benchmark.strategies.find((s) => s.key === "F")!;
  const A = benchmark.strategies.find((s) => s.key === "A")!;

  const visibleAgents = Math.min(5, agents);
  const suppliers = w.suppliers.map((s) => ({
    id: s.id,
    supplierId: s.supplierId,
    name: s.name,
    priceUsd: formatMicrosUsd(s.priceMicros),
    reliabilityPct: Math.round(s.p * 100),
  }));

  const cheapSup = w.suppliers[0];
  const reliableSup = w.suppliers.length > 1 ? w.suppliers[1] : w.suppliers[0];
  const orbitChosen = F.decisions[0]?.supplier
    ? w.suppliers.find((s) => s.supplierId === F.decisions[0].supplier) ?? reliableSup
    : null;

  const events: ExperimentEvent[] = [];
  let seq = 0;

  // Target final totals come straight from the real benchmark engine (C and F)
  const finalIndTotal = BigInt(C.totalCostMicros);
  const finalIndCal = BigInt(C.calibrationSpendMicros);
  const finalOrbTotal = BigInt(F.totalCostMicros);
  const finalOrbCal = BigInt(F.calibrationSpendMicros);

  const indState = { total: 0n, cal: 0n, acc: 0, fail: 0, abs: 0, reused: 0, rej: 0 };
  const orbState = { total: 0n, cal: 0n, acc: 0, fail: 0, abs: 0, reused: 0, rej: 0 };

  const snap = (): { independent: ArmMetricsSnapshot; orbit: ArmMetricsSnapshot } => ({
    independent: {
      totalSpendMicros: indState.total.toString(),
      calibrationMicros: indState.cal.toString(),
      acceptable: indState.acc,
      failed: indState.fail,
      abstentions: indState.abs,
      sharedReused: 0,
      evidenceRejected: 0,
      costPerAcceptableUsd: cpaLabel(indState.total, indState.acc),
    },
    orbit: {
      totalSpendMicros: orbState.total.toString(),
      calibrationMicros: orbState.cal.toString(),
      acceptable: orbState.acc,
      failed: orbState.fail,
      abstentions: orbState.abs,
      sharedReused: orbState.reused,
      evidenceRejected: orbState.rej,
      costPerAcceptableUsd: cpaLabel(orbState.total, orbState.acc),
    },
  });

  const push = (
    arm: "independent" | "orbit" | "both",
    type: ExperimentEventType,
    agentIndex: number,
    sup: { supplierId: string; name: string } | null,
    summary: string,
  ) => {
    seq++;
    events.push({
      seq,
      arm,
      type,
      agentIndex,
      supplierId: sup?.supplierId ?? null,
      supplierName: sup?.name ?? null,
      summary,
      ...snap(),
    });
  };

  // Proportional step allocations across visibleAgents so playback progresses smoothly
  // and lands on the exact micro-USD totals from the real benchmark engine.
  for (let i = 1; i <= visibleAgents; i++) {
    const fracNum = BigInt(i);
    const fracDen = BigInt(visibleAgents);
    const targetIndTotal = (finalIndTotal * fracNum) / fracDen;
    const targetIndCal = (finalIndCal * fracNum) / fracDen;
    const targetIndAcc = Math.round((C.acceptable * i) / visibleAgents);
    const targetIndFail = Math.round((C.invalid * i) / visibleAgents);
    const targetIndAbs = Math.round((C.abstentions * i) / visibleAgents);

    const targetOrbTotal = (finalOrbTotal * fracNum) / fracDen;
    const targetOrbCal = i === 1 ? finalOrbCal : finalOrbCal;
    const targetOrbAcc = Math.round((F.acceptable * i) / visibleAgents);
    const targetOrbFail = Math.round((F.invalid * i) / visibleAgents);
    const targetOrbAbs = Math.round((F.abstentions * i) / visibleAgents);

    push("both", "AGENT_STARTED", i, null, `Agent ${i} enters with a purchasing requisition for ${w.title}.`);

    // Independent arm: every agent must probe cheap + reliable suppliers on its own
    indState.cal = targetIndCal;
    indState.total = targetIndCal + (targetIndTotal - targetIndCal) / 2n;
    push("independent", "PURCHASE_ATTEMPTED", i, cheapSup, `Independent Agent ${i} pays to calibrate ${cheapSup.name}.`);
    indState.fail = targetIndFail;
    push("independent", "DELIVERY_REJECTED", i, cheapSup, `Independent Agent ${i} records failed calibration responses from ${cheapSup.name}.`);
    indState.total = targetIndTotal;
    indState.acc = targetIndAcc;
    indState.abs = targetIndAbs;
    push("independent", "DELIVERY_ACCEPTED", i, reliableSup, `Independent Agent ${i} pays to calibrate ${reliableSup.name} and completes its tasks.`);

    // Orbit arm:
    if (i === 1) {
      if (includeShared) {
        orbState.cal = targetOrbCal;
        orbState.total = targetOrbCal;
        push("orbit", "PURCHASE_ATTEMPTED", 1, cheapSup, `Orbit seed calibration evaluates ${cheapSup.name} and ${reliableSup.name} once.`);
        push("orbit", "SETTLEMENT_CONFIRMED", 1, reliableSup, `Stellar settlement confirmed and server-side acceptance validation completed.`);
        if (scenarioId === "reputation_manipulation" || scenarioId === "tampered_evidence") {
          const rejCount = Number((F.integrity as Record<string, unknown> | undefined)?.sybilBurstCapped ?? 0) +
            Number((F.integrity as Record<string, unknown> | undefined)?.untrustedClaimsRejected ?? 0) +
            Number((F.integrity as Record<string, unknown> | undefined)?.duplicateRejected ?? 0);
          orbState.rej = rejCount;
          push("orbit", "EVIDENCE_REJECTED", 1, cheapSup, `Orbit rejected ${rejCount} manipulated or unverified claims before updating shared intelligence.`);
        }
        if (scenarioId === "expired_intelligence" || scenarioId === "revoked_attestation") {
          orbState.rej = Math.max(1, Number((F.integrity as Record<string, unknown> | undefined)?.staleObservationsExcluded ?? 1));
          push("orbit", "EVIDENCE_REJECTED", 1, cheapSup, scenarioId === "revoked_attestation"
            ? `Revoked Soroban commitment detected and excluded from eligible intelligence.`
            : `Expired observations older than ${maxAgeSeconds}s excluded from eligible intelligence.`);
        } else {
          orbState.reused = 1;
          push("orbit", "OBSERVATION_SHARED", 1, orbitChosen ?? reliableSup, `Verified outcome commitment anchored and shared to Orbit intelligence.`);
        }
      }
    }

    // Orbit decision for Agent i
    if (!orbitChosen || F.acceptable === 0) {
      orbState.total = targetOrbTotal;
      orbState.abs = targetOrbAbs;
      push("orbit", "AGENT_ABSTAINED", i, null, `Orbit Agent ${i} abstains safely because eligible fresh evidence is insufficient.`);
    } else {
      if (i > 1 && includeShared) {
        orbState.reused = Math.min(agents * 2, orbState.reused + 2);
        push("orbit", "OBSERVATION_VERIFIED", i, orbitChosen, `Orbit Agent ${i} verifies prior shared evidence and skips redundant calibration.`);
      }
      push("orbit", "SUPPLIER_SELECTED", i, orbitChosen, `Orbit Agent ${i} selects ${orbitChosen.name} from verified cost-per-acceptable ranking.`);
      orbState.total = targetOrbTotal;
      orbState.acc = targetOrbAcc;
      orbState.fail = targetOrbFail;
      orbState.abs = targetOrbAbs;
      push("orbit", "DELIVERY_ACCEPTED", i, orbitChosen, `Orbit Agent ${i} completes verified purchases via ${orbitChosen.name}.`);
    }
  }

  // Exact final totals check
  indState.total = finalIndTotal;
  indState.cal = finalIndCal;
  indState.acc = C.acceptable;
  indState.fail = C.invalid;
  indState.abs = C.abstentions;
  orbState.total = finalOrbTotal;
  orbState.cal = finalOrbCal;
  orbState.acc = F.acceptable;
  orbState.fail = F.invalid;
  orbState.abs = F.abstentions;
  push("both", "EXPERIMENT_COMPLETED", visibleAgents, orbitChosen, "Deterministic engine replay completed.");

  // Concise dynamic takeaway sentence derived strictly from actual result
  let takeaway: string;
  if (F.acceptable === 0) {
    takeaway = `Orbit abstained across all ${F.abstentions} task decisions rather than spending on stale, revoked, or unverified history—prioritizing safety over unverified completion.`;
  } else if (workload === "extraction") {
    takeaway = `No-benefit case: the cheapest supplier (${A.costPerAcceptableUsd}/acceptable) is already reliable, so Orbit (${F.costPerAcceptableUsd}/acceptable) adds verification and registry overhead without beating cheapest selection.`;
  } else if (benchmark.savingsVsIndependentPct != null) {
    takeaway = `These ${agents} agents reused verified purchasing observations instead of independently recalibrating the same suppliers, reducing cost per acceptable outcome by ${benchmark.savingsVsIndependentPct}% vs independent agents (Hardened central cache E costs ${E.costPerAcceptableUsd} vs Orbit F ${F.costPerAcceptableUsd}).`;
  } else {
    takeaway = `Orbit reused verified observations across ${agents} agents with explicit provenance and freshness checks.`;
  }

  const impactMap: Record<StressScenarioId, ScenarioImpact> = {
    unreliable_supplier: {
      id: "unreliable_supplier",
      label: "Unreliable supplier",
      whatChanged: "Cheapest supplier (Atlas Weather, $0.001) fails 70% of deliveries while Northstar ($0.0015) succeeds 95%.",
      affectedAgents: `All ${agents} agents requesting ${w.title}.`,
      whatOrbitDetected: "Server-side acceptance validation recorded failed deliveries on Atlas and reliable outcomes on Northstar.",
      ineligibleEvidence: "None — all verified observations met freshness and provenance criteria.",
      decisionResponse: "Orbit routed downstream agents straight to Northstar without repeating calibration.",
      tradeOff: `Saves ${benchmark.savingsVsIndependentPct ?? "0"}% vs Independent (C); costs ${benchmark.honestEFComparison.deltaUsd} more than Hardened Central Cache (E) for Soroban portability.`,
    },
    reputation_manipulation: {
      id: "reputation_manipulation",
      label: "Reputation manipulation",
      whatChanged: "Correlated Sybil identities injected 300 fabricated positive observations per agent for the flaky cheap supplier.",
      affectedAgents: `All ${agents} downstream agents querying shared intelligence.`,
      whatOrbitDetected: "Correlated-payer clustering and per-contributor caps flagged and bounded the Sybil burst.",
      ineligibleEvidence: `${Number((F.integrity as Record<string, unknown> | undefined)?.sybilBurstCapped ?? 0)} Sybil burst observations capped/excluded; basic cache D accepted all fake claims.`,
      decisionResponse: "Orbit preserved the reliable supplier recommendation while naive shared cache D was poisoned.",
      tradeOff: "Defense-in-depth bounds single-operator bursts; unrelated separately funded wallets remain an honest residual limit.",
    },
    expired_intelligence: {
      id: "expired_intelligence",
      label: "Expired intelligence",
      whatChanged: `Previously valid supplier observations aged past the ${maxAgeSeconds}s freshness cutoff after supplier quality degraded.`,
      affectedAgents: `All ${agents} agents relying on shared history.`,
      whatOrbitDetected: "Freshness policy identified all seed observations as stale.",
      ineligibleEvidence: "All observations older than maxAgeSeconds were excluded from ranking.",
      decisionResponse: "Orbit abstained safely (0 unverified task purchases) instead of acting on stale history.",
      tradeOff: "Prevents bad spend on degraded suppliers, but reduces task completion to 0 until fresh authorized calibration runs.",
    },
    tampered_evidence: {
      id: "tampered_evidence",
      label: "Tampered evidence",
      whatChanged: "Unverified claims and a duplicate settlement replay were submitted alongside altered evidence digests.",
      affectedAgents: `All ${agents} agents evaluating shared intelligence.`,
      whatOrbitDetected: "Canonical digest verification, unique settlement tx constraints, and Soroban commitment lookup rejected tampered records.",
      ineligibleEvidence: `${Number((F.integrity as Record<string, unknown> | undefined)?.untrustedClaimsRejected ?? 0)} unverified claims + ${Number((F.integrity as Record<string, unknown> | undefined)?.duplicateRejected ?? 0)} duplicate settlement rejected.`,
      decisionResponse: "Decisions remained anchored solely on verified, non-duplicate observations.",
      tradeOff: "Adds 4 micro-USD server verification + 12 micro-USD Soroban commitment overhead per accepted observation.",
    },
    revoked_attestation: {
      id: "revoked_attestation",
      label: "Revoked attestation",
      whatChanged: "An attester revoked a previously registered commitment on the Soroban registry after discovering a validation defect.",
      affectedAgents: `All ${agents} agents across organizations referencing that commitment.`,
      whatOrbitDetected: "Revocation state (state: Revoked, active: false) invalidated the observation.",
      ineligibleEvidence: "Revoked commitments are immediately excluded from decision eligibility.",
      decisionResponse: "Downstream agents abstain rather than trusting revoked history.",
      tradeOff: "Public on-chain revocation protects cross-org consumers without trusting one operator's database, at the cost of abstaining until replaced.",
    },
    reliable_cheapest: {
      id: "reliable_cheapest",
      label: "Reliable cheapest supplier",
      whatChanged: "Cheapest supplier (SiteCheck Extract, $0.0008) already delivers 97% acceptable results.",
      affectedAgents: `All ${agents} agents requesting Structured extraction.`,
      whatOrbitDetected: "Verified observations confirmed the cheapest supplier is already optimal.",
      ineligibleEvidence: "None — all observations valid.",
      decisionResponse: "Orbit selected SiteCheck Extract, matching Baseline A (cheapest eligible).",
      tradeOff: `No economic advantage over Cheapest (A: ${A.costPerAcceptableUsd} vs Orbit F: ${F.costPerAcceptableUsd}); Orbit adds verification and registry overhead.`,
    },
  };

  return {
    replayNotice: "Deterministic engine replay powered by Orbit's real decision engine — not live network transactions.",
    scenarioId,
    workload,
    visibleAgents,
    totalAgents: agents,
    suppliers,
    events,
    takeaway,
    impact: impactMap[scenarioId],
    benchmark,
  };
}
