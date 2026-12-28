// Safe, short-lived, session-isolated demonstration environment for the
// Orbit Operational Procurement Workspace (/orbit).
//
// Reuses the EXACT real Orbit domain modules (evaluateOffers, normalizeCriteria,
// validateResponse, evaluateSupplierReputation, verifyEvidenceCommitment) inside
// an ephemeral per-session sandbox (15-min TTL, strict op/budget caps, zero DB
// writes, zero mainnet access, zero arbitrary supplier URLs).
//
// Clearly distinguishes recorded controlled Stellar Testnet evidence from live
// new transaction execution — never represents recorded purchases as new spend.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  evaluateOffers,
  stableStringify,
  usdToMicros,
  type ProcurementDecision,
  type ProcurementPolicy,
  type PurchaseRequisition,
  type SupplierOffer,
  type SupplierPerformance,
} from "./engine.ts";
import { normalizeCriteria, requestBindingDigest, validateResponse } from "./validator.ts";
import { evaluateSupplierReputation, type SharedObservationInput } from "./reputation.ts";
import { verifyEvidenceCommitment } from "./soroban-registry.ts";

export const DEMO_SESSION_TTL_MS = 15 * 60_000;
export const DEMO_MAX_SESSIONS = 150;
export const DEMO_MAX_OPS_PER_SESSION = 40;
export const DEMO_CONTRACT_ID = "CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

interface RecordedCase {
  supplierId: string;
  protocol: string;
  settlementTxHash: string;
  settlementLedger: number;
  acceptance: "acceptable" | "invalid";
  evidenceClass: string;
  evidenceDigest: string;
  sorobanTxHash?: string;
  sorobanLedger?: number;
  payer?: string;
}

function loadRecordedTestnetCases(): RecordedCase[] {
  const p = resolve("docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json");
  if (!existsSync(p)) return [];
  try {
    const data = JSON.parse(readFileSync(p, "utf8")) as { cases?: RecordedCase[] };
    return Array.isArray(data.cases) ? data.cases : [];
  } catch {
    return [];
  }
}

export interface DemoOrder {
  id: string;
  requisitionId: string;
  offerId: string;
  supplierId: string;
  supplierName: string;
  protocol: string;
  network: string;
  attemptCostMicros: string;
  authorizedCapMicros: string;
  status: "pending_approval" | "authorized" | "accepted" | "rejected";
  approvalRequired: boolean;
  createdByRole: "requester";
  approvedByRole: "approver" | null;
  approvalTokenDigest: string | null;
  approvalUsed: boolean;
  outcome: Record<string, unknown> | null;
  sharedToPool: boolean;
  createdAt: string;
}

interface DemoSessionState {
  id: string;
  orgId: string;
  secretDigest: string;
  createdAtMs: number;
  expiresAtMs: number;
  opsUsed: number;
  spentMicros: bigint;
  budgetCapMicros: bigint;
  offers: SupplierOffer[];
  sharedPool: SharedObservationInput[];
  requisitions: Map<string, { req: PurchaseRequisition; decision: ProcurementDecision | null; useShared: boolean }>;
  orders: Map<string, DemoOrder>;
}

const sessions = new Map<string, DemoSessionState>();

export function cleanupExpiredDemoSessions(nowMs = Date.now()): number {
  let removed = 0;
  for (const [id, s] of sessions.entries()) {
    if (s.expiresAtMs <= nowMs) {
      sessions.delete(id);
      removed++;
    }
  }
  return removed;
}

function defaultOffers(): SupplierOffer[] {
  return [
    {
      id: "offer-budget-cheap",
      supplierId: "budget-forecast",
      supplierName: "Budget Forecast (controlled testnet MPP)",
      origin: "https://budget-forecast.testnet.orbit.invalid",
      capabilityId: "weather.current",
      acceptanceValidatorId: "weather-json-v1",
      method: "GET",
      route: "/mpp/invalid",
      priceMicros: usdToMicros("0.002"),
      feesMicros: "0",
      network: "stellar:testnet",
      protocol: "mpp",
      asset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
      recipient: "GCGPIMO3M4CJVZN3PYRGVD5B7ESIJXYPKGW674ZA6M4QLZEXJYFVQLZJ",
      source: "controlled-testnet",
    },
    {
      id: "offer-northstar-reliable",
      supplierId: "northstar-forecast",
      supplierName: "Northstar Forecast (controlled testnet x402)",
      origin: "https://northstar-forecast.testnet.orbit.invalid",
      capabilityId: "weather.current",
      acceptanceValidatorId: "weather-json-v1",
      method: "GET",
      route: "/x402/forecast",
      priceMicros: usdToMicros("0.003"),
      feesMicros: "0",
      network: "stellar:testnet",
      protocol: "x402",
      asset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
      recipient: "GCGPIMO3M4CJVZN3PYRGVD5B7ESIJXYPKGW674ZA6M4QLZEXJYFVQLZJ",
      source: "controlled-testnet",
    },
  ];
}

export function createDemoWorkspaceSession(nowMs = Date.now()) {
  cleanupExpiredDemoSessions(nowMs);
  if (sessions.size >= DEMO_MAX_SESSIONS) {
    // Evict oldest session to stay strictly bounded.
    const oldest = [...sessions.values()].sort((a, b) => a.createdAtMs - b.createdAtMs)[0];
    if (oldest) sessions.delete(oldest.id);
  }

  const id = `demo_${randomUUID()}`;
  const secret = randomBytes(24).toString("base64url");
  const orgId = `demo-org-${id.slice(5, 13)}`;
  const recorded = loadRecordedTestnetCases();
  const baseCriteria = normalizeCriteria({
    validatorId: "weather-json-v1",
    criteriaVersion: 1,
    http: { statuses: [200], contentTypes: ["application/json"] },
    json: {
      requiredFields: ["temperature", "unit"],
      fieldTypes: { temperature: "number", unit: "string" },
      numericRanges: { temperature: { min: -100, max: 150 } },
    },
    assertions: [{ path: "unit", op: "in", value: ["C", "F"] }],
    latency: { maxMs: 20000 },
  });
  const criteriaHash = sha256(stableStringify(baseCriteria));

  // Pre-seed session's isolated shared pool from genuine recorded controlled testnet cases
  const sharedPool: SharedObservationInput[] = recorded.slice(0, 4).map((c, idx) => ({
    id: `recorded-obs-${idx + 1}`,
    contributorPseudonym: "anon_org_alpha_testnet",
    payerAddress: c.payer ?? null,
    supplierId: c.supplierId,
    supplierRecipient: "GCGPIMO3M4CJVZN3PYRGVD5B7ESIJXYPKGW674ZA6M4QLZEXJYFVQLZJ",
    capabilityId: "weather.current",
    validatorId: "weather-json-v1",
    criteriaHash,
    settlementTxHash: c.settlementTxHash,
    evidenceDigest: c.evidenceDigest,
    acceptance: c.acceptance,
    observedAt: new Date(nowMs - 120_000).toISOString(),
    evidenceClass: "MERCHANT_SIGNED",
    authoritative: true,
    simulated: false,
  }));

  const state: DemoSessionState = {
    id,
    orgId,
    secretDigest: sha256(secret),
    createdAtMs: nowMs,
    expiresAtMs: nowMs + DEMO_SESSION_TTL_MS,
    opsUsed: 0,
    spentMicros: 0n,
    budgetCapMicros: BigInt(usdToMicros("0.05")),
    offers: defaultOffers(),
    sharedPool,
    requisitions: new Map(),
    orders: new Map(),
  };
  sessions.set(id, state);

  return {
    sessionId: id,
    sessionSecret: secret,
    orgId,
    expiresAt: new Date(state.expiresAtMs).toISOString(),
    mode: "ISOLATED_PUBLIC_DEMO_SESSION",
    guardrails: {
      ttlMinutes: 15,
      maxOperations: DEMO_MAX_OPS_PER_SESSION,
      budgetCapUsd: "$0.05 (synthetic sandbox cap; $0 real spend)",
      allowedNetwork: "stellar:testnet",
      arbitrarySupplierUrlsAllowed: false,
      mainnetAllowed: false,
      adminAccessAllowed: false,
      contaminatesAuthoritativeDb: false,
    },
    offers: state.offers,
    recordedSharedObservations: sharedPool.length,
    sorobanContractId: DEMO_CONTRACT_ID,
  };
}

function getAuthorizedSession(sessionId: string, sessionSecret: string, nowMs = Date.now()): DemoSessionState {
  cleanupExpiredDemoSessions(nowMs);
  const s = sessions.get(sessionId);
  if (!s) throw Object.assign(new Error("Demonstration session not found or expired"), { status: 404 });
  if (!sessionSecret || sha256(sessionSecret) !== s.secretDigest) {
    throw Object.assign(new Error("Invalid demonstration session credential"), { status: 403 });
  }
  if (s.opsUsed >= DEMO_MAX_OPS_PER_SESSION) {
    throw Object.assign(new Error("Demonstration session operation limit reached; start a fresh session"), { status: 429 });
  }
  s.opsUsed++;
  return s;
}

export function demoCreateRequisition(params: {
  sessionId: string;
  sessionSecret: string;
  taskText?: string;
  budgetUsd?: string;
  approvalThresholdUsd?: string;
  allowExploration?: boolean;
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const budgetMicros = usdToMicros(params.budgetUsd ?? "0.01");
  if (BigInt(budgetMicros) <= 0n || BigInt(budgetMicros) > BigInt(usdToMicros("0.05"))) {
    throw Object.assign(new Error("Demo requisition budget must be between $0.0001 and $0.05"), { status: 400 });
  }
  const approvalThresholdMicros = usdToMicros(params.approvalThresholdUsd ?? "0.001");
  const criteria = normalizeCriteria({
    validatorId: "weather-json-v1",
    criteriaVersion: 1,
    http: { statuses: [200], contentTypes: ["application/json"] },
    json: {
      requiredFields: ["temperature", "unit"],
      fieldTypes: { temperature: "number", unit: "string" },
      numericRanges: { temperature: { min: -100, max: 150 } },
    },
    assertions: [{ path: "unit", op: "in", value: ["C", "F"] }],
    latency: { maxMs: 20000 },
  });
  const policy: ProcurementPolicy = {
    minEvidence: 2,
    allowedNetworks: ["stellar:testnet"],
    allowedProtocols: ["x402", "mpp"],
    approvalThresholdMicros,
    maxAttempts: 2,
    allowExploration: params.allowExploration === true,
    explorationCapMicros: params.allowExploration === true ? usdToMicros("0.005") : "0",
    dailyBudgetMicros: s.budgetCapMicros.toString(),
  };
  const req: PurchaseRequisition = {
    id: randomUUID(),
    orgId: s.orgId,
    createdBy: "demo-requester",
    capabilityId: "weather.current",
    taskSpec: { text: String(params.taskText ?? "Get current weather conditions for Austin, Texas").slice(0, 200) },
    acceptanceCriteria: criteria,
    budgetMicros,
    maxAttempts: 2,
    policy,
  };
  s.requisitions.set(req.id, { req, decision: null, useShared: true });
  return { requisition: req, frozenCriteriaDigest: sha256(stableStringify(criteria)) };
}

export function demoDecideRequisition(params: {
  sessionId: string;
  sessionSecret: string;
  requisitionId: string;
  useSharedEvidence: boolean;
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const entry = s.requisitions.get(params.requisitionId);
  if (!entry) throw Object.assign(new Error("Requisition not found in this demonstration session"), { status: 404 });

  const perfList: SupplierPerformance[] = [];
  const reputationBySupplier: Record<string, ReturnType<typeof evaluateSupplierReputation>> = {};

  if (params.useSharedEvidence) {
    const bySup = new Map<string, SharedObservationInput[]>();
    for (const obs of s.sharedPool) {
      const list = bySup.get(obs.supplierId) ?? [];
      list.push(obs);
      bySup.set(obs.supplierId, list);
    }
    for (const [sid, list] of bySup.entries()) {
      const rep = evaluateSupplierReputation({
        supplierId: sid,
        observations: list,
        policy: { minEvidence: entry.req.policy.minEvidence, minDistinctContributors: 1 },
      });
      reputationBySupplier[sid] = rep;
      perfList.push({
        supplierId: sid,
        capabilityId: "weather.current",
        nAcceptable: rep.nAcceptableRaw,
        nInvalid: rep.nInvalidRaw,
        nUnknown: rep.nUnknownRaw,
        nSettlementFailed: 0,
        confirmedRefundMicros: "0",
      });
    }
  }

  const decision = evaluateOffers({
    requisition: entry.req,
    offers: s.offers,
    performance: perfList,
  });
  entry.decision = decision;
  entry.useShared = params.useSharedEvidence;
  return {
    decision,
    useSharedEvidence: params.useSharedEvidence,
    sharedObservationsMatched: params.useSharedEvidence ? s.sharedPool.length : 0,
    reputationBySupplier,
  };
}

export function demoCreateOrder(params: {
  sessionId: string;
  sessionSecret: string;
  requisitionId: string;
  offerId: string;
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const entry = s.requisitions.get(params.requisitionId);
  if (!entry || !entry.decision) {
    throw Object.assign(new Error("Requisition must be decided before creating an order"), { status: 409 });
  }
  const cand = entry.decision.candidates.find((c) => c.offerId === params.offerId);
  if (!cand || !cand.eligible) {
    throw Object.assign(new Error("Offer not eligible in requisition decision"), { status: 409 });
  }
  const attemptCost = BigInt(cand.attemptCostMicros);
  if (s.spentMicros + attemptCost > s.budgetCapMicros) {
    throw Object.assign(new Error("Demonstration session budget ceiling exceeded"), { status: 409 });
  }
  const approvalRequired =
    attemptCost > BigInt(entry.req.policy.approvalThresholdMicros) ||
    cand.offerId !== entry.decision.recommendedOfferId ||
    entry.decision.status !== "RECOMMENDED";

  const order: DemoOrder = {
    id: randomUUID(),
    requisitionId: entry.req.id,
    offerId: cand.offerId,
    supplierId: cand.supplierId,
    supplierName: cand.supplierName,
    protocol: cand.protocol,
    network: cand.network,
    attemptCostMicros: cand.attemptCostMicros,
    authorizedCapMicros: entry.req.budgetMicros,
    status: approvalRequired ? "pending_approval" : "authorized",
    approvalRequired,
    createdByRole: "requester",
    approvedByRole: null,
    approvalTokenDigest: null,
    approvalUsed: false,
    outcome: null,
    sharedToPool: false,
    createdAt: new Date().toISOString(),
  };
  s.orders.set(order.id, order);
  return { order };
}

export function demoApproveOrder(params: {
  sessionId: string;
  sessionSecret: string;
  orderId: string;
  actorRole: "requester" | "approver";
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const order = s.orders.get(params.orderId);
  if (!order) throw Object.assign(new Error("Order not found in this demonstration session"), { status: 404 });
  if (params.actorRole !== "approver") {
    throw Object.assign(new Error("Separation of duties enforced: requester cannot approve own order"), { status: 403 });
  }
  if (order.status !== "pending_approval") {
    throw Object.assign(new Error(`Order is not pending approval (status: ${order.status})`), { status: 409 });
  }
  const approvalToken = randomBytes(24).toString("base64url");
  order.status = "authorized";
  order.approvedByRole = "approver";
  order.approvalTokenDigest = sha256(approvalToken);
  return { order, approvalToken };
}

export function demoExecuteOrder(params: {
  sessionId: string;
  sessionSecret: string;
  orderId: string;
  approvalToken?: string;
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const order = s.orders.get(params.orderId);
  if (!order) throw Object.assign(new Error("Order not found in this demonstration session"), { status: 404 });
  if (order.status !== "authorized") {
    throw Object.assign(new Error(`Order must be authorized before execution (status: ${order.status})`), { status: 409 });
  }
  if (order.approvalRequired) {
    if (order.approvalUsed) throw Object.assign(new Error("Approval token already used"), { status: 409 });
    if (!params.approvalToken || sha256(params.approvalToken) !== order.approvalTokenDigest) {
      throw Object.assign(new Error("Valid single-use approval token required"), { status: 403 });
    }
    order.approvalUsed = true;
  }
  const entry = s.requisitions.get(order.requisitionId);
  if (!entry) throw Object.assign(new Error("Parent requisition missing"), { status: 404 });

  // Match against genuine recorded controlled testnet case for this supplier
  const recorded = loadRecordedTestnetCases();
  const matchedCase =
    recorded.find((c) => c.supplierId === order.supplierId && c.acceptance === (order.supplierId === "northstar-forecast" ? "acceptable" : "invalid")) ??
    recorded[0];

  const isNorthstar = order.supplierId === "northstar-forecast";
  const bodyText = isNorthstar ? JSON.stringify({ temperature: 19, unit: "C" }) : JSON.stringify({});
  const reqDigest = requestBindingDigest({
    orderId: order.id,
    orgId: s.orgId,
    supplierId: order.supplierId,
    offerId: order.offerId,
    protocol: order.protocol,
  });

  // Execute the REAL Orbit deterministic server-side validator
  const validation = validateResponse(
    entry.req.acceptanceCriteria,
    {
      status: 200,
      contentType: "application/json",
      bodyText,
      latencyMs: 142,
      requestDigest: reqDigest,
    },
    reqDigest,
  );

  const acceptance: "acceptable" | "invalid" = validation.passed ? "acceptable" : "invalid";
  order.status = acceptance === "acceptable" ? "accepted" : "rejected";
  s.spentMicros += BigInt(order.attemptCostMicros);

  const outcome = {
    executionMode: "RECORDED_TESTNET_EVIDENCE_REPLAY",
    disclosure:
      "Delivery validation ran live through Orbit's real server-side validator against the controlled supplier payload; settlement & Soroban anchor reference genuine recorded Stellar Testnet evidence (no new live testnet funds spent in public demo).",
    acceptance,
    validation,
    recordedSettlement: matchedCase
      ? {
          txHash: matchedCase.settlementTxHash,
          ledger: matchedCase.settlementLedger,
          protocol: matchedCase.protocol,
          nativeAmount: matchedCase.protocol === "mpp" ? "20,000 stroops (0.002 native XLM)" : "30,000 stroops (0.003 native XLM)",
          evidenceClass: matchedCase.evidenceClass,
          evidenceDigest: matchedCase.evidenceDigest,
          sorobanContractId: DEMO_CONTRACT_ID,
          sorobanTxHash: matchedCase.sorobanTxHash,
          sorobanLedger: matchedCase.sorobanLedger,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${matchedCase.settlementTxHash}`,
        }
      : null,
  };
  order.outcome = outcome;

  return { order, outcome };
}

export async function demoVerifyCommitmentLive(params: {
  sessionId: string;
  sessionSecret: string;
  commitmentHex: string;
}) {
  getAuthorizedSession(params.sessionId, params.sessionSecret);
  const status = await verifyEvidenceCommitment({
    contractId: DEMO_CONTRACT_ID,
    commitmentHex: params.commitmentHex,
  });
  return { verified: status.exists && status.active, status };
}

export function demoTestAgentBReuse(params: {
  sessionId: string;
  sessionSecret: string;
}) {
  const s = getAuthorizedSession(params.sessionId, params.sessionSecret);
  const criteria = normalizeCriteria({
    validatorId: "weather-json-v1",
    criteriaVersion: 1,
    http: { statuses: [200], contentTypes: ["application/json"] },
    json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" } },
  });
  const reqB: PurchaseRequisition = {
    id: `agent-b-${randomUUID().slice(0, 8)}`,
    orgId: `${s.orgId}-peer-b`,
    createdBy: "agent-b",
    capabilityId: "weather.current",
    taskSpec: { text: "Agent B weather requisition (cross-org peer)" },
    acceptanceCriteria: criteria,
    budgetMicros: usdToMicros("0.01"),
    maxAttempts: 2,
    policy: {
      minEvidence: 2,
      allowedNetworks: ["stellar:testnet"],
      allowedProtocols: ["x402", "mpp"],
      approvalThresholdMicros: usdToMicros("0.01"),
      maxAttempts: 2,
      allowExploration: false,
      explorationCapMicros: "0",
      dailyBudgetMicros: usdToMicros("0.05"),
    },
  };

  const withoutShared = evaluateOffers({ requisition: reqB, offers: s.offers, performance: [] });

  const bySup = new Map<string, { acc: number; inv: number }>();
  for (const obs of s.sharedPool) {
    const c = bySup.get(obs.supplierId) ?? { acc: 0, inv: 0 };
    if (obs.acceptance === "acceptable") c.acc++;
    else if (obs.acceptance === "invalid") c.inv++;
    bySup.set(obs.supplierId, c);
  }
  const perf: SupplierPerformance[] = [...bySup.entries()].map(([sid, c]) => ({
    supplierId: sid,
    capabilityId: "weather.current",
    nAcceptable: c.acc,
    nInvalid: c.inv,
    nUnknown: 0,
    nSettlementFailed: 0,
    confirmedRefundMicros: "0",
  }));
  const withShared = evaluateOffers({ requisition: reqB, offers: s.offers, performance: perf });

  return {
    agentBWithoutShared: { status: withoutShared.status, recommendedOfferId: withoutShared.recommendedOfferId, summary: withoutShared.summary },
    agentBWithShared: { status: withShared.status, recommendedOfferId: withShared.recommendedOfferId, summary: withShared.summary },
    sharedObservationsCount: s.sharedPool.length,
  };
}
