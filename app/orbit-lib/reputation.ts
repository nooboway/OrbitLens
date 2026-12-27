// Orbit Phase C — Sybil & Reputation Manipulation Hardening.
//
// Defense-in-depth controls for collective procurement intelligence:
// - Per-contributor contribution caps per supplier/capability
// - Supplier self-purchase detection (payer === supplier recipient)
// - Correlated contributor clustering (shared on-chain payer address)
// - Duplicate settlement & evidence digest elimination
// - Time-decayed weighting + hard staleness cutoff
// - Conflicting-observation detection across distinct contributors
// - Contributor concentration limits + minimum contributor diversity
// - Explicit 5-state classification:
//     INSUFFICIENT_EVIDENCE | STALE_EVIDENCE | CONCENTRATED_EVIDENCE |
//     CONFLICTING_EVIDENCE | HIGH_CONFIDENCE
//
// HONEST LIMITATION:
// Wallet addresses and organization accounts are NOT proof of independent
// economic ownership. These controls bound single-operator and correlated-payer
// manipulation without falsely claiming complete Sybil resistance.

import type { EvidenceClass } from "./observer.ts";

export type EvidenceQualityState =
  | "INSUFFICIENT_EVIDENCE"
  | "STALE_EVIDENCE"
  | "CONCENTRATED_EVIDENCE"
  | "CONFLICTING_EVIDENCE"
  | "HIGH_CONFIDENCE";

export interface ReputationTrustPolicy {
  minEvidence: number;
  maxAgeSeconds: number;
  halfLifeSeconds: number;
  maxPerContributorPerSupplier: number;
  minDistinctContributors: number;
  maxSingleContributorShareBps: number;
  conflictRateSpreadThreshold: number;
  allowedEvidenceClasses?: EvidenceClass[];
  excludeRevoked: boolean;
  excludeSelfPurchases: boolean;
}

export const DEFAULT_REPUTATION_POLICY: ReputationTrustPolicy = {
  minEvidence: 2,
  maxAgeSeconds: 86_400,
  halfLifeSeconds: 43_200, // 12h half-life for time decay
  maxPerContributorPerSupplier: 5,
  minDistinctContributors: 2,
  maxSingleContributorShareBps: 7_500, // 75% max share from one logical contributor
  conflictRateSpreadThreshold: 0.5,
  excludeRevoked: true,
  excludeSelfPurchases: true,
};

export interface SharedObservationInput {
  id: string;
  contributorPseudonym: string;
  payerAddress?: string | null;
  supplierId: string;
  supplierRecipient?: string | null;
  capabilityId: string;
  validatorId: string;
  criteriaHash: string;
  settlementTxHash: string;
  evidenceDigest: string;
  acceptance: "acceptable" | "invalid" | "unknown";
  observedAt: string;
  evidenceClass?: EvidenceClass;
  revokedAt?: string | null;
  supersededBy?: string | null;
  authoritative?: boolean;
  simulated?: boolean;
}

export interface ReputationRejection {
  id: string;
  reason:
    | "DUPLICATE_SETTLEMENT"
    | "DUPLICATE_DIGEST"
    | "REVOKED_OR_SUPERSEDED"
    | "SIMULATED_OR_UNAUTHORITATIVE"
    | "EVIDENCE_CLASS_NOT_ALLOWED"
    | "STALE_OBSERVATION"
    | "SUPPLIER_SELF_PURCHASE"
    | "CONTRIBUTOR_CAP_EXCEEDED";
  detail: string;
}

export interface SupplierReputationSummary {
  supplierId: string;
  state: EvidenceQualityState;
  acceptedCount: number;
  nAcceptableRaw: number;
  nInvalidRaw: number;
  nUnknownRaw: number;
  /** Effective counts after per-contributor cap and time-decay weighting (rounded integer for Wilson engine). */
  nAcceptableEffective: number;
  nInvalidEffective: number;
  nUnknownEffective: number;
  distinctPseudonyms: number;
  effectiveContributorClusters: number;
  correlatedPayerMerges: number;
  maxContributorShareBps: number;
  staleExcludedCount: number;
  cappedExcludedCount: number;
  selfPurchaseExcludedCount: number;
  revokedExcludedCount: number;
  conflictDetected: boolean;
  conflictDetail: string | null;
  concentrationPenaltyApplied: boolean;
  requiresExplicitAuthorization: boolean;
  warnings: string[];
  rejections: ReputationRejection[];
}

export function evaluateSupplierReputation(params: {
  supplierId: string;
  observations: SharedObservationInput[];
  policy?: Partial<ReputationTrustPolicy>;
  nowMs?: number;
}): SupplierReputationSummary {
  const policy: ReputationTrustPolicy = { ...DEFAULT_REPUTATION_POLICY, ...(params.policy ?? {}) };
  const nowMs = params.nowMs ?? Date.now();
  const seenTx = new Set<string>();
  const seenDigest = new Set<string>();
  const rejections: ReputationRejection[] = [];
  const warnings: string[] = [];

  let staleExcludedCount = 0;
  let cappedExcludedCount = 0;
  let selfPurchaseExcludedCount = 0;
  let revokedExcludedCount = 0;

  // Sort newest first so per-contributor cap retains freshest observations.
  const sorted = [...params.observations].sort(
    (a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt),
  );

  // Track logical contributor clusters (merge pseudonyms sharing an observed on-chain payerAddress).
  const contributorCounts = new Map<string, number>();
  const pseudonymsByCluster = new Map<string, Set<string>>();
  const clusterOutcomes = new Map<string, { acceptable: number; invalid: number; unknown: number }>();

  let nAcceptableRaw = 0;
  let nInvalidRaw = 0;
  let nUnknownRaw = 0;
  let weightedAcc = 0;
  let weightedInv = 0;
  let weightedUnk = 0;
  const allPseudonyms = new Set<string>();

  for (const obs of sorted) {
    if (obs.simulated === true || obs.authoritative === false) {
      rejections.push({ id: obs.id, reason: "SIMULATED_OR_UNAUTHORITATIVE", detail: "Non-authoritative or simulated observation rejected" });
      continue;
    }
    if (policy.excludeRevoked && (obs.revokedAt || obs.supersededBy)) {
      revokedExcludedCount++;
      rejections.push({ id: obs.id, reason: "REVOKED_OR_SUPERSEDED", detail: "Observation was revoked or superseded" });
      continue;
    }
    const txLower = obs.settlementTxHash.toLowerCase();
    if (seenTx.has(txLower)) {
      rejections.push({ id: obs.id, reason: "DUPLICATE_SETTLEMENT", detail: `Duplicate settlement tx ${txLower.slice(0, 12)}…` });
      continue;
    }
    if (seenDigest.has(obs.evidenceDigest)) {
      rejections.push({ id: obs.id, reason: "DUPLICATE_DIGEST", detail: "Duplicate evidence digest" });
      continue;
    }
    if (policy.allowedEvidenceClasses?.length && obs.evidenceClass && !policy.allowedEvidenceClasses.includes(obs.evidenceClass)) {
      rejections.push({ id: obs.id, reason: "EVIDENCE_CLASS_NOT_ALLOWED", detail: `Evidence class ${obs.evidenceClass} not permitted by trust policy` });
      continue;
    }
    if (
      policy.excludeSelfPurchases &&
      obs.payerAddress &&
      obs.supplierRecipient &&
      obs.payerAddress.trim().toUpperCase() === obs.supplierRecipient.trim().toUpperCase()
    ) {
      selfPurchaseExcludedCount++;
      rejections.push({ id: obs.id, reason: "SUPPLIER_SELF_PURCHASE", detail: "Payer address matches supplier recipient address" });
      continue;
    }
    const obsMs = Date.parse(obs.observedAt);
    const ageSeconds = Number.isFinite(obsMs) ? Math.max(0, (nowMs - obsMs) / 1000) : Infinity;
    if (ageSeconds > policy.maxAgeSeconds) {
      staleExcludedCount++;
      rejections.push({ id: obs.id, reason: "STALE_OBSERVATION", detail: `Observation age ${Math.round(ageSeconds)}s exceeds maxAgeSeconds ${policy.maxAgeSeconds}s` });
      continue;
    }

    const clusterKey = obs.payerAddress ? `payer:${obs.payerAddress.trim().toUpperCase()}` : `pseudo:${obs.contributorPseudonym}`;
    const curCount = contributorCounts.get(clusterKey) ?? 0;
    if (curCount >= policy.maxPerContributorPerSupplier) {
      cappedExcludedCount++;
      rejections.push({ id: obs.id, reason: "CONTRIBUTOR_CAP_EXCEEDED", detail: `Logical contributor ${clusterKey.slice(0, 20)} exceeded cap of ${policy.maxPerContributorPerSupplier}` });
      continue;
    }

    seenTx.add(txLower);
    seenDigest.add(obs.evidenceDigest);
    contributorCounts.set(clusterKey, curCount + 1);
    allPseudonyms.add(obs.contributorPseudonym);
    const pset = pseudonymsByCluster.get(clusterKey) ?? new Set<string>();
    pset.add(obs.contributorPseudonym);
    pseudonymsByCluster.set(clusterKey, pset);

    const co = clusterOutcomes.get(clusterKey) ?? { acceptable: 0, invalid: 0, unknown: 0 };
    // Exponential time decay: w = 0.5 ^ (age / halfLife), floored at 0.25 within freshness window.
    const decay = policy.halfLifeSeconds > 0 ? Math.max(0.25, Math.pow(0.5, ageSeconds / policy.halfLifeSeconds)) : 1;

    if (obs.acceptance === "acceptable") {
      nAcceptableRaw++;
      co.acceptable++;
      weightedAcc += decay;
    } else if (obs.acceptance === "invalid") {
      nInvalidRaw++;
      co.invalid++;
      weightedInv += decay;
    } else {
      nUnknownRaw++;
      co.unknown++;
      weightedUnk += decay;
    }
    clusterOutcomes.set(clusterKey, co);
  }

  const acceptedCount = nAcceptableRaw + nInvalidRaw + nUnknownRaw;
  const effectiveContributorClusters = contributorCounts.size;
  let correlatedPayerMerges = 0;
  for (const pset of pseudonymsByCluster.values()) {
    if (pset.size > 1) correlatedPayerMerges += pset.size - 1;
  }
  if (correlatedPayerMerges > 0) {
    warnings.push(`Correlated contributor detection merged ${correlatedPayerMerges} pseudonym(s) sharing an identical Stellar payer address.`);
  }
  if (selfPurchaseExcludedCount > 0) {
    warnings.push(`Excluded ${selfPurchaseExcludedCount} suspected supplier self-purchase observation(s) (payer === supplier recipient).`);
  }
  if (cappedExcludedCount > 0) {
    warnings.push(`Capped ${cappedExcludedCount} excess observation(s) exceeding per-contributor limit (${policy.maxPerContributorPerSupplier}).`);
  }

  let maxClusterCount = 0;
  for (const cnt of contributorCounts.values()) if (cnt > maxClusterCount) maxClusterCount = cnt;
  const maxContributorShareBps = acceptedCount > 0 ? Math.round((maxClusterCount / acceptedCount) * 10_000) : 0;

  // Detect conflicting observations between distinct logical contributor clusters.
  let conflictDetected = false;
  let conflictDetail: string | null = null;
  const qualifiedRates: Array<{ cluster: string; rate: number; n: number }> = [];
  for (const [cluster, co] of clusterOutcomes.entries()) {
    const known = co.acceptable + co.invalid;
    if (known >= 2) qualifiedRates.push({ cluster, rate: co.acceptable / known, n: known });
  }
  if (qualifiedRates.length >= 2) {
    qualifiedRates.sort((a, b) => a.rate - b.rate);
    const low = qualifiedRates[0];
    const high = qualifiedRates[qualifiedRates.length - 1];
    const spread = high.rate - low.rate;
    if (spread >= policy.conflictRateSpreadThreshold) {
      conflictDetected = true;
      conflictDetail = `Distinct contributors disagree sharply on ${params.supplierId}: acceptance rates range from ${(low.rate * 100).toFixed(0)}% (n=${low.n}) to ${(high.rate * 100).toFixed(0)}% (n=${high.n}).`;
      warnings.push(conflictDetail);
    }
  }

  // Classify evidence quality state.
  let state: EvidenceQualityState;
  let concentrationPenaltyApplied = false;
  let requiresExplicitAuthorization = false;

  if (acceptedCount < policy.minEvidence) {
    state = staleExcludedCount > 0 ? "STALE_EVIDENCE" : "INSUFFICIENT_EVIDENCE";
    requiresExplicitAuthorization = true;
  } else if (conflictDetected) {
    state = "CONFLICTING_EVIDENCE";
    requiresExplicitAuthorization = true;
  } else if (
    effectiveContributorClusters < policy.minDistinctContributors ||
    maxContributorShareBps > policy.maxSingleContributorShareBps
  ) {
    state = "CONCENTRATED_EVIDENCE";
    concentrationPenaltyApplied = true;
    requiresExplicitAuthorization = true;
    warnings.push(
      `Evidence is concentrated (${effectiveContributorClusters} logical contributor cluster(s), max share ${(maxContributorShareBps / 100).toFixed(1)}%); confidence penalty applied and explicit authorization required.`,
    );
  } else {
    state = "HIGH_CONFIDENCE";
  }

  // Apply concentration discount (50% weight penalty) when evidence is concentrated.
  const multiplier = concentrationPenaltyApplied ? 0.5 : 1.0;
  const nAcceptableEffective = Math.round(weightedAcc * multiplier);
  const nInvalidEffective = Math.round(weightedInv * multiplier);
  const nUnknownEffective = Math.round(weightedUnk * multiplier);

  return {
    supplierId: params.supplierId,
    state,
    acceptedCount,
    nAcceptableRaw,
    nInvalidRaw,
    nUnknownRaw,
    nAcceptableEffective,
    nInvalidEffective,
    nUnknownEffective,
    distinctPseudonyms: allPseudonyms.size,
    effectiveContributorClusters,
    correlatedPayerMerges,
    maxContributorShareBps,
    staleExcludedCount,
    cappedExcludedCount,
    selfPurchaseExcludedCount,
    revokedExcludedCount,
    conflictDetected,
    conflictDetail,
    concentrationPenaltyApplied,
    requiresExplicitAuthorization,
    warnings,
    rejections,
  };
}
