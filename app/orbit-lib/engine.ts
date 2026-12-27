// Orbit procurement decision engine (pure domain module).
// No network, database or payment code lives here. Financial values use
// integer micro-USD (1 USD = 1,000,000 micros) stored as decimal strings and
// BigInt arithmetic; probabilities use fixed-point basis points (1e6 = 100%).
// Statistics (Wilson interval) use floating point only for the interval, then
// quantise to basis points before any cost arithmetic.

import { createHash } from "node:crypto";

export const ALGORITHM_VERSION = "orbit-decision-1.0.0";
export const BPS = 1_000_000;

export type Micros = string;

export interface AcceptanceCriteria {
  validatorId: string;
  criteriaVersion?: number;
  description?: string;
  requiredFields?: string[];
  maxLatencyMs?: number;
  [key: string]: unknown;
}

export interface ProcurementPolicy {
  minEvidence: number;
  allowedNetworks: string[];
  allowedProtocols: string[];
  allowedSupplierIds?: string[];
  approvalThresholdMicros: Micros;
  maxAttempts: number;
  allowExploration?: boolean;
  explorationCapMicros?: Micros;
  dailyBudgetMicros?: Micros;
  maxPerPurchaseMicros?: Micros;
  dailySupplierBudgetMicros?: Micros;
  /** Freshness window for opt-in cross-organization shared observations (seconds). */
  sharedEvidenceMaxAgeSeconds?: number;
}

export interface PurchaseRequisition {
  id: string;
  orgId: string;
  createdBy: string;
  capabilityId: string;
  taskSpec: Record<string, unknown>;
  acceptanceCriteria: AcceptanceCriteria;
  budgetMicros: Micros;
  maxAttempts?: number;
  policy: ProcurementPolicy;
}

export interface SupplierOffer {
  id: string;
  supplierId: string;
  supplierName: string;
  origin: string;
  capabilityId: string;
  acceptanceValidatorId: string;
  method: string;
  route: string;
  description?: string;
  priceMicros: Micros;
  feesMicros?: Micros;
  refundTerms?: string;
  network: string;
  protocol: "x402" | "mpp" | "unknown" | string;
  asset?: string;
  recipient?: string;
  /** provider/origin of this offer record, e.g. agent402, orbit-registry, controlled-testnet */
  source: "agent402" | "orbit-registry" | "controlled-testnet" | string;
  /** Agent402 native ordering (0 = first result returned by /api/route) */
  nativeRank?: number;
  providerScore?: number;
  providerHealth?: number;
  active?: boolean;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

export interface SupplierPerformance {
  supplierId: string;
  capabilityId: string;
  nAcceptable: number;
  nInvalid: number;
  nUnknown: number;
  nSettlementFailed: number;
  confirmedRefundMicros?: Micros;
  evidenceRefs?: string[];
  updatedAt?: string;
}

export type PerformanceState =
  | "PROVEN"
  | "INSUFFICIENT_EVIDENCE"
  | "NO_ACCEPTABLE_EVIDENCE";

export interface PerformanceAssessment {
  state: PerformanceState;
  nTotal: number;
  nAcceptable: number;
  nInvalid: number;
  nUnknown: number;
  nSettlementFailed: number;
  unknownShareBps: number;
  pAcceptableLowBps: number | null;
  pAcceptableHighBps: number | null;
  pAcceptableLow: string | null;
  pAcceptableHigh: string | null;
  netAttemptCostMicros: Micros;
  expectedTotalSpendMicros: Micros | null;
  /** Conservative (upper bound) cost per acceptable outcome, from Wilson lower bound. */
  expectedCostPerAcceptableMicros: Micros | null;
  /** Optimistic (lower bound) cost per acceptable outcome, from Wilson upper bound. */
  expectedCostPerAcceptableOptimisticMicros: Micros | null;
  completionProbabilityBps: number | null;
  completionProbability: string | null;
  expectedAttempts: string | null;
  refundPerAttemptMicros: Micros;
  evidenceRefs: string[];
  limitations: string[];
}

export interface CandidateAssessment {
  offerId: string;
  supplierId: string;
  supplierName: string;
  origin: string;
  capabilityId: string;
  method: string;
  route: string;
  source: string;
  network: string;
  protocol: string;
  eligible: boolean;
  eligibleForOutcomeRanking: boolean;
  rejectionReasons: string[];
  attemptCostMicros: Micros;
  advertisedPriceMicros: Micros;
  feesMicros: Micros;
  performance: PerformanceAssessment;
  rank: number | null;
  recommended: boolean;
  recommendationKind: "proven" | "exploration" | null;
  explanation: string[];
  /** provider metadata kept as untrusted data, not used as Orbit outcomes */
  providerSignals?: { nativeRank?: number; score?: number; health?: number; source: string };
  rawOffer: SupplierOffer;
}

export interface BaselineDecision {
  kind: "cheapest_eligible" | "agent402_native";
  offerId: string | null;
  supplierId: string | null;
  attemptCostMicros: Micros | null;
  reason: string;
}

export interface ProcurementDecision {
  id: string;
  requisitionId: string;
  orgId: string;
  capabilityId: string;
  algorithmVersion: string;
  createdAt: string;
  inputsHash: string;
  status: "RECOMMENDED" | "NO_MEANINGFUL_DIFFERENCE" | "INSUFFICIENT_EVIDENCE" | "NO_ELIGIBLE_OFFER";
  /** Recommendation outcome for display and authorization policy. */
  outcome: "RECOMMENDED" | "NO_MEANINGFUL_DIFFERENCE" | "INSUFFICIENT_EVIDENCE" | "NO_ELIGIBLE_OFFER";
  /** True when the top two proven suppliers' cost-per-acceptable intervals overlap. */
  intervalOverlap: boolean;
  recommendedOfferId: string | null;
  recommendedSupplierId: string | null;
  recommendationKind: "proven" | "exploration" | null;
  candidates: CandidateAssessment[];
  baselines: { cheapestEligible: BaselineDecision; agent402Native: BaselineDecision };
  summary: string;
  limitations: string[];
  policySnapshot: ProcurementPolicy;
  acceptanceCriteriaSnapshot: AcceptanceCriteria;
  budgetMicros: Micros;
  maxAttempts: number;
}

// ---------------------------------------------------------------------------
// Money helpers (integer micro-USD as decimal strings)
// ---------------------------------------------------------------------------

export function assertMicros(value: unknown, label = "amount"): Micros {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`Invalid integer micros for ${label}`);
  }
  return value;
}

export function usdToMicros(input: string | number): Micros {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) throw new Error("Invalid USD amount");
    return usdToMicros(input.toFixed(6));
  }
  const s = String(input).trim();
  const m = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,6}))?$/.exec(s);
  if (!m) throw new Error(`Invalid USD decimal: ${input}`);
  const whole = BigInt(m[1]);
  const frac = BigInt((m[2] ?? "").padEnd(6, "0") || "0");
  return (whole * 1_000_000n + frac).toString();
}

export function formatMicrosUsd(micros: Micros | bigint): string {
  const v = typeof micros === "bigint" ? micros : BigInt(micros);
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `$${whole.toString()}${frac ? "." + frac : ""}`;
}

export function addMicros(...values: Micros[]): Micros {
  return values.reduce((a, b) => a + BigInt(assertMicros(b)), 0n).toString();
}

export function minMicros(a: Micros, b: Micros): Micros {
  return BigInt(a) <= BigInt(b) ? a : b;
}

/** ceil((a * b) / d) using BigInt, d > 0, a,b >= 0 */
export function mulDivCeil(a: bigint, b: bigint, d: bigint): bigint {
  if (d <= 0n) throw new Error("division by non-positive denominator");
  if (a === 0n || b === 0n) return 0n;
  return (a * b + d - 1n) / d;
}

export function bpsToDecimal(bps: number): string {
  return (bps / BPS).toFixed(6).replace(/0+$/, "").replace(/\.$/, "") || "0";
}

// ---------------------------------------------------------------------------
// Lifecycle state machine
// ---------------------------------------------------------------------------

export type RequisitionStatus =
  | "draft"
  | "deciding"
  | "decided"
  | "cancelled";
export type OrderStatus =
  | "draft"
  | "pending_approval"
  | "authorized"
  | "executing"
  | "settlement_pending"
  | "settled"
  | "delivery_unknown"
  | "accepted"
  | "rejected"
  | "failed"
  | "cancelled";
export type ProcurementEntity = "requisition" | "order";

export const TRANSITIONS: Record<ProcurementEntity, Record<string, string[]>> = {
  requisition: {
    draft: ["deciding", "cancelled"],
    deciding: ["decided", "cancelled"],
    decided: ["cancelled"],
    cancelled: [],
  },
  order: {
    draft: ["pending_approval", "authorized", "cancelled"],
    pending_approval: ["authorized", "cancelled"],
    authorized: ["executing", "cancelled"],
    executing: ["settlement_pending", "settled", "failed"],
    settlement_pending: ["settled", "failed"],
    settled: ["accepted", "rejected", "delivery_unknown", "failed"],
    delivery_unknown: ["accepted", "rejected"],
    accepted: [],
    rejected: [],
    failed: [],
    cancelled: [],
  },
};

export const TERMINAL_STATUSES: Record<ProcurementEntity, string[]> = {
  requisition: ["cancelled"],
  order: ["accepted", "rejected", "failed", "cancelled"],
};

export const RECOVERABLE_STATUSES: Record<ProcurementEntity, string[]> = {
  requisition: ["draft", "deciding", "decided"],
  order: ["draft", "pending_approval", "authorized", "executing", "settlement_pending", "settled", "delivery_unknown"],
};

export class OrbitTransitionError extends Error {
  constructor(entity: ProcurementEntity, from: string, to: string) {
    super(`Invalid ${entity} transition: ${from} -> ${to}`);
    this.name = "OrbitTransitionError";
  }
}

export function canTransition(entity: ProcurementEntity, from: string, to: string): boolean {
  return Boolean(TRANSITIONS[entity]?.[from]?.includes(to));
}

export function assertTransition(entity: ProcurementEntity, from: string, to: string): void {
  if (!canTransition(entity, from, to)) throw new OrbitTransitionError(entity, from, to);
}

// ---------------------------------------------------------------------------
// Statistics / performance
// ---------------------------------------------------------------------------

/** Wilson score interval for binomial proportion (z=1.96, 95%). */
export function wilsonInterval(successes: number, total: number, z = 1.96): { low: number; high: number } {
  if (!Number.isInteger(successes) || !Number.isInteger(total) || total < 0 || successes < 0 || successes > total) {
    throw new Error("Invalid binomial counts");
  }
  if (total === 0) return { low: 0, high: 1 };
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

export function performanceKey(supplierId: string, capabilityId: string): string {
  return `${supplierId}::${capabilityId}`;
}

/**
 * Assess one supplier's capability-specific performance.
 * Unknown outcomes are never folded into success or failure: the conservative
 * lower probability treats them as non-acceptable, while the optimistic bound
 * (if any known delivery exists) uses only known delivery outcomes and displays
 * the unknown share separately.
 */
export function assessPerformance(params: {
  supplierId: string;
  capabilityId: string;
  performance: SupplierPerformance | null | undefined;
  priceMicros: Micros;
  feesMicros?: Micros;
  minEvidence: number;
  maxAttempts: number;
}): PerformanceAssessment {
  const { performance: perf, priceMicros, feesMicros = "0", minEvidence, maxAttempts } = params;
  const nAcceptable = Math.max(0, Math.trunc(perf?.nAcceptable ?? 0));
  const nInvalid = Math.max(0, Math.trunc(perf?.nInvalid ?? 0));
  const nUnknown = Math.max(0, Math.trunc(perf?.nUnknown ?? 0));
  const nSettlementFailed = Math.max(0, Math.trunc(perf?.nSettlementFailed ?? 0));
  const nTotal = nAcceptable + nInvalid + nUnknown + nSettlementFailed;
  const unknownShareBps = nTotal ? Math.round((nUnknown / nTotal) * BPS) : 0;
  const grossAttempt = BigInt(assertMicros(priceMicros)) + BigInt(assertMicros(feesMicros));
  const refundTotal = BigInt(assertMicros(perf?.confirmedRefundMicros ?? "0"));
  const refundPerAttempt = nTotal > 0 ? refundTotal / BigInt(nTotal) : 0n;
  const netAttempt = grossAttempt > refundPerAttempt ? grossAttempt - refundPerAttempt : 0n;
  const limitations: string[] = [];
  const base = {
    nTotal,
    nAcceptable,
    nInvalid,
    nUnknown,
    nSettlementFailed,
    unknownShareBps,
    netAttemptCostMicros: netAttempt.toString(),
    refundPerAttemptMicros: refundPerAttempt.toString(),
    evidenceRefs: perf?.evidenceRefs ?? [],
  };

  if (nTotal < minEvidence) {
    limitations.push(
      nTotal === 0
        ? "No outcome observations for this supplier/capability; reliability is not estimated."
        : `Only ${nTotal} observation(s); minimum evidence threshold is ${minEvidence}; no reliability percentage is estimated.`,
    );
    return {
      ...base,
      state: "INSUFFICIENT_EVIDENCE",
      pAcceptableLowBps: null,
      pAcceptableHighBps: null,
      pAcceptableLow: null,
      pAcceptableHigh: null,
      expectedTotalSpendMicros: null,
      expectedCostPerAcceptableMicros: null,
      expectedCostPerAcceptableOptimisticMicros: null,
      completionProbabilityBps: null,
      completionProbability: null,
      expectedAttempts: null,
      limitations,
    };
  }

  // Conservative: unknown + failed settlement count in denominator as non-acceptable.
  const conservative = wilsonInterval(nAcceptable, nTotal).low;
  // Optimistic: only known delivery outcomes (unknowns excluded); fallback to conservative if none.
  const knownDelivery = nAcceptable + nInvalid;
  const optimistic = knownDelivery > 0 ? wilsonInterval(nAcceptable, knownDelivery).high : Math.min(1, conservative);
  const pLowBps = Math.max(0, Math.min(BPS, Math.round(conservative * BPS)));
  const pHighBps = Math.max(pLowBps, Math.min(BPS, Math.round(optimistic * BPS)));

  if (pLowBps <= 0) {
    limitations.push("No acceptable outcome has been observed with sufficient evidence; acceptable probability lower bound is 0.");
    return {
      ...base,
      state: "NO_ACCEPTABLE_EVIDENCE",
      pAcceptableLowBps: 0,
      pAcceptableHighBps: pHighBps,
      pAcceptableLow: "0",
      pAcceptableHigh: bpsToDecimal(pHighBps),
      expectedTotalSpendMicros: null,
      expectedCostPerAcceptableMicros: null,
      expectedCostPerAcceptableOptimisticMicros: null,
      completionProbabilityBps: null,
      completionProbability: null,
      expectedAttempts: null,
      limitations,
    };
  }

  const attempts = Math.max(1, Math.trunc(maxAttempts));
  const p = pLowBps / BPS;
  const q = 1 - p;
  // Probability of at least one acceptable outcome within capped attempts.
  const completion = 1 - Math.pow(q, attempts);
  const expectedAttempts = completion / p; // sum_{i=0}^{K-1} q^i
  const expectedSpend = mulDivCeil(netAttempt, BigInt(Math.max(1, Math.round(expectedAttempts * 1_000_000))), 1_000_000n);
  // cost per acceptable outcome (conditional on eventual success) = netAttempt / p = netAttempt * BPS / pBps
  const costPerAcceptable = mulDivCeil(netAttempt, BigInt(BPS), BigInt(pLowBps));
  // Optimistic lower cost uses the Wilson upper acceptable-probability bound.
  const costPerAcceptableOptimistic = pHighBps > 0 ? mulDivCeil(netAttempt, BigInt(BPS), BigInt(pHighBps)) : costPerAcceptable;
  const completionBps = Math.max(1, Math.min(BPS, Math.round(completion * BPS)));
  if (nUnknown > 0) limitations.push(`${nUnknown} unknown-delivery observation(s) treated as non-acceptable in conservative bound.`);
  if (nSettlementFailed > 0) limitations.push(`${nSettlementFailed} failed settlement observation(s) counted as failed attempts.`);
  if (attempts > 1) limitations.push("Retry cost assumes independent attempts; correlated supplier failures may invalidate that assumption. Refund estimate uses confirmed refunds only.");
  limitations.push("Wilson 95% lower/upper bounds; unknown deliveries are excluded from optimistic bound.");
  return {
    ...base,
    state: "PROVEN",
    pAcceptableLowBps: pLowBps,
    pAcceptableHighBps: pHighBps,
    pAcceptableLow: bpsToDecimal(pLowBps),
    pAcceptableHigh: bpsToDecimal(pHighBps),
    expectedTotalSpendMicros: expectedSpend.toString(),
    expectedCostPerAcceptableMicros: costPerAcceptable.toString(),
    expectedCostPerAcceptableOptimisticMicros: costPerAcceptableOptimistic.toString(),
    completionProbabilityBps: completionBps,
    completionProbability: bpsToDecimal(completionBps),
    expectedAttempts: expectedAttempts.toFixed(4),
    limitations,
  };
}

// ---------------------------------------------------------------------------
// Decision engine
// ---------------------------------------------------------------------------

export interface EvaluateInput {
  requisition: PurchaseRequisition;
  offers: SupplierOffer[];
  performance: SupplierPerformance[];
  nowIso?: string;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export function hashInputs(input: EvaluateInput): string {
  return createHash("sha256").update(stableStringify(input)).digest("hex");
}

export function evaluateOffers(input: EvaluateInput): ProcurementDecision {
  const { requisition, offers, performance } = input;
  const now = input.nowIso ?? new Date().toISOString();
  const policy = requisition.policy;
  const maxAttempts = Math.max(1, Math.min(requisition.maxAttempts ?? policy.maxAttempts, policy.maxAttempts));
  const budget = BigInt(assertMicros(requisition.budgetMicros, "budgetMicros"));
  const maxPerPurchase = policy.maxPerPurchaseMicros !== undefined ? BigInt(assertMicros(policy.maxPerPurchaseMicros, "maxPerPurchaseMicros")) : null;
  const perfIndex = new Map<string, SupplierPerformance>();
  for (const p of performance) perfIndex.set(performanceKey(p.supplierId, p.capabilityId), p);

  const candidates: CandidateAssessment[] = offers.map((offer) => {
    const rejectionReasons: string[] = [];
    const price = BigInt(assertMicros(offer.priceMicros, "offer.priceMicros"));
    const fees = BigInt(assertMicros(offer.feesMicros ?? "0", "offer.feesMicros"));
    const attemptCost = price + fees;
    const perf = perfIndex.get(performanceKey(offer.supplierId, offer.capabilityId));
    const assessment = assessPerformance({
      supplierId: offer.supplierId,
      capabilityId: offer.capabilityId,
      performance: perf,
      priceMicros: offer.priceMicros,
      feesMicros: offer.feesMicros ?? "0",
      minEvidence: policy.minEvidence,
      maxAttempts,
    });
    if (offer.active === false) rejectionReasons.push("OFFER_INACTIVE");
    if (offer.expiresAt && Date.parse(offer.expiresAt) <= Date.parse(now)) rejectionReasons.push("OFFER_EXPIRED");
    if (offer.capabilityId !== requisition.capabilityId) rejectionReasons.push("CAPABILITY_MISMATCH");
    if (offer.acceptanceValidatorId !== requisition.acceptanceCriteria.validatorId) rejectionReasons.push("ACCEPTANCE_CRITERIA_MISMATCH");
    if (!policy.allowedNetworks.includes(offer.network)) rejectionReasons.push(`NETWORK_NOT_ALLOWED:${offer.network}`);
    if (!policy.allowedProtocols.includes(offer.protocol)) rejectionReasons.push(`PROTOCOL_NOT_ALLOWED:${offer.protocol}`);
    if (policy.allowedSupplierIds && !policy.allowedSupplierIds.includes(offer.supplierId)) rejectionReasons.push("SUPPLIER_NOT_ALLOWED");
    if (price <= 0n) rejectionReasons.push("NON_POSITIVE_PRICE");
    if (attemptCost > budget) rejectionReasons.push("ATTEMPT_COST_EXCEEDS_REQUISITION_BUDGET");
    if (maxPerPurchase !== null && attemptCost > maxPerPurchase) rejectionReasons.push("EXCEEDS_MAX_PER_PURCHASE");
    const eligible = rejectionReasons.length === 0;
    const canOutcomeRank = eligible && assessment.state === "PROVEN";
    const priceText = formatMicrosUsd(attemptCost);
    const explanation: string[] = [];
    if (eligible) {
      explanation.push(`Eligible: capability, acceptance validator, network ${offer.network}, protocol ${offer.protocol}, supplier policy and budget ${formatMicrosUsd(budget)} satisfied; normalized attempt cost ${priceText}.`);
    } else {
      explanation.push(`Ineligible: ${rejectionReasons.join(", ")}.`);
    }
    if (assessment.state === "INSUFFICIENT_EVIDENCE") {
      explanation.push(`Performance state INSUFFICIENT_EVIDENCE (${assessment.nTotal} observations < ${policy.minEvidence}); no performance percentage is assigned.`);
    } else if (assessment.state === "NO_ACCEPTABLE_EVIDENCE") {
      explanation.push("Performance state NO_ACCEPTABLE_EVIDENCE; acceptable probability lower bound 0; not recommendable by outcome model.");
    } else {
      explanation.push(`Capability evidence: ${assessment.nAcceptable} acceptable, ${assessment.nInvalid} invalid, ${assessment.nUnknown} unknown, ${assessment.nSettlementFailed} settlement-failed; conservative acceptable probability ${assessment.pAcceptableLow} (95% Wilson lower bound), optimistic ${assessment.pAcceptableHigh}; estimated cost per acceptable outcome ${formatMicrosUsd(assessment.expectedCostPerAcceptableMicros ?? "0")} (conservative upper; optimistic lower ${formatMicrosUsd(assessment.expectedCostPerAcceptableOptimisticMicros ?? assessment.expectedCostPerAcceptableMicros ?? "0")}) with ${maxAttempts} attempt(s) allowed.`);
    }
    const providerSignals = offer.source === "agent402"
      ? { source: "agent402", nativeRank: offer.nativeRank, score: offer.providerScore, health: offer.providerHealth }
      : undefined;
    if (providerSignals) explanation.push("Agent402 provider signals (ranking/health) are shown as external provider metadata, not Orbit outcome measurements.");
    return {
      offerId: offer.id,
      supplierId: offer.supplierId,
      supplierName: offer.supplierName,
      origin: offer.origin,
      capabilityId: offer.capabilityId,
      method: offer.method,
      route: offer.route,
      source: offer.source,
      network: offer.network,
      protocol: offer.protocol,
      eligible,
      eligibleForOutcomeRanking: canOutcomeRank,
      rejectionReasons,
      attemptCostMicros: attemptCost.toString(),
      advertisedPriceMicros: price.toString(),
      feesMicros: fees.toString(),
      performance: assessment,
      rank: null,
      recommended: false,
      recommendationKind: null,
      explanation,
      providerSignals,
      rawOffer: offer,
    };
  });

  const eligible = candidates.filter((c) => c.eligible);
  const proven = eligible
    .filter((c) => c.performance.state === "PROVEN" && c.performance.expectedCostPerAcceptableMicros != null)
    .sort((a, b) => {
      const ca = BigInt(a.performance.expectedCostPerAcceptableMicros!);
      const cb = BigInt(b.performance.expectedCostPerAcceptableMicros!);
      if (ca !== cb) return ca < cb ? -1 : 1;
      const pa = BigInt(a.attemptCostMicros);
      const pb = BigInt(b.attemptCostMicros);
      if (pa !== pb) return pa < pb ? -1 : 1;
      return a.offerId.localeCompare(b.offerId);
    });

  // Uncertainty overlap: if the second-best proven supplier's optimistic lower
  // cost is at or below the best supplier's conservative upper cost, the
  // intervals overlap and Orbit must not present the top offer as conclusively
  // superior.
  const topProven = proven[0] ?? null;
  // Compare against the best proven offer from a DIFFERENT supplier; multiple
  // endpoints from the same supplier share the same outcome history.
  const secondProven = topProven ? proven.find((c) => c.supplierId !== topProven.supplierId) ?? null : null;
  const intervalOverlap = Boolean(
    topProven &&
    secondProven &&
    topProven.performance.expectedCostPerAcceptableMicros != null &&
    secondProven.performance.expectedCostPerAcceptableOptimisticMicros != null &&
    BigInt(secondProven.performance.expectedCostPerAcceptableOptimisticMicros) <= BigInt(topProven.performance.expectedCostPerAcceptableMicros),
  );
  let recommended: CandidateAssessment | null = intervalOverlap ? null : topProven;
  let recommendationKind: "proven" | "exploration" | null = recommended ? "proven" : null;
  if (intervalOverlap && topProven && secondProven) {
    const overlapNote = `Cost-per-acceptable intervals overlap (${topProven.supplierName}: ${formatMicrosUsd(topProven.performance.expectedCostPerAcceptableOptimisticMicros ?? topProven.performance.expectedCostPerAcceptableMicros ?? "0")}–${formatMicrosUsd(topProven.performance.expectedCostPerAcceptableMicros ?? "0")}; ${secondProven.supplierName}: ${formatMicrosUsd(secondProven.performance.expectedCostPerAcceptableOptimisticMicros ?? secondProven.performance.expectedCostPerAcceptableMicros ?? "0")}–${formatMicrosUsd(secondProven.performance.expectedCostPerAcceptableMicros ?? "0")}). No meaningful difference established; explicit approval required.`;
    topProven.explanation.push(overlapNote);
    secondProven.explanation.push(overlapNote);
  }
  if (!proven.length && policy.allowExploration) {
    const cap = BigInt(assertMicros(policy.explorationCapMicros ?? "0", "explorationCapMicros"));
    const exploratory = eligible
      .filter((c) => BigInt(c.attemptCostMicros) <= cap)
      .sort((a, b) => {
        const pa = BigInt(a.attemptCostMicros);
        const pb = BigInt(b.attemptCostMicros);
        return pa !== pb ? (pa < pb ? -1 : 1) : a.offerId.localeCompare(b.offerId);
      });
    if (exploratory[0]) {
      recommended = exploratory[0];
      recommendationKind = "exploration";
    }
  }
  if (recommended) {
    recommended.recommended = true;
    recommended.recommendationKind = recommendationKind;
    recommended.rank = 1;
    recommended.explanation.push(
      recommendationKind === "exploration"
        ? "Selected for bounded exploration under explicitly authorized policy; not ranked by outcome performance; approval required."
        : `Selected by lowest conservative expected cost per acceptable outcome (${formatMicrosUsd(recommended.performance.expectedCostPerAcceptableMicros ?? "0")}).`,
    );
  }
  // Assign deterministic ranks: proven candidates by expected cost, then exploration pick.
  const ranked = [
    ...proven,
    ...(recommended && recommendationKind === "exploration" ? [recommended] : []),
  ];
  ranked.forEach((c, i) => { c.rank = i + 1; });

  // Baseline A: cheapest eligible by normalized attempt cost (hard eligibility; may be unproven).
  const cheapest = [...eligible].sort((a, b) => {
    const pa = BigInt(a.attemptCostMicros);
    const pb = BigInt(b.attemptCostMicros);
    return pa !== pb ? (pa < pb ? -1 : 1) : a.offerId.localeCompare(b.offerId);
  })[0];
  const cheapestEligible: BaselineDecision = cheapest
    ? {
        kind: "cheapest_eligible",
        offerId: cheapest.offerId,
        supplierId: cheapest.supplierId,
        attemptCostMicros: cheapest.attemptCostMicros,
        reason: "Lowest normalized advertised price among hard-eligible offers; no outcome adjustment.",
      }
    : { kind: "cheapest_eligible", offerId: null, supplierId: null, attemptCostMicros: null, reason: "No eligible offer." };

  // Baseline B: Agent402 native routing = first eligible offer in Agent402's native result order.
  const agentOffers = eligible
    .filter((c) => c.source === "agent402")
    .sort((a, b) => {
      const ra = a.providerSignals?.nativeRank ?? Number.MAX_SAFE_INTEGER;
      const rb = b.providerSignals?.nativeRank ?? Number.MAX_SAFE_INTEGER;
      return ra !== rb ? ra - rb : a.offerId.localeCompare(b.offerId);
    });
  const native = agentOffers[0];
  const agent402Native: BaselineDecision = native
    ? {
        kind: "agent402_native",
        offerId: native.offerId,
        supplierId: native.supplierId,
        attemptCostMicros: native.attemptCostMicros,
        reason: "First hard-eligible offer in Agent402 /api/route native result order (same eligibility constraints as all arms).",
      }
    : { kind: "agent402_native", offerId: null, supplierId: null, attemptCostMicros: null, reason: "No eligible Agent402 offer returned." };

  const status: ProcurementDecision["status"] = !eligible.length
    ? "NO_ELIGIBLE_OFFER"
    : recommended
      ? "RECOMMENDED"
      : proven.length
        ? "NO_MEANINGFUL_DIFFERENCE"
        : "INSUFFICIENT_EVIDENCE";

  const limitations = [
    "Supplier performance is capability-specific and updated only from server-validated outcomes.",
    "Cold-start suppliers with fewer than minEvidence observations receive no numeric performance percentage.",
    "Unknown delivery outcomes are never counted as acceptable; see conservative/optimistic bounds.",
    "Retry cost uses capped-retry expectation under independent-attempt assumption; correlated failures require fresh assessment.",
    "Agent402 provider ranking/health signals are external metadata, not Orbit outcome measurements.",
  ];
  if (recommendationKind === "exploration") limitations.push("Recommendation is exploratory (cold-start policy), not based on outcome performance; approval required.");
  if (intervalOverlap) limitations.push("Top proven suppliers' cost-per-acceptable intervals overlap; no meaningful difference is established and no automatic recommendation is made.");

  const summary = recommended
    ? `Recommended ${recommended.supplierName} (${recommended.origin}) via ${recommended.method} ${recommended.route}: ${recommendationKind === "exploration" ? "bounded exploration" : `expected cost per acceptable outcome ${formatMicrosUsd(recommended.performance.expectedCostPerAcceptableMicros ?? "0")} (conservative upper)`}; normalized attempt cost ${formatMicrosUsd(recommended.attemptCostMicros)}.`
    : intervalOverlap
      ? "No meaningful difference established: the top proven suppliers' cost-per-acceptable intervals overlap. Eligible offers require explicit approval."
      : eligible.length
        ? "No supplier has sufficient server-validated outcome evidence for an outcome-adjusted recommendation; price-only candidates are available as baselines or for explicitly authorized exploration."
        : "No offer passed hard eligibility constraints.";

  const decisionBase = {
    requisitionId: requisition.id,
    orgId: requisition.orgId,
    capabilityId: requisition.capabilityId,
    algorithmVersion: ALGORITHM_VERSION,
    createdAt: now,
    status,
    outcome: status,
    intervalOverlap,
    recommendedOfferId: recommended?.offerId ?? null,
    recommendedSupplierId: recommended?.supplierId ?? null,
    recommendationKind,
    candidates,
    baselines: { cheapestEligible, agent402Native },
    summary,
    limitations,
    policySnapshot: policy,
    acceptanceCriteriaSnapshot: requisition.acceptanceCriteria,
    budgetMicros: budget.toString(),
    maxAttempts,
  };
  const inputsHash = hashInputs({ requisition, offers, performance, nowIso: now });
  return {
    id: `dec_${inputsHash.slice(0, 24)}`,
    ...decisionBase,
    inputsHash,
  };
}

// ---------------------------------------------------------------------------
// Savings
// ---------------------------------------------------------------------------

export interface SavingsAssessment {
  orbitCostMicros: Micros;
  orbitAcceptable: number;
  baselineKind: "cheapest_eligible" | "agent402_native" | "custom";
  baselineCostMicros: Micros | null;
  baselineAcceptable: number | null;
  orbitCostPerAcceptableMicros: Micros | null;
  baselineCostPerAcceptableMicros: Micros | null;
  realizedSavingsMicros: Micros | null;
  realizedSavingsPct: string | null;
  claimable: boolean;
  reason: string;
  notes: string[];
}

/** Authoritative realized savings from actual executed outcomes only. */
export function computeRealizedSavings(params: {
  orbitCostMicros: Micros;
  orbitAcceptable: number;
  baselineKind: "cheapest_eligible" | "agent402_native" | "custom";
  baselineCostMicros: Micros | null;
  baselineAcceptable: number | null;
  notes?: string[];
}): SavingsAssessment {
  const orbitCost = BigInt(assertMicros(params.orbitCostMicros, "orbitCostMicros"));
  const notes = params.notes ?? [];
  const base: SavingsAssessment = {
    orbitCostMicros: params.orbitCostMicros,
    orbitAcceptable: Math.max(0, Math.trunc(params.orbitAcceptable)),
    baselineKind: params.baselineKind,
    baselineCostMicros: params.baselineCostMicros,
    baselineAcceptable: params.baselineAcceptable,
    orbitCostPerAcceptableMicros: null,
    baselineCostPerAcceptableMicros: null,
    realizedSavingsMicros: null,
    realizedSavingsPct: null,
    claimable: false,
    reason: "",
    notes,
  };
  if (base.orbitAcceptable <= 0) {
    return { ...base, reason: "No acceptable outcome: cost per acceptable outcome is undefined; no savings can be claimed." };
  }
  const orbitCpa = orbitCost / BigInt(base.orbitAcceptable);
  base.orbitCostPerAcceptableMicros = orbitCpa.toString();
  const baselineAcceptable = params.baselineAcceptable;
  if (params.baselineCostMicros == null || baselineAcceptable == null) {
    return { ...base, reason: "Baseline outcome not executed/observed; realized savings cannot be claimed (projected estimate only).", notes: [...notes, "Baseline projected cost is not a realized outcome."] };
  }
  if (baselineAcceptable <= 0) {
    return { ...base, reason: "Baseline produced no acceptable outcome; realized savings cannot be expressed as a finite cost-per-acceptable comparison." };
  }
  const baselineCost = BigInt(assertMicros(params.baselineCostMicros, "baselineCostMicros"));
  const baseCpa = baselineCost / BigInt(baselineAcceptable);
  base.baselineCostPerAcceptableMicros = baseCpa.toString();
  if (baseCpa === 0n) return { ...base, reason: "Baseline cost per acceptable outcome is zero; percentage savings undefined." };
  const diff = baseCpa - orbitCpa;
  base.realizedSavingsMicros = diff.toString();
  base.realizedSavingsPct = ((Number(diff) / Number(baseCpa)) * 100).toFixed(2);
  base.claimable = true;
  base.reason = "Realized cost per acceptable outcome comparison from executed/verified outcomes.";
  return base;
}

/** Projected savings from a decision vs a price-only baseline (clearly an estimate). */
export function projectedSavingsVsBaseline(
  decision: ProcurementDecision,
  baselineKind: "cheapest_eligible" | "agent402_native",
): { orbitExpectedCostPerAcceptableMicros: Micros | null; baselineAttemptCostMicros: Micros | null; projectedSavingsMicros: Micros | null; note: string } {
  const rec = decision.candidates.find((c) => c.offerId === decision.recommendedOfferId);
  const baseline = baselineKind === "cheapest_eligible" ? decision.baselines.cheapestEligible : decision.baselines.agent402Native;
  const note = "Projected comparison uses Orbit accepted-outcome estimate vs baseline advertised single-attempt cost; baseline outcome performance is unverified until executed. Not a realized saving.";
  if (!rec || !rec.performance.expectedCostPerAcceptableMicros || !baseline.attemptCostMicros) {
    return { orbitExpectedCostPerAcceptableMicros: rec?.performance.expectedCostPerAcceptableMicros ?? null, baselineAttemptCostMicros: baseline.attemptCostMicros, projectedSavingsMicros: null, note };
  }
  const diff = BigInt(baseline.attemptCostMicros) - BigInt(rec.performance.expectedCostPerAcceptableMicros);
  return {
    orbitExpectedCostPerAcceptableMicros: rec.performance.expectedCostPerAcceptableMicros,
    baselineAttemptCostMicros: baseline.attemptCostMicros,
    projectedSavingsMicros: diff.toString(),
    note,
  };
}
