import pg from "pg";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Challenge, Receipt } from "mppx";
import * as x402Wire from "@x402/core/http";
import { retrieve } from "../../../../verify.ts";
import {
  evaluateOffers,
  assertTransition,
  usdToMicros,
  assertMicros,
  computeRealizedSavings,
  projectedSavingsVsBaseline,
  stableStringify,
  ALGORITHM_VERSION,
  type PurchaseRequisition,
  type SupplierOffer,
  type SupplierPerformance,
  type ProcurementDecision,
  type ProcurementPolicy,
} from "../../../orbit-lib/engine.ts";
import {
  normalizeCriteria,
  validateResponse,
  requestBindingDigest,
  VALIDATOR_REGISTRY,
  CRITERIA_VERSION,
  type CanonicalAcceptanceCriteria,
} from "../../../orbit-lib/validator.ts";
import { discoverAgent402 } from "../../../orbit-lib/agent402.ts";
import { procurementLimiter, rateLimitRulesFor } from "../../../orbit-lib/rate-limit.ts";
import {
  buildSignedEvidenceEnvelope,
  safeFetchSupplier,
  verifyMerchantAttestation,
  type EvidenceClass,
  type SignedEvidenceEnvelope,
} from "../../../orbit-lib/observer.ts";
import { evaluateSupplierReputation, type SharedObservationInput } from "../../../orbit-lib/reputation.ts";
import {
  computeScopeCommitment,
  computeSettlementRef,
  registerEvidenceCommitment,
  verifyEvidenceCommitment,
} from "../../../orbit-lib/soroban-registry.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ssl = process.env.ORBIT_CA_BASE64
  ? { ca: Buffer.from(process.env.ORBIT_CA_BASE64, "base64").toString(), rejectUnauthorized: true }
  : undefined;
const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 4, connectionTimeoutMillis: 5000 })
  : null;
const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  Pragma: "no-cache",
};
type Json = Record<string, unknown>;
type Actor = { id: string; org_id: string; actor: string; role: string };
type Provenance = "SERVER_VALIDATED" | "CALLER_ASSERTED" | "MERCHANT_ATTESTED" | "UNVERIFIED";

function send(value: unknown, status = 200) {
  return Response.json(value as never, { status, headers: NO_STORE });
}
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sigRe = /^[0-9a-f]{64}$/i;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const minBig = (...v: bigint[]) => v.reduce((a, b) => (b < a ? b : a));
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

async function auth(req: Request): Promise<{ actor: Actor } | { error: Response }> {
  if (!pool) return { error: send({ error: "procurement database unavailable" }, 503) };
  const h = req.headers.get("authorization") ?? "";
  if (!h.startsWith("Bearer ")) return { error: send({ error: "authentication required" }, 401) };
  const res = await pool.query(
    "SELECT id, org_id, actor, role FROM orbit.procurement_actors WHERE digest=$1 AND active=true",
    [digest(h.slice(7))],
  );
  if (!res.rows.length) return { error: send({ error: "invalid credential" }, 401) };
  return { actor: res.rows[0] as Actor };
}

async function audit(client: pg.PoolClient | pg.Pool, orgId: string, entityType: string, entityId: string, eventType: string, actorId: string | null, payload: unknown) {
  await client.query(
    "INSERT INTO orbit.procurement_audit(org_id,entity_type,entity_id,event_type,actor_id,payload) VALUES($1,$2,$3,$4,$5,$6)",
    [orgId, entityType, entityId, eventType, actorId, JSON.stringify(payload ?? {})],
  );
}

const criteriaDigest = (criteria: unknown) => digest(stableStringify(criteria));
const contributorPseudonym = (orgId: string, actorName: string) => `anon_${digest(`${orgId}|${actorName}`).slice(0, 16)}`;
const observedIso = (value: unknown): string => {
  const t = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString();
};

async function insertSharedObservation(db: pg.Pool | pg.PoolClient, p: {
  contributorOrg: string; contributorPseudonym: string; sourceOrderId: string; sourceAttemptId: string;
  supplierId: string; capabilityId: string; validatorId: string; validatorVersion: string | null;
  criteriaHash: string; network: string; protocol: string; priceMicros: string; settlementTxHash: string;
  acceptance: "acceptable" | "invalid" | "unknown"; observedAt: string; requestDigest: string | null; responseDigest: string | null;
  evidenceClass?: EvidenceClass; serverObserved?: boolean; merchantSigned?: boolean;
  canonicalEvidence?: SignedEvidenceEnvelope | null; payerAddress?: string | null;
  sorobanContractId?: string | null; sorobanTxHash?: string | null; sorobanLedger?: number | null;
}): Promise<{ shared: boolean; id?: string; evidenceDigest: string; duplicate?: boolean; reason?: string }> {
  const evidenceDigest = p.canonicalEvidence?.evidenceDigest ?? digest(stableStringify({
    settlementTxHash: p.settlementTxHash, supplierId: p.supplierId, capabilityId: p.capabilityId,
    validatorId: p.validatorId, validatorVersion: p.validatorVersion, criteriaHash: p.criteriaHash,
    network: p.network, protocol: p.protocol, priceMicros: p.priceMicros, acceptance: p.acceptance,
    contributorPseudonym: p.contributorPseudonym, observedAt: p.observedAt,
  }));
  const id = randomUUID();
  const res = await db.query(
    `INSERT INTO orbit.procurement_shared_observations
      (id,contributor_org,contributor_pseudonym,source_order_id,source_attempt_id,supplier_id,capability_id,validator_id,validator_version,criteria_hash,network,protocol,price_micro,settlement_tx_hash,acceptance,provenance,authoritative,simulated,observed_at,request_digest,response_digest,evidence_digest,evidence_class,server_observed,merchant_signed,canonical_evidence,observer_signature,observer_public_key,payer_address,soroban_contract_id,soroban_tx_hash,soroban_ledger)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'SERVER_VALIDATED',true,false,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
     ON CONFLICT DO NOTHING RETURNING id`,
    [id, p.contributorOrg, p.contributorPseudonym, p.sourceOrderId, p.sourceAttemptId, p.supplierId, p.capabilityId,
     p.validatorId, p.validatorVersion, p.criteriaHash, p.network, p.protocol, p.priceMicros, p.settlementTxHash,
     p.acceptance, p.observedAt, p.requestDigest, p.responseDigest, evidenceDigest,
     p.evidenceClass ?? "CLIENT_SUBMITTED", p.serverObserved === true, p.merchantSigned === true,
     p.canonicalEvidence ? JSON.stringify(p.canonicalEvidence) : null,
     p.canonicalEvidence?.observerSignatureBase64 ?? null, p.canonicalEvidence?.observerPublicKeyHex ?? null,
     p.payerAddress ?? null, p.sorobanContractId ?? null, p.sorobanTxHash ?? null, p.sorobanLedger ?? null],
  );
  if (res.rows.length) return { shared: true, id, evidenceDigest };
  const existing = await db.query(
    "SELECT id FROM orbit.procurement_shared_observations WHERE settlement_tx_hash=$1 OR evidence_digest=$2 LIMIT 1",
    [p.settlementTxHash, evidenceDigest],
  );
  return { shared: false, duplicate: true, reason: "DUPLICATE_EVIDENCE", evidenceDigest, id: existing.rows[0]?.id };
}

function dbOffer(row: Json): SupplierOffer {
  const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Json;
  return {
    id: String(row.id),
    supplierId: String(row.supplier_id),
    supplierName: String(row.supplier_name),
    origin: String(row.origin),
    capabilityId: String(row.capability_id),
    acceptanceValidatorId: String(row.acceptance_validator_id),
    method: String(row.method),
    route: String(row.route),
    description: row.description == null ? undefined : String(row.description),
    priceMicros: String(row.price_micro),
    feesMicros: String(row.fees_micro ?? "0"),
    refundTerms: row.refund_terms == null ? undefined : String(row.refund_terms),
    network: String(row.network),
    protocol: String(row.protocol),
    asset: row.asset == null ? undefined : String(row.asset),
    recipient: row.recipient == null ? undefined : String(row.recipient),
    source: String(row.source),
    active: row.active !== false,
    expiresAt: row.expires_at ? new Date(String(row.expires_at)).toISOString() : undefined,
    metadata: meta,
  };
}

function microsFrom(rawMicros: unknown, usd: unknown, label: string): string | undefined {
  if (rawMicros != null) return assertMicros(String(rawMicros), label);
  if (usd != null) return usdToMicros(String(usd));
  return undefined;
}

function parsePolicy(raw: unknown): ProcurementPolicy {
  if (!isObj(raw)) throw Error("policy must be an object");
  const minEvidence = Number(raw.minEvidence ?? 5);
  if (!Number.isInteger(minEvidence) || minEvidence < 1) throw Error("policy.minEvidence must be integer >= 1");
  const allowedNetworks = Array.isArray(raw.allowedNetworks) ? raw.allowedNetworks.map(String) : [];
  if (!allowedNetworks.length) throw Error("policy.allowedNetworks required");
  const allowedProtocols = Array.isArray(raw.allowedProtocols) ? raw.allowedProtocols.map(String) : [];
  if (!allowedProtocols.length) throw Error("policy.allowedProtocols required");
  const approvalThresholdMicros = assertMicros(usdToMicros(String(raw.approvalThresholdUsd ?? "0.01")));
  const maxAttempts = Number(raw.maxAttempts ?? 2);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw Error("policy.maxAttempts must be 1..10");
  const policy: ProcurementPolicy = {
    minEvidence,
    allowedNetworks,
    allowedProtocols,
    approvalThresholdMicros,
    maxAttempts,
    allowExploration: raw.allowExploration === true,
    allowedSupplierIds: Array.isArray(raw.allowedSupplierIds) ? raw.allowedSupplierIds.map(String) : undefined,
    explorationCapMicros: microsFrom(raw.explorationCapMicros, raw.explorationCapUsd, "explorationCapMicros"),
    dailyBudgetMicros: microsFrom(raw.dailyBudgetMicros, raw.dailyBudgetUsd, "dailyBudgetMicros"),
    maxPerPurchaseMicros: microsFrom(raw.maxPerPurchaseMicros, raw.maxPerPurchaseUsd, "maxPerPurchaseMicros"),
    dailySupplierBudgetMicros: microsFrom(raw.dailySupplierBudgetMicros, raw.dailySupplierBudgetUsd, "dailySupplierBudgetMicros"),
  };
  for (const [k, v] of Object.entries({ explorationCapMicros: policy.explorationCapMicros, dailyBudgetMicros: policy.dailyBudgetMicros, maxPerPurchaseMicros: policy.maxPerPurchaseMicros, dailySupplierBudgetMicros: policy.dailySupplierBudgetMicros })) {
    if (v !== undefined && BigInt(v) <= 0n) throw Error(`policy.${k} must be positive`);
  }
  return policy;
}

function parseRequisition(body: Json, actor: Actor): PurchaseRequisition {
  if (typeof body.capabilityId !== "string" || !body.capabilityId.trim()) throw Error("capabilityId required");
  if (!isObj(body.taskSpec)) throw Error("taskSpec object required");
  if (JSON.stringify(body.taskSpec).length > 20_000) throw Error("taskSpec too large");
  let criteria: CanonicalAcceptanceCriteria;
  try { criteria = normalizeCriteria(body.acceptanceCriteria); } catch (e) { throw Error(`acceptanceCriteria: ${String((e as Error).message)}`); }
  const budgetMicros = microsFrom(body.budgetMicros, body.budgetUsd ?? "", "budgetMicros");
  if (!budgetMicros || BigInt(budgetMicros) <= 0n) throw Error("budget must be positive");
  const maxAttempts = Number(body.maxAttempts ?? 2);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw Error("maxAttempts must be 1..10");
  const policy = parsePolicy(body.policy);
  return {
    id: typeof body.id === "string" && uuidRe.test(body.id) ? body.id : randomUUID(),
    orgId: actor.org_id,
    createdBy: actor.id,
    capabilityId: String(body.capabilityId).trim().slice(0, 120),
    taskSpec: body.taskSpec as Json,
    acceptanceCriteria: criteria,
    budgetMicros,
    maxAttempts,
    policy,
  };
}

async function merchantAttestationFor(
  db: pg.Pool | pg.PoolClient,
  traceId: string | null,
  offer: Json,
  txHash: string,
  responseDigest: string | null,
  responseSize: number | null,
): Promise<Json> {
  if (!traceId || !uuidRe.test(traceId)) return { checked: false, attested: false, reason: "no valid trace id supplied" };
  const meta = isObj(offer.metadata) ? offer.metadata : {};
  const merchantSource = typeof meta.merchantSource === "string" ? meta.merchantSource : null;
  const buyerSource = typeof meta.buyerSource === "string" ? meta.buyerSource : null;
  let rows: Json[];
  if (merchantSource && buyerSource) {
    rows = (await db.query("SELECT merchant, body FROM orbit.responses WHERE trace=$1 AND merchant=$2 AND buyer=$3", [traceId, merchantSource, buyerSource])).rows;
  } else {
    return { checked: false, attested: false, reason: "offer does not declare merchantSource/buyerSource for scoped corroboration" };
  }
  if (!rows.length) return { checked: true, attested: false, found: false, reason: "no merchant response record for trace" };
  const results: Json[] = [];
  let attested = false;
  for (const r of rows) {
    const body = r.body as Json;
    const obs = isObj(body?.observation) ? (body.observation as Json) : {};
    const proof = isObj(obs.proof) ? (obs.proof as Json) : {};
    const digestMatch = responseDigest != null && String(proof.sha256 ?? "") === responseDigest;
    const bytesMatch = responseSize != null && Number(proof.bytes) === responseSize;
    const transactionMatch = String(obs.transaction ?? "").toLowerCase() === txHash.toLowerCase();
    const resource = String(obs.resource ?? "");
    const route = String(offer.route ?? "");
    const resourceMatch = resource === route || resource.startsWith(route + "?");
    const protocolMatch = body?.protocol === offer.protocol;
    const ok = digestMatch && bytesMatch && transactionMatch && resourceMatch && protocolMatch;
    if (ok) attested = true;
    results.push({ merchantSource: r.merchant, digestMatch, bytesMatch, transactionMatch, resourceMatch, protocolMatch, matched: ok });
  }
  return { checked: true, attested, found: true, matches: results };
}

async function releaseReservations(db: pg.PoolClient, orgId: string, supplierId: string, day: string, amount: bigint, supplierReserved: boolean) {
  await db.query("UPDATE orbit.procurement_budgets SET reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE org_id=$1 AND day=$2", [orgId, day, amount.toString()]);
  if (supplierReserved) {
    await db.query("UPDATE orbit.procurement_supplier_budgets SET reserved_micro=GREATEST(0,reserved_micro-$4), updated_at=now() WHERE org_id=$1 AND supplier_id=$2 AND day=$3", [orgId, supplierId, day, amount.toString()]);
  }
}
async function convertReservationToSpend(db: pg.PoolClient, orgId: string, supplierId: string, day: string, amount: bigint, supplierReserved: boolean) {
  await db.query("UPDATE orbit.procurement_budgets SET reserved_micro=GREATEST(0,reserved_micro-$3), spent_micro=spent_micro+$3, updated_at=now() WHERE org_id=$1 AND day=$2", [orgId, day, amount.toString()]);
  if (supplierReserved) {
    await db.query("UPDATE orbit.procurement_supplier_budgets SET reserved_micro=GREATEST(0,reserved_micro-$4), spent_micro=spent_micro+$4, updated_at=now() WHERE org_id=$1 AND supplier_id=$2 AND day=$3", [orgId, supplierId, day, amount.toString()]);
  }
}

async function handle(req: Request) {
  const url = new URL(req.url);
  const parts = url.pathname.split("/").slice(3).filter(Boolean);
  const [resource, id, action] = parts;
  const authz = await auth(req);
  if ("error" in authz) return authz.error;
  const actor = authz.actor;
  // Bounded process-local rate limiting (defence-in-depth; see rate-limit.ts).
  const rl = procurementLimiter.check(rateLimitRulesFor(actor, req.method, resource, action));
  if (!rl.allowed) {
    return Response.json({ error: "rate limit exceeded", retryAfterSeconds: rl.retryAfterSeconds }, {
      status: 429,
      headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSeconds ?? 1) },
    });
  }
  try {
    if (resource === "whoami" && req.method === "GET") return send({ actor: { id: actor.id, orgId: actor.org_id, actor: actor.actor, role: actor.role } });
    if (resource === "validators" && !id && req.method === "GET") {
      return send({ criteriaVersion: CRITERIA_VERSION, validators: Object.entries(VALIDATOR_REGISTRY).map(([id, v]) => ({ validatorId: id, ...v })) });
    }

    // ---------------- requisitions ----------------
    if (resource === "requisitions" && !id) {
      if (req.method === "GET") {
        const rows = await pool!.query("SELECT * FROM orbit.procurement_requisitions WHERE org_id=$1 ORDER BY created_at DESC LIMIT 100", [actor.org_id]);
        return send({ requisitions: rows.rows });
      }
      if (req.method === "POST") {
        let body: unknown;
        try { body = await req.json(); } catch { return send({ error: "invalid JSON" }, 400); }
        if (!isObj(body)) return send({ error: "body must be object" }, 400);
        let r: PurchaseRequisition;
        try { r = parseRequisition(body, actor); } catch (e) { return send({ error: String((e as Error).message) }, 400); }
        const db = await pool!.connect();
        try {
          await db.query("BEGIN");
          await db.query(
            "INSERT INTO orbit.procurement_requisitions(id,org_id,created_by,capability_id,task_spec,acceptance_criteria,budget_micro,max_attempts,policy,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft')",
            [r.id, r.orgId, r.createdBy, r.capabilityId, JSON.stringify(r.taskSpec), JSON.stringify(r.acceptanceCriteria), r.budgetMicros, r.maxAttempts ?? r.policy.maxAttempts, JSON.stringify(r.policy)],
          );
          await audit(db, r.orgId, "requisition", r.id, "requisition_created", actor.id, { capabilityId: r.capabilityId, budgetMicros: r.budgetMicros, criteriaValidatorId: r.acceptanceCriteria.validatorId, criteriaVersion: r.acceptanceCriteria.criteriaVersion });
          await db.query("COMMIT");
        } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
        return send({ requisition: r }, 201);
      }
      return send({ error: "method not allowed" }, 405);
    }

    if (resource === "requisitions" && id && !action && req.method === "GET") {
      if (!uuidRe.test(id)) return send({ error: "invalid requisition id" }, 400);
      const res = await pool!.query("SELECT * FROM orbit.procurement_requisitions WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!res.rows.length) return send({ error: "requisition not found" }, 404);
      return send({ requisition: res.rows[0] });
    }

    if (resource === "requisitions" && id && action === "decide" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid requisition id" }, 400);
      let body: Json = {};
      try { body = (await req.json()) as Json; } catch { if (!isObj(body)) body = {}; }
      const reqRes = await pool!.query("SELECT * FROM orbit.procurement_requisitions WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!reqRes.rows.length) return send({ error: "requisition not found" }, 404);
      const row = reqRes.rows[0];
      const status = String(row.status);
      if (!["draft", "decided", "deciding"].includes(status)) return send({ error: `cannot decide requisition in status ${status}` }, 409);
      if (status === "draft" || status === "decided") assertTransition("requisition", status, "deciding");
      const reqObj: PurchaseRequisition = {
        id: row.id, orgId: row.org_id, createdBy: row.created_by, capabilityId: row.capability_id,
        taskSpec: row.task_spec, acceptanceCriteria: row.acceptance_criteria, budgetMicros: String(row.budget_micro),
        maxAttempts: row.max_attempts, policy: row.policy,
      };
      const localOffersRes = await pool!.query("SELECT * FROM orbit.procurement_offers WHERE capability_id=$1 AND active=true ORDER BY id", [reqObj.capabilityId]);
      let offers: SupplierOffer[] = localOffersRes.rows.map(dbOffer);
      let discovery: Json | null = null;
      if (body.discoverAgent402 !== false) {
        const taskText = typeof reqObj.taskSpec.text === "string" ? reqObj.taskSpec.text : reqObj.capabilityId;
        const network = body.network === "stellar" || reqObj.policy.allowedNetworks.includes("stellar:pubnet") ? "stellar" : undefined;
        const d = await discoverAgent402({
          task: taskText, capabilityId: reqObj.capabilityId, acceptanceValidatorId: reqObj.acceptanceCriteria.validatorId,
          network, top: 10, baseUrl: process.env.AGENT402_BASE_URL || undefined,
        });
        offers = [...offers, ...d.offers];
        discovery = {
          routeStatus: d.provenance.routeStatus, findStatus: d.provenance.findStatus,
          retrievedAt: d.provenance.retrievedAt, cacheHit: d.provenance.cacheHit,
          staleFallback: d.provenance.staleFallback, warnings: d.provenance.warnings,
          offersFound: d.offers.length, findTools: d.findTools.length,
          rawRouteRows: d.provenance.rawRouteRows,
          note: "Agent402 discovery data may be cached or stale; see cacheHit/staleFallback/retrievedAt. Provider fields are external metadata.",
        };
      }
      const perfRes = await pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 AND capability_id=$2", [actor.org_id, reqObj.capabilityId]);
      // Only server-validated, authoritative outcomes feed outcome-adjusted ranking.
      const ownBySupplier = new Map<string, { nAcceptable: number; nInvalid: number; nUnknown: number; nSettlementFailed: number; refund: string; updatedAt?: string }>();
      for (const p of perfRes.rows) {
        ownBySupplier.set(String(p.supplier_id), {
          nAcceptable: Number(p.n_validated_acceptable ?? 0), nInvalid: Number(p.n_validated_invalid ?? 0),
          nUnknown: Number(p.n_validated_unknown ?? 0), nSettlementFailed: Number(p.n_validated_settlement_failed ?? 0),
          refund: String(p.confirmed_refund_micro ?? "0"), updatedAt: p.updated_at?.toISOString?.() ?? undefined,
        });
      }
      const useShared = body.useSharedEvidence !== false;
      const criteriaHash = criteriaDigest(reqObj.acceptanceCriteria);
      const maxAgeSeconds = Math.min(2_592_000, Math.max(60, Math.trunc(Number(body.sharedEvidenceMaxAgeSeconds ?? reqObj.policy.sharedEvidenceMaxAgeSeconds ?? 86_400))));
      const cutoffIso = new Date(Date.now() - maxAgeSeconds * 1000).toISOString();
      let sharedRows: Json[] = [];
      let staleExcluded = 0;
      if (useShared) {
        const sr = await pool!.query(
          "SELECT * FROM orbit.procurement_shared_observations WHERE contributor_org<>$1 AND capability_id=$2 AND validator_id=$3 AND criteria_hash=$4 AND observed_at >= $5 AND revoked_at IS NULL AND superseded_by IS NULL ORDER BY observed_at DESC LIMIT 1000",
          [actor.org_id, reqObj.capabilityId, reqObj.acceptanceCriteria.validatorId, criteriaHash, cutoffIso],
        );
        sharedRows = sr.rows.filter((r) => reqObj.policy.allowedNetworks.includes(String(r.network)) && reqObj.policy.allowedProtocols.includes(String(r.protocol)));
        const staleRes = await pool!.query(
          "SELECT COUNT(*)::int AS n FROM orbit.procurement_shared_observations WHERE contributor_org<>$1 AND capability_id=$2 AND validator_id=$3 AND criteria_hash=$4 AND observed_at < $5 AND revoked_at IS NULL AND superseded_by IS NULL",
          [actor.org_id, reqObj.capabilityId, reqObj.acceptanceCriteria.validatorId, criteriaHash, cutoffIso],
        );
        staleExcluded = Number(staleRes.rows[0]?.n ?? 0);
      }
      type SharedAgg = { nAcceptable: number; nInvalid: number; nUnknown: number; refs: string[]; contributors: Set<string>; newest: string; oldest: string; rows: Json[] };
      const sharedBySupplier = new Map<string, SharedAgg>();
      const offerRecipientBySupplier = new Map<string, string>();
      for (const o of offers) if (o.recipient) offerRecipientBySupplier.set(o.supplierId, o.recipient);
      const rawBySupplier = new Map<string, Json[]>();
      for (const r of sharedRows) {
        const sid = String(r.supplier_id);
        const list = rawBySupplier.get(sid) ?? [];
        list.push(r);
        rawBySupplier.set(sid, list);
      }
      const reputationBySupplier: Record<string, ReturnType<typeof evaluateSupplierReputation>> = {};
      for (const [sid, rows] of rawBySupplier.entries()) {
        const repInput: SharedObservationInput[] = rows.map((r) => ({
          id: String(r.id),
          contributorPseudonym: String(r.contributor_pseudonym),
          payerAddress: r.payer_address ? String(r.payer_address) : null,
          supplierId: sid,
          supplierRecipient: offerRecipientBySupplier.get(sid) ?? null,
          capabilityId: String(r.capability_id),
          validatorId: String(r.validator_id),
          criteriaHash: String(r.criteria_hash),
          settlementTxHash: String(r.settlement_tx_hash),
          evidenceDigest: String(r.evidence_digest),
          acceptance: String(r.acceptance) as "acceptable" | "invalid" | "unknown",
          observedAt: observedIso(r.observed_at),
          evidenceClass: (r.evidence_class ? String(r.evidence_class) : "CLIENT_SUBMITTED") as EvidenceClass,
          revokedAt: r.revoked_at ? String(r.revoked_at) : null,
          supersededBy: r.superseded_by ? String(r.superseded_by) : null,
          authoritative: r.authoritative !== false,
          simulated: r.simulated === true,
        }));
        const rep = evaluateSupplierReputation({
          supplierId: sid,
          observations: repInput,
          policy: {
            minEvidence: reqObj.policy.minEvidence,
            maxAgeSeconds,
            minDistinctContributors: Number(body.minDistinctContributors ?? 1),
          },
        });
        reputationBySupplier[sid] = rep;
        const rejectedIds = new Set(rep.rejections.map((x) => x.id));
        const keptRows = rows.filter((r) => !rejectedIds.has(String(r.id)));
        if (keptRows.length) {
          const agg: SharedAgg = { nAcceptable: 0, nInvalid: 0, nUnknown: 0, refs: [], contributors: new Set<string>(), newest: observedIso(keptRows[0].observed_at), oldest: observedIso(keptRows[0].observed_at), rows: [] };
          for (const r of keptRows) {
            if (r.acceptance === "acceptable") agg.nAcceptable++; else if (r.acceptance === "invalid") agg.nInvalid++; else agg.nUnknown++;
            agg.contributors.add(String(r.contributor_pseudonym));
            agg.refs.push(`shared:${String(r.id)}`);
            agg.rows.push(r);
            const obs = observedIso(r.observed_at);
            if (obs > agg.newest) agg.newest = obs;
            if (obs < agg.oldest) agg.oldest = obs;
          }
          sharedBySupplier.set(sid, agg);
        }
      }
      const supplierIds = new Set([...ownBySupplier.keys(), ...sharedBySupplier.keys()]);
      const performance: SupplierPerformance[] = [];
      for (const sid of supplierIds) {
        const own = ownBySupplier.get(sid);
        const sh = sharedBySupplier.get(sid);
        performance.push({
          supplierId: sid, capabilityId: reqObj.capabilityId,
          nAcceptable: (own?.nAcceptable ?? 0) + (sh?.nAcceptable ?? 0),
          nInvalid: (own?.nInvalid ?? 0) + (sh?.nInvalid ?? 0),
          nUnknown: (own?.nUnknown ?? 0) + (sh?.nUnknown ?? 0),
          nSettlementFailed: own?.nSettlementFailed ?? 0,
          confirmedRefundMicros: own?.refund ?? "0",
          evidenceRefs: sh ? sh.refs.slice(0, 50) : [],
          updatedAt: own?.updatedAt,
        });
      }
      const decision = evaluateOffers({ requisition: reqObj, offers, performance });
      const sharedObservations = [...sharedBySupplier.values()].flatMap((a) => a.rows.slice(0, 25).map((r) => ({
        id: r.id, supplierId: r.supplier_id, contributorPseudonym: r.contributor_pseudonym,
        acceptance: r.acceptance, observedAt: observedIso(r.observed_at), priceMicros: String(r.price_micro),
        network: r.network, protocol: r.protocol, validatorId: r.validator_id, validatorVersion: r.validator_version,
        criteriaHash: r.criteria_hash, settlementTxHash: r.settlement_tx_hash, evidenceDigest: r.evidence_digest,
        requestDigest: r.request_digest, responseDigest: r.response_digest,
        provenance: "SERVER_VALIDATED", authoritative: true, simulated: false,
        relevance: "same capability, validator, acceptance criteria hash, allowed network/protocol, within freshness window",
      })));
      const sharedIntelligence: Json = {
        enabled: useShared, maxAgeSeconds, criteriaHash, validatorId: reqObj.acceptanceCriteria.validatorId,
        observationsMatched: sharedRows.length, contributors: new Set(sharedRows.map((r) => String(r.contributor_pseudonym))).size,
        staleExcluded, countsBySupplier: Object.fromEntries([...sharedBySupplier.entries()].map(([sid, a]) => [sid, { acceptable: a.nAcceptable, invalid: a.nInvalid, unknown: a.nUnknown, observations: a.rows.length, contributors: a.contributors.size, newestObservedAt: a.newest, oldestObservedAt: a.oldest }])),
        observations: sharedObservations,
        reputationBySupplier,
        ownAuthoritativePerformance: Object.fromEntries([...ownBySupplier.entries()].map(([sid, o]) => [sid, { acceptable: o.nAcceptable, invalid: o.nInvalid, unknown: o.nUnknown, settlementFailed: o.nSettlementFailed }])),
        weighting: "Own authoritative outcomes + fresh verified shared observations from other organizations are summed equally per observation; duplicate settlement transactions cannot be counted twice (global unique shared settlement hash and per-order tx uniqueness); own org shared rows excluded here to avoid double counting.",
        exclusions: ["Different capability/validator/acceptance criteria hash", "Different network/protocol than policy allows", "Stale observations older than maxAgeSeconds", "Caller-asserted/merchant-only/simulated/unverified observations", "Own organization's shared observations (already in own performance)"],
        trustModel: "Authenticated operator-provisioned contributors; server-verified Stellar settlement and server-validated delivery required. Not Sybil-resistant: multiple orgs/actors can be created by same operator; pseudonyms are not proof of independent economic actors. Evidence digest establishes integrity/attribution scope, not truth of underlying observation.",
      };
      for (const c of decision.candidates) {
        const sh = sharedBySupplier.get(c.supplierId);
        if (sh) c.explanation.push(`Collective intelligence: ${sh.nAcceptable} acceptable, ${sh.nInvalid} invalid, ${sh.nUnknown} unknown from ${sh.rows.length} fresh verified shared observation(s) contributed by ${sh.contributors.size} pseudonymous contributor(s); own authoritative evidence: ${ownBySupplier.get(c.supplierId)?.nAcceptable ?? 0} acceptable / ${ownBySupplier.get(c.supplierId)?.nInvalid ?? 0} invalid.`);
      }
      (decision as unknown as Json).sharedIntelligence = sharedIntelligence;
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        await db.query(
          "UPDATE orbit.procurement_requisitions SET status='decided', decision=$3, decision_hash=$4, decision_id=$5, updated_at=now() WHERE id=$1 AND org_id=$2",
          [id, actor.org_id, JSON.stringify(decision), decision.inputsHash, decision.id],
        );
        await audit(db, actor.org_id, "requisition", id, "decision_recorded", actor.id, { decisionId: decision.id, inputsHash: decision.inputsHash, outcome: decision.outcome, discovery, sharedIntelligence: { enabled: useShared, observationsMatched: sharedRows.length, contributors: sharedIntelligence.contributors, staleExcluded } });
        await db.query("COMMIT");
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
      return send({ decision, discovery, sharedIntelligence });
    }

    // ---------------- orders ----------------
    if (resource === "requisitions" && id && action === "orders" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid requisition id" }, 400);
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      if (typeof body.offerId !== "string" || !body.offerId) return send({ error: "offerId required" }, 400);
      const reqRes = await pool!.query("SELECT * FROM orbit.procurement_requisitions WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!reqRes.rows.length) return send({ error: "requisition not found" }, 404);
      const r = reqRes.rows[0];
      if (r.status !== "decided" || !r.decision) return send({ error: "requisition must be decided before ordering" }, 409);
      const decision = r.decision as ProcurementDecision;
      const cand = decision.candidates.find((c) => c.offerId === body.offerId);
      if (!cand) return send({ error: "offer not in requisition decision" }, 400);
      if (!cand.eligible) return send({ error: "offer is ineligible", rejectionReasons: cand.rejectionReasons }, 409);
      const policy = decision.policySnapshot;
      const requisitionBudget = BigInt(r.budget_micro);
      const attemptCost = BigInt(cand.attemptCostMicros);
      const maxAttempts = decision.maxAttempts;
      const capCandidates = [requisitionBudget, attemptCost * BigInt(maxAttempts)];
      if (policy.maxPerPurchaseMicros !== undefined) capCandidates.push(BigInt(policy.maxPerPurchaseMicros));
      const cap = minBig(...capCandidates);
      if (attemptCost > cap) return send({ error: "attempt cost exceeds policy purchase cap" }, 409);
      const approvalRequired =
        attemptCost > BigInt(policy.approvalThresholdMicros) ||
        cand.recommendationKind === "exploration" ||
        cand.offerId !== decision.recommendedOfferId ||
        decision.status !== "RECOMMENDED";
      const orderId = randomUUID();
      const idem = typeof body.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 200) : null;
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        if (idem) {
          const existing = await db.query("SELECT * FROM orbit.procurement_orders WHERE org_id=$1 AND idempotency_key=$2", [actor.org_id, idem]);
          if (existing.rows.length) { await db.query("COMMIT"); return send({ order: existing.rows[0], idempotent: true }); }
        }
        const status = approvalRequired ? "pending_approval" : "authorized";
        if (approvalRequired) assertTransition("order", "draft", "pending_approval"); else assertTransition("order", "draft", "authorized");
        await db.query(
          `INSERT INTO orbit.procurement_orders(id,requisition_id,org_id,created_by,offer_snapshot,decision_snapshot,policy_snapshot,acceptance_criteria_snapshot,authorized_cap_micro,max_attempts,status,approval_required,idempotency_key)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [orderId, id, actor.org_id, actor.id, JSON.stringify(cand.rawOffer), JSON.stringify(decision), JSON.stringify(policy), JSON.stringify(r.acceptance_criteria), cap.toString(), maxAttempts, status, approvalRequired, idem],
        );
        await audit(db, actor.org_id, "order", orderId, "order_created", actor.id, { requisitionId: id, offerId: cand.offerId, approvalRequired, capMicros: cap.toString(), attemptCostMicros: cand.attemptCostMicros, decisionOutcome: decision.outcome });
        await db.query("COMMIT");
        const order = (await pool!.query("SELECT * FROM orbit.procurement_orders WHERE id=$1", [orderId])).rows[0];
        return send({ order, approvalRequired, attemptCostMicros: cand.attemptCostMicros, authorizedCapMicros: cap.toString() }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && !id && req.method === "GET") {
      const res = await pool!.query("SELECT id,requisition_id,org_id,status,approval_required,authorized_cap_micro,spent_micro,created_at FROM orbit.procurement_orders WHERE org_id=$1 ORDER BY created_at DESC LIMIT 100", [actor.org_id]);
      return send({ orders: res.rows });
    }

    if (resource === "orders" && id && !action && req.method === "GET") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      const oRes = await pool!.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!oRes.rows.length) return send({ error: "order not found" }, 404);
      const [aRes, outRes, sRes] = await Promise.all([
        pool!.query("SELECT * FROM orbit.procurement_attempts WHERE order_id=$1 ORDER BY attempt_no", [id]),
        pool!.query("SELECT * FROM orbit.procurement_outcomes WHERE order_id=$1 ORDER BY created_at", [id]),
        pool!.query("SELECT * FROM orbit.procurement_savings WHERE order_id=$1", [id]),
      ]);
      return send({ order: oRes.rows[0], attempts: aRes.rows, outcomes: outRes.rows, savings: sRes.rows[0] ?? null });
    }

    if (resource === "orders" && id && action === "approve" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      if (!["approver", "admin"].includes(actor.role)) return send({ error: "approver role required" }, 403);
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
        const o = oRes.rows[0];
        if (o.status !== "pending_approval") { await db.query("ROLLBACK"); return send({ error: `order not pending approval (status ${o.status})` }, 409); }
        if (o.created_by === actor.id) { await db.query("ROLLBACK"); return send({ error: "approver cannot approve own order" }, 403); }
        assertTransition("order", o.status, "authorized");
        const offer = o.offer_snapshot as Json;
        const token = randomBytes(32).toString("base64url");
        const approvalId = randomUUID();
        const expiresAt = new Date(Date.now() + 10 * 60_000);
        // Approval is bound to organization, executing actor (order creator),
        // order, supplier, offer and authorized cap.
        const scope = {
          orgId: actor.org_id, actorId: o.created_by, orderId: id,
          offerId: offer.id, supplierId: offer.supplierId,
          maxMicros: String(o.authorized_cap_micro),
        };
        await db.query(
          "INSERT INTO orbit.procurement_approvals(id,order_id,org_id,approver_id,scope,token_digest,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [approvalId, id, actor.org_id, actor.id, JSON.stringify(scope), digest(token), expiresAt],
        );
        await db.query("UPDATE orbit.procurement_orders SET status='authorized', approval_id=$3, updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, approvalId]);
        await audit(db, actor.org_id, "order", id, "order_approved", actor.id, { approvalId, approverActor: actor.actor, scope, expiresAt: expiresAt.toISOString() });
        await db.query("COMMIT");
        return send({ orderId: id, approvalId, approvalToken: token, expiresAt: expiresAt.toISOString(), scope });
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    // ---------------- authoritative server-observed execution (Phase A) ----------------
    if (resource === "orders" && id && action === "execute-observed" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json = {};
      try { body = (await req.json()) as Json; } catch { body = {}; }
      const phase = typeof body.challengeId === "string" && body.challengeId ? "settle" : "challenge";

      if (phase === "challenge") {
        // Step 1: Authorize order, reserve budget atomically, fetch 402 challenge directly from supplier.
        const db = await pool!.connect();
        let attemptId = "";
        let attemptNo = 1;
        let offer: Json = {};
        let expected: Json = {};
        let criteriaSnap: Json = {};
        let attemptCost = 0n;
        let day = "";
        let supplierReserved = false;
        try {
          await db.query("BEGIN");
          const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
          if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
          const o = oRes.rows[0];
          if (o.status !== "authorized") { await db.query("ROLLBACK"); return send({ error: `order not authorized (status ${o.status})` }, 409); }
          assertTransition("order", o.status, "executing");
          offer = o.offer_snapshot as Json;
          criteriaSnap = o.acceptance_criteria_snapshot as Json;
          if (o.approval_id) {
            const token = typeof body.approvalToken === "string" ? body.approvalToken : "";
            const aRes = await db.query("SELECT * FROM orbit.procurement_approvals WHERE id=$1 AND order_id=$2 AND org_id=$3 FOR UPDATE", [o.approval_id, id, actor.org_id]);
            if (!aRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "approval missing" }, 403); }
            const a = aRes.rows[0];
            const scope = (a.scope && typeof a.scope === "object" ? a.scope : {}) as Json;
            if (a.revoked_at) { await db.query("ROLLBACK"); return send({ error: "approval revoked" }, 403); }
            if (a.used_at) { await db.query("ROLLBACK"); return send({ error: "approval already used" }, 409); }
            if (new Date(a.expires_at).getTime() <= Date.now()) { await db.query("ROLLBACK"); return send({ error: "approval expired" }, 403); }
            if (!token || digest(token) !== a.token_digest) { await db.query("ROLLBACK"); return send({ error: "invalid approval token" }, 403); }
            if (scope.orgId !== actor.org_id || scope.actorId !== actor.id || scope.orderId !== id || scope.offerId !== offer.id || scope.supplierId !== offer.supplierId) {
              await db.query("ROLLBACK"); return send({ error: "approval scope mismatch" }, 403);
            }
            await db.query("UPDATE orbit.procurement_approvals SET used_at=now() WHERE id=$1", [a.id]);
          }
          if (String(offer.network) !== "stellar:testnet") {
            await db.query("ROLLBACK");
            return send({ error: `execution on network ${String(offer.network)} is not authorized (Stellar testnet only)` }, 422);
          }
          const meta = isObj(offer.metadata) ? offer.metadata : {};
          const exp = isObj(meta.expectedSettlement) ? meta.expectedSettlement : null;
          if (!exp || !exp.asset || !exp.recipient || !exp.atomic) {
            await db.query("ROLLBACK");
            return send({ error: "offer lacks exact Stellar settlement terms" }, 422);
          }
          expected = exp;
          attemptCost = BigInt(String(offer.priceMicros)) + BigInt(String(offer.feesMicros ?? "0"));
          if (attemptCost > BigInt(o.authorized_cap_micro)) { await db.query("ROLLBACK"); return send({ error: "attempt cost exceeds authorized cap" }, 409); }
          const cnt = await db.query("SELECT COALESCE(MAX(attempt_no),0)::int AS n FROM orbit.procurement_attempts WHERE order_id=$1", [id]);
          attemptNo = Number(cnt.rows[0].n) + 1;
          if (attemptNo > Number(o.max_attempts)) { await db.query("ROLLBACK"); return send({ error: "max attempts reached" }, 409); }
          const policySnap = o.policy_snapshot as ProcurementPolicy;
          day = new Date().toISOString().slice(0, 10);
          const orgLimit = BigInt(policySnap.dailyBudgetMicros ?? o.authorized_cap_micro);
          await db.query(
            "INSERT INTO orbit.procurement_budgets(org_id,day,limit_micro) VALUES($1,$2,$3) ON CONFLICT (org_id,day) DO UPDATE SET limit_micro=GREATEST(orbit.procurement_budgets.limit_micro, EXCLUDED.limit_micro)",
            [actor.org_id, day, orgLimit.toString()],
          );
          const bud = await db.query(
            "UPDATE orbit.procurement_budgets SET reserved_micro=reserved_micro+$3, updated_at=now() WHERE org_id=$1 AND day=$2 AND reserved_micro+spent_micro+$3 <= limit_micro RETURNING *",
            [actor.org_id, day, attemptCost.toString()],
          );
          if (!bud.rows.length) { await db.query("ROLLBACK"); return send({ error: "daily organization budget exceeded" }, 409); }
          if (policySnap.dailySupplierBudgetMicros !== undefined) {
            const supplierLimit = BigInt(policySnap.dailySupplierBudgetMicros);
            await db.query(
              "INSERT INTO orbit.procurement_supplier_budgets(org_id,supplier_id,day,limit_micro) VALUES($1,$2,$3,$4) ON CONFLICT (org_id,supplier_id,day) DO UPDATE SET limit_micro=GREATEST(orbit.procurement_supplier_budgets.limit_micro, EXCLUDED.limit_micro)",
              [actor.org_id, String(offer.supplierId), day, supplierLimit.toString()],
            );
            const sb = await db.query(
              "UPDATE orbit.procurement_supplier_budgets SET reserved_micro=reserved_micro+$4, updated_at=now() WHERE org_id=$1 AND supplier_id=$2 AND day=$3 AND reserved_micro+spent_micro+$4 <= limit_micro RETURNING *",
              [actor.org_id, String(offer.supplierId), day, attemptCost.toString()],
            );
            if (!sb.rows.length) { await db.query("ROLLBACK"); return send({ error: "daily supplier budget exceeded" }, 409); }
            supplierReserved = true;
          }
          attemptId = randomUUID();
          await db.query(
            "INSERT INTO orbit.procurement_attempts(id,order_id,org_id,attempt_no,state,protocol,network,amount_micro,budget_day,supplier_budget_reserved,evidence_provenance) VALUES($1,$2,$3,$4,'executing',$5,$6,$7,$8,$9,'UNVERIFIED')",
            [attemptId, id, actor.org_id, attemptNo, String(offer.protocol), String(offer.network), attemptCost.toString(), day, supplierReserved],
          );
          await db.query("UPDATE orbit.procurement_orders SET status='executing', reserved_micro=reserved_micro+$3, updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
          await db.query("COMMIT");
        } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }

        // Direct server-to-supplier request with strict SSRF / redirect / timeout / size controls.
        const supplierUrl = `${String(offer.origin).replace(/\/$/, "")}${String(offer.route)}`;
        const protocol = String(offer.protocol);
        let challengeFetch: Awaited<ReturnType<typeof safeFetchSupplier>>;
        try {
          challengeFetch = await safeFetchSupplier({ url: supplierUrl, method: String(offer.method ?? "GET") });
        } catch (e) {
          const rdb = await pool!.connect();
          try {
            await rdb.query("BEGIN");
            await releaseReservations(rdb, actor.org_id, String(offer.supplierId), day, attemptCost, supplierReserved);
            await rdb.query("UPDATE orbit.procurement_attempts SET state='failed', failure_class='SUPPLIER_CHALLENGE_ERROR', updated_at=now() WHERE id=$1", [attemptId]);
            await rdb.query("UPDATE orbit.procurement_orders SET status='failed', reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
            await rdb.query("COMMIT");
          } finally { rdb.release(); }
          return send({ error: `server-observed challenge failed: ${(e as Error).message}`, code: (e as Error & { code?: string }).code ?? "SUPPLIER_ERROR" }, 502);
        }

        if (challengeFetch.status !== 402) {
          const rdb = await pool!.connect();
          try {
            await rdb.query("BEGIN");
            await releaseReservations(rdb, actor.org_id, String(offer.supplierId), day, attemptCost, supplierReserved);
            await rdb.query("UPDATE orbit.procurement_attempts SET state='failed', failure_class='EXPECTED_402_CHALLENGE', updated_at=now() WHERE id=$1", [attemptId]);
            await rdb.query("UPDATE orbit.procurement_orders SET status='failed', reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
            await rdb.query("COMMIT");
          } finally { rdb.release(); }
          return send({ error: `expected HTTP 402 payment challenge from supplier, got ${challengeFetch.status}` }, 502);
        }

        let challengeHeader = "";
        let challengeTerms: Json = {};
        try {
          if (protocol === "mpp") {
            const wwwAuth = challengeFetch.headers["www-authenticate"] ?? "";
            if (!wwwAuth) throw new Error("missing www-authenticate header");
            const syntheticRes = new Response(null, { status: 402, headers: { "www-authenticate": wwwAuth } });
            const parsed = Challenge.fromResponseList(syntheticRes);
            if (parsed.length !== 1 || parsed[0].method !== "stellar" || parsed[0].intent !== "charge") {
              throw new Error("unsupported MPP challenge");
            }
            const reqTerms = parsed[0].request as Json;
            if (String(reqTerms.recipient) !== String(expected.recipient) || String(reqTerms.currency) !== String(expected.asset) || String(reqTerms.amount) !== String(expected.atomic)) {
              throw new Error("MPP challenge terms do not match frozen order expectedSettlement");
            }
            challengeHeader = wwwAuth;
            challengeTerms = { id: parsed[0].id, method: parsed[0].method, intent: parsed[0].intent, request: reqTerms };
          } else {
            const payReq = challengeFetch.headers["payment-required"] ?? "";
            if (!payReq) throw new Error("missing payment-required header");
            const decoded = x402Wire.decodePaymentRequiredHeader(payReq);
            if (decoded.x402Version !== 2 || !decoded.accepts?.length) throw new Error("unsupported x402 challenge");
            const acc = decoded.accepts[0] as unknown as Json;
            if (String(acc.payTo) !== String(expected.recipient) || String(acc.asset) !== String(expected.asset) || String(acc.amount) !== String(expected.atomic)) {
              throw new Error("x402 challenge terms do not match frozen order expectedSettlement");
            }
            challengeHeader = payReq;
            challengeTerms = { x402Version: decoded.x402Version, resource: decoded.resource, accepts: decoded.accepts };
          }
        } catch (e) {
          const rdb = await pool!.connect();
          try {
            await rdb.query("BEGIN");
            await releaseReservations(rdb, actor.org_id, String(offer.supplierId), day, attemptCost, supplierReserved);
            await rdb.query("UPDATE orbit.procurement_attempts SET state='failed', failure_class='CHALLENGE_TERMS_MISMATCH', updated_at=now() WHERE id=$1", [attemptId]);
            await rdb.query("UPDATE orbit.procurement_orders SET status='failed', reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
            await rdb.query("COMMIT");
          } finally { rdb.release(); }
          return send({ error: `challenge verification failed: ${(e as Error).message}` }, 409);
        }

        const binding = {
          orderId: id, attemptId, attemptNo, orgId: actor.org_id, supplierId: offer.supplierId,
          offerId: offer.id, capabilityId: offer.capabilityId, method: offer.method, route: offer.route,
          network: offer.network, protocol, criteriaValidatorId: String(criteriaSnap.validatorId ?? ""),
        };
        const reqDigest = requestBindingDigest(binding);
        const challengeId = randomUUID();
        const expiresAt = new Date(Date.now() + 90_000).toISOString();
        await pool!.query(
          `INSERT INTO orbit.procurement_challenges(id,order_id,attempt_id,org_id,protocol,supplier_url,challenge_header,challenge_terms,expected_settlement,request_digest,expires_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [challengeId, id, attemptId, actor.org_id, protocol, supplierUrl, challengeHeader, JSON.stringify(challengeTerms), JSON.stringify(expected), reqDigest, expiresAt],
        );
        await audit(pool!, actor.org_id, "order", id, "observed_challenge_received", actor.id, { challengeId, attemptId, protocol, supplierUrl });
        return send({
          phase: "challenge_observed",
          orderId: id,
          attemptId,
          challengeId,
          protocol,
          supplierUrl,
          challengeHeader,
          challengeTerms,
          expectedSettlement: expected,
          requestDigest: reqDigest,
          expiresAt,
          nonCustodialNote: "Sign this verified payment challenge locally with your Stellar keypair and submit paymentHeader to complete server-observed execution.",
        }, 201);
      }

      // Step 2 (phase === "settle"): Submit buyer-signed payment header directly from Orbit server to supplier,
      // directly observe supplier response bytes, verify merchant Ed25519 signature if present, independently verify
      // Stellar settlement on Soroban RPC, run frozen server-side validator, and bind canonical signed evidence.
      const challengeId = String(body.challengeId);
      if (!uuidRe.test(challengeId)) return send({ error: "invalid challengeId" }, 400);
      const paymentHeader = typeof body.paymentHeader === "string" ? body.paymentHeader.trim() : "";
      if (!paymentHeader || paymentHeader.length > 16_384) return send({ error: "paymentHeader required" }, 400);

      const chRes = await pool!.query(
        "SELECT * FROM orbit.procurement_challenges WHERE id=$1 AND order_id=$2 AND org_id=$3",
        [challengeId, id, actor.org_id],
      );
      if (!chRes.rows.length) return send({ error: "challenge not found" }, 404);
      const ch = chRes.rows[0];
      if (ch.used_at) return send({ error: "challenge already used" }, 409);
      if (new Date(ch.expires_at).getTime() <= Date.now()) return send({ error: "challenge expired" }, 409);

      const oRes = await pool!.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!oRes.rows.length) return send({ error: "order not found" }, 404);
      const o = oRes.rows[0];
      const offer = o.offer_snapshot as Json;
      const criteria = o.acceptance_criteria_snapshot as Json;
      const expected = ch.expected_settlement as Json;
      const protocol = String(ch.protocol);
      const traceId = typeof body.traceId === "string" && uuidRe.test(body.traceId) ? body.traceId : randomUUID();
      const payHeaders: Record<string, string> = protocol === "mpp"
        ? { Authorization: paymentHeader, "orbit-trace-id": traceId }
        : { "payment-signature": paymentHeader, "orbit-trace-id": traceId };

      let paidFetch: Awaited<ReturnType<typeof safeFetchSupplier>>;
      try {
        paidFetch = await safeFetchSupplier({
          url: String(ch.supplier_url),
          method: String(offer.method ?? "GET"),
          headers: payHeaders,
        });
      } catch (e) {
        return send({ error: `server-observed paid request failed: ${(e as Error).message}`, code: (e as Error & { code?: string }).code ?? "SUPPLIER_ERROR" }, 502);
      }

      // Extract settlement tx hash from protocol receipt header.
      let txHash = "";
      try {
        if (protocol === "mpp") {
          const synthetic = new Response(null, { status: paidFetch.status, headers: paidFetch.headers });
          const receipt = Receipt.fromResponse(synthetic);
          txHash = String(receipt.reference ?? "").toLowerCase();
        } else {
          const payResp = paidFetch.headers["payment-response"] ?? "";
          if (!payResp) throw new Error("missing payment-response header");
          const decoded = x402Wire.decodePaymentResponseHeader(payResp);
          txHash = String(decoded.transaction ?? "").toLowerCase();
        }
      } catch (e) {
        return send({ error: `could not extract settlement receipt from supplier response: ${(e as Error).message}`, httpStatus: paidFetch.status }, 502);
      }
      if (!sigRe.test(txHash)) return send({ error: "supplier returned malformed settlement transaction hash" }, 502);

      // Independently verify Stellar settlement on Soroban Testnet RPC (brief retry for ledger indexing).
      let ledgerEv: Awaited<ReturnType<typeof retrieve>> | undefined;
      for (let i = 0; i < 10; i++) {
        ledgerEv = await retrieve(txHash);
        if (ledgerEv) break;
        await new Promise((r) => setTimeout(r, 1200));
      }
      if (!ledgerEv) return send({ error: "settlement transaction not yet indexed on Stellar testnet RPC", txHash }, 202);
      if (ledgerEv.status !== "SUCCESS") return send({ error: `Stellar settlement status is ${ledgerEv.status}`, txHash }, 409);
      const matchedTransfer = ledgerEv.transfers.find(
        (t) =>
          t.asset === String(expected.asset) &&
          t.recipient === String(expected.recipient) &&
          BigInt(t.atomic) === BigInt(String(expected.atomic)),
      );
      if (!matchedTransfer) {
        return send({ error: "Stellar ledger transfer does not match frozen expectedSettlement terms", txHash }, 409);
      }

      // Verify optional Ed25519 merchant attestation header.
      const meta = isObj(offer.metadata) ? offer.metadata : {};
      const merchantAtt = verifyMerchantAttestation({
        route: String(offer.route),
        transaction: txHash,
        responseDigest: paidFetch.responseDigest,
        status: paidFetch.status,
        contentType: paidFetch.contentType,
        headerPubkey: paidFetch.headers["x-orbit-merchant-pubkey"] ?? null,
        headerSignature: paidFetch.headers["x-orbit-merchant-signature"] ?? null,
        pinnedPublicKeyHex: typeof meta.merchantPublicKey === "string" ? meta.merchantPublicKey : null,
      });

      // Execute frozen server-side deterministic validator directly on server-observed bytes.
      const validation = validateResponse(
        criteria,
        {
          status: paidFetch.status,
          contentType: paidFetch.contentType ?? undefined,
          bodyText: paidFetch.bodyText,
          latencyMs: paidFetch.latencyMs,
          requestStartedAt: paidFetch.requestStartedAt,
          responseReceivedAt: paidFetch.responseReceivedAt,
          requestDigest: String(ch.request_digest),
          responseDigest: paidFetch.responseDigest,
        },
        String(ch.request_digest),
      );

      const acceptance: "acceptable" | "invalid" = validation.passed ? "acceptable" : "invalid";
      const criteriaHash = criteriaDigest(criteria);
      const envelope = buildSignedEvidenceEnvelope({
        supplierId: String(offer.supplierId),
        supplierEndpoint: String(ch.supplier_url),
        capabilityId: String(offer.capabilityId),
        canonicalRequestDigest: String(ch.request_digest),
        frozenCriteriaDigest: criteriaHash,
        responseDigest: paidFetch.responseDigest,
        paymentProtocol: protocol,
        stellarNetwork: String(offer.network),
        settlementTxHash: txHash,
        paymentAmountMicros: String(BigInt(String(offer.priceMicros)) + BigInt(String(offer.feesMicros ?? "0"))),
        paymentAsset: String(expected.asset),
        paymentAtomic: String(expected.atomic),
        validationMethod: validation.validatorId,
        validationVersion: validation.validatorVersion,
        validationResult: acceptance,
        observationTimestamp: paidFetch.responseReceivedAt,
        merchantAttestation: merchantAtt,
        trustFlags: {
          merchantSigned: Boolean(merchantAtt?.verified),
          serverObserved: true,
          clientSubmitted: false,
          settlementVerified: true,
          deliveryValidated: true,
          simulated: false,
        },
      });

      // Optional Soroban commitment anchoring when configured via env.
      let sorobanReceipt: { contractId: string; txHash: string; ledger: number; explorerUrl: string } | null = null;
      const regContractId = process.env.ORBIT_REGISTRY_CONTRACT_ID;
      const regSigner = process.env.ORBIT_REGISTRY_ATTESTER_SECRET;
      if (body.anchorOnSoroban === true && regContractId && regSigner) {
        try {
          const scopeCommit = computeScopeCommitment({
            capabilityId: String(offer.capabilityId),
            validatorId: validation.validatorId,
            criteriaHash,
            network: String(offer.network),
            protocol,
          });
          const sr = await registerEvidenceCommitment({
            contractId: regContractId,
            attesterSecret: regSigner,
            commitmentHex: envelope.evidenceDigest,
            settlementRefHex: computeSettlementRef(txHash),
            scopeCommitmentHex: scopeCommit,
          });
          sorobanReceipt = { contractId: sr.contractId, txHash: sr.txHash, ledger: sr.ledger, explorerUrl: sr.explorerUrl };
        } catch (e) {
          sorobanReceipt = null;
          await audit(pool!, actor.org_id, "order", id, "soroban_anchor_failed", actor.id, { error: String((e as Error).message) });
        }
      }

      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const chLock = await db.query("UPDATE orbit.procurement_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id", [challengeId]);
        if (!chLock.rows.length) { await db.query("ROLLBACK"); return send({ error: "challenge already used" }, 409); }
        const aRes = await db.query("SELECT * FROM orbit.procurement_attempts WHERE id=$1 FOR UPDATE", [ch.attempt_id]);
        const a = aRes.rows[0];
        const attemptCost = BigInt(a.amount_micro);
        const dupTx = await db.query("SELECT id FROM orbit.procurement_outcomes WHERE settlement_tx_hash=$1 LIMIT 1", [txHash]);
        if (dupTx.rows.length) { await db.query("ROLLBACK"); return send({ error: "DUPLICATE_SETTLEMENT_TX: transaction already recorded" }, 409); }

        const outcomeId = randomUUID();
        const orderStatus = acceptance === "acceptable" ? "accepted" : "rejected";
        await db.query(
          `INSERT INTO orbit.procurement_outcomes(id,attempt_id,order_id,org_id,acceptance,checks,evidence,simulated,
             validation_provenance,authoritative,validator_id,validator_version,criteria_version,request_digest,response_digest,
             response_status,response_content_type,response_size,latency_ms,validation,merchant_attested,merchant_evidence,settlement_tx_hash,
             evidence_class,server_observed,merchant_signed,canonical_evidence,observer_signature,observer_public_key,soroban_contract_id,soroban_tx_hash,soroban_ledger)
           VALUES($1,$2,$3,$4,$5,$6,$7,false,'SERVER_VALIDATED',true,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,true,$22,$23,$24,$25,$26,$27,$28)`,
          [
            outcomeId, a.id, id, actor.org_id, acceptance, JSON.stringify(validation.checks),
            JSON.stringify({ txHash, ledger: ledgerEv.ledger, closedAt: ledgerEv.closedAt, transfer: matchedTransfer, securityInspection: { untrustedSupplierData: true, promptInjectionDetected: paidFetch.securityInspection.promptInjectionDetected, signals: paidFetch.securityInspection.signals } }),
            validation.validatorId, validation.validatorVersion, validation.criteriaVersion,
            String(ch.request_digest), paidFetch.responseDigest, paidFetch.status, paidFetch.contentType, paidFetch.bodyBytes.byteLength, paidFetch.latencyMs,
            JSON.stringify(validation), Boolean(merchantAtt?.verified), JSON.stringify(merchantAtt ?? { checked: false, attested: false }), txHash,
            envelope.record.evidenceClass, Boolean(merchantAtt?.verified), JSON.stringify(envelope),
            envelope.observerSignatureBase64, envelope.observerPublicKeyHex,
            sorobanReceipt?.contractId ?? null, sorobanReceipt?.txHash ?? null, sorobanReceipt?.ledger ?? null,
          ],
        );
        await db.query(
          "UPDATE orbit.procurement_attempts SET state=$3, tx_hash=$4, trace_id=$5, delivery_result=$6, failure_class=$7, evidence=$8, evidence_provenance='SERVER_VALIDATED', response_digest=$9, updated_at=now() WHERE id=$1 AND order_id=$2",
          [a.id, id, orderStatus, txHash, traceId, acceptance === "acceptable" ? "validated" : "invalid", acceptance === "invalid" ? "DELIVERY_INVALID" : null, JSON.stringify(ledgerEv), paidFetch.responseDigest],
        );
        await db.query(
          "UPDATE orbit.procurement_orders SET status=$3, reserved_micro=GREATEST(0,reserved_micro-$4), spent_micro=spent_micro+$4, updated_at=now() WHERE id=$1 AND org_id=$2",
          [id, actor.org_id, orderStatus, attemptCost.toString()],
        );
        const budgetDayStr = a.budget_day instanceof Date ? a.budget_day.toISOString().slice(0, 10) : String(a.budget_day ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
        await convertReservationToSpend(db, actor.org_id, String(offer.supplierId), budgetDayStr, attemptCost, Boolean(a.supplier_budget_reserved));
        const perfCol = acceptance === "acceptable" ? "n_validated_acceptable" : "n_validated_invalid";
        await db.query(
          `INSERT INTO orbit.procurement_performance(org_id,supplier_id,capability_id,${perfCol},n_merchant_attested) VALUES($1,$2,$3,1,$4)
           ON CONFLICT (org_id,supplier_id,capability_id) DO UPDATE SET ${perfCol}=orbit.procurement_performance.${perfCol}+1, n_merchant_attested=orbit.procurement_performance.n_merchant_attested+$4, updated_at=now()`,
          [actor.org_id, String(offer.supplierId), String(offer.capabilityId), merchantAtt?.verified ? 1 : 0],
        );

        let sharedObservation: { shared: boolean; id?: string; evidenceDigest?: string; duplicate?: boolean; reason?: string } | null = null;
        if (body.shareToNetwork === true) {
          sharedObservation = await insertSharedObservation(db, {
            contributorOrg: actor.org_id,
            contributorPseudonym: contributorPseudonym(actor.org_id, actor.actor),
            sourceOrderId: id,
            sourceAttemptId: a.id,
            supplierId: String(offer.supplierId),
            capabilityId: String(offer.capabilityId),
            validatorId: validation.validatorId,
            validatorVersion: validation.validatorVersion,
            criteriaHash,
            network: String(offer.network),
            protocol,
            priceMicros: attemptCost.toString(),
            settlementTxHash: txHash,
            acceptance,
            observedAt: observedIso(ledgerEv.closedAt),
            requestDigest: String(ch.request_digest),
            responseDigest: paidFetch.responseDigest,
            evidenceClass: envelope.record.evidenceClass,
            serverObserved: true,
            merchantSigned: Boolean(merchantAtt?.verified),
            canonicalEvidence: envelope,
            payerAddress: matchedTransfer.payer,
            sorobanContractId: sorobanReceipt?.contractId ?? null,
            sorobanTxHash: sorobanReceipt?.txHash ?? null,
            sorobanLedger: sorobanReceipt?.ledger ?? null,
          });
        }
        await audit(db, actor.org_id, "order", id, "observed_outcome_recorded", actor.id, {
          attemptId: a.id, outcomeId, acceptance, evidenceClass: envelope.record.evidenceClass,
          serverObserved: true, merchantSigned: Boolean(merchantAtt?.verified), txHash, sorobanReceipt,
        });
        await db.query("COMMIT");
        return send({
          phase: "settled_and_observed",
          orderId: id,
          attemptId: a.id,
          outcomeId,
          orderStatus,
          acceptance,
          provenance: "SERVER_VALIDATED",
          evidenceClass: envelope.record.evidenceClass,
          serverObserved: true,
          merchantSigned: Boolean(merchantAtt?.verified),
          authoritative: true,
          simulated: false,
          settlement: { transaction: txHash, ledger: ledgerEv.ledger, status: ledgerEv.status, closedAt: ledgerEv.closedAt, payer: matchedTransfer.payer, recipient: matchedTransfer.recipient, atomic: matchedTransfer.atomic },
          validation,
          merchantAttestation: merchantAtt,
          securityInspection: { untrustedSupplierData: true, promptInjectionDetected: paidFetch.securityInspection.promptInjectionDetected, signals: paidFetch.securityInspection.signals },
          canonicalEvidence: envelope,
          soroban: sorobanReceipt,
          sharedObservation,
        }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "execute" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json = {};
      try { body = (await req.json()) as Json; } catch { body = {}; }
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
        const o = oRes.rows[0];
        if (o.status !== "authorized") { await db.query("ROLLBACK"); return send({ error: `order not authorized (status ${o.status})` }, 409); }
        assertTransition("order", o.status, "executing");
        const offer = o.offer_snapshot as Json;
        if (o.approval_id) {
          const token = typeof body.approvalToken === "string" ? body.approvalToken : "";
          const aRes = await db.query("SELECT * FROM orbit.procurement_approvals WHERE id=$1 AND order_id=$2 AND org_id=$3 FOR UPDATE", [o.approval_id, id, actor.org_id]);
          if (!aRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "approval missing" }, 403); }
          const a = aRes.rows[0];
          const scope = (a.scope && typeof a.scope === "object" ? a.scope : {}) as Json;
          if (a.revoked_at) { await db.query("ROLLBACK"); return send({ error: "approval revoked" }, 403); }
          if (a.used_at) { await db.query("ROLLBACK"); return send({ error: "approval already used" }, 409); }
          if (new Date(a.expires_at).getTime() <= Date.now()) { await db.query("ROLLBACK"); return send({ error: "approval expired" }, 403); }
          if (!token || digest(token) !== a.token_digest) { await db.query("ROLLBACK"); return send({ error: "invalid approval token" }, 403); }
          if (scope.orgId !== actor.org_id || scope.actorId !== actor.id || scope.orderId !== id || scope.offerId !== offer.id || scope.supplierId !== offer.supplierId) {
            await db.query("ROLLBACK");
            return send({ error: "approval scope does not match organization/actor/order/supplier/offer" }, 403);
          }
          if (BigInt(String(scope.maxMicros)) < BigInt(o.authorized_cap_micro)) { await db.query("ROLLBACK"); return send({ error: "approval scope insufficient" }, 403); }
          await db.query("UPDATE orbit.procurement_approvals SET used_at=now() WHERE id=$1", [a.id]);
        }
        if (String(offer.network) !== "stellar:testnet") {
          await db.query("ROLLBACK");
          return send({ error: `execution on network ${String(offer.network)} is not authorized by this Orbit deployment (Stellar testnet only)` }, 422);
        }
        const meta = isObj(offer.metadata) ? offer.metadata : {};
        const expected = isObj(meta.expectedSettlement) ? meta.expectedSettlement : null;
        if (!expected || !expected.asset || !expected.recipient || !expected.atomic) {
          await db.query("ROLLBACK");
          return send({ error: "offer lacks exact Stellar settlement terms (asset, recipient, atomic)" }, 422);
        }
        const attemptCost = BigInt(String(offer.priceMicros)) + BigInt(String(offer.feesMicros ?? "0"));
        if (attemptCost > BigInt(o.authorized_cap_micro)) { await db.query("ROLLBACK"); return send({ error: "attempt cost exceeds authorized cap" }, 409); }
        const maxAttempts = Number(o.max_attempts);
        const cnt = await db.query("SELECT COALESCE(MAX(attempt_no),0)::int AS n FROM orbit.procurement_attempts WHERE order_id=$1", [id]);
        const nextNo = Number(cnt.rows[0].n) + 1;
        if (nextNo > maxAttempts) { await db.query("ROLLBACK"); return send({ error: "max attempts reached" }, 409); }
        const policySnap = o.policy_snapshot as ProcurementPolicy;
        const day = new Date().toISOString().slice(0, 10);
        const orgLimit = BigInt(policySnap.dailyBudgetMicros ?? o.authorized_cap_micro);
        await db.query(
          "INSERT INTO orbit.procurement_budgets(org_id,day,limit_micro) VALUES($1,$2,$3) ON CONFLICT (org_id,day) DO UPDATE SET limit_micro=GREATEST(orbit.procurement_budgets.limit_micro, EXCLUDED.limit_micro)",
          [actor.org_id, day, orgLimit.toString()],
        );
        const bud = await db.query(
          "UPDATE orbit.procurement_budgets SET reserved_micro=reserved_micro+$3, updated_at=now() WHERE org_id=$1 AND day=$2 AND reserved_micro+spent_micro+$3 <= limit_micro RETURNING *",
          [actor.org_id, day, attemptCost.toString()],
        );
        if (!bud.rows.length) { await db.query("ROLLBACK"); return send({ error: "daily organization budget exceeded" }, 409); }
        let supplierReserved = false;
        if (policySnap.dailySupplierBudgetMicros !== undefined) {
          const supplierId = String(offer.supplierId);
          const supplierLimit = BigInt(policySnap.dailySupplierBudgetMicros);
          await db.query(
            "INSERT INTO orbit.procurement_supplier_budgets(org_id,supplier_id,day,limit_micro) VALUES($1,$2,$3,$4) ON CONFLICT (org_id,supplier_id,day) DO UPDATE SET limit_micro=GREATEST(orbit.procurement_supplier_budgets.limit_micro, EXCLUDED.limit_micro)",
            [actor.org_id, supplierId, day, supplierLimit.toString()],
          );
          const sb = await db.query(
            "UPDATE orbit.procurement_supplier_budgets SET reserved_micro=reserved_micro+$4, updated_at=now() WHERE org_id=$1 AND supplier_id=$2 AND day=$3 AND reserved_micro+spent_micro+$4 <= limit_micro RETURNING *",
            [actor.org_id, supplierId, day, attemptCost.toString()],
          );
          if (!sb.rows.length) { await db.query("ROLLBACK"); return send({ error: "daily supplier budget exceeded" }, 409); }
          supplierReserved = true;
        }
        const attemptId = randomUUID();
        await db.query(
          "INSERT INTO orbit.procurement_attempts(id,order_id,org_id,attempt_no,state,protocol,network,amount_micro,budget_day,supplier_budget_reserved,evidence_provenance) VALUES($1,$2,$3,$4,'executing',$5,$6,$7,$8,$9,'UNVERIFIED')",
          [attemptId, id, actor.org_id, nextNo, String(offer.protocol), String(offer.network), attemptCost.toString(), day, supplierReserved],
        );
        await db.query("UPDATE orbit.procurement_orders SET status='executing', reserved_micro=reserved_micro+$3, updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
        await audit(db, actor.org_id, "order", id, "execution_authorized", actor.id, { attemptId, attemptNo: nextNo, attemptCostMicros: attemptCost.toString(), budgetDay: day, supplierReserved });
        await db.query("COMMIT");
        return send({ orderId: id, attemptId, attemptNo: nextNo, status: "executing", reservedMicros: attemptCost.toString(), budgetDay: day, supplierReserved, binding: { orderId: id, attemptId, attemptNo: nextNo, orgId: actor.org_id, supplierId: offer.supplierId, offerId: offer.id, capabilityId: offer.capabilityId, method: offer.method, route: offer.route, network: offer.network, protocol: offer.protocol, criteriaValidatorId: String((o.acceptance_criteria_snapshot as Json)?.validatorId ?? "") } }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "attempts" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      if (typeof body.attemptId !== "string" || !uuidRe.test(body.attemptId)) return send({ error: "attemptId required" }, 400);
      if (typeof body.txHash !== "string" || !sigRe.test(body.txHash)) return send({ error: "txHash must be 64 hex characters" }, 400);
      const hasMaterial = isObj(body.material);
      if (body.material !== undefined && !hasMaterial) return send({ error: "material must be an object" }, 400);
      if (!hasMaterial && !isObj(body.delivery)) return send({ error: "delivery object or server-validation material required" }, 400);
      if (body.expectedSettlement !== undefined && !isObj(body.expectedSettlement)) return send({ error: "expectedSettlement must be an object" }, 400);
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
        const o = oRes.rows[0];
        const aRes = await db.query("SELECT * FROM orbit.procurement_attempts WHERE id=$1 AND order_id=$2 AND org_id=$3 FOR UPDATE", [body.attemptId, id, actor.org_id]);
        if (!aRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "attempt not found" }, 404); }
        const a = aRes.rows[0];
        if (a.state !== "executing" && a.state !== "settlement_pending") {
          if (a.tx_hash && String(a.tx_hash).toLowerCase() === String(body.txHash).toLowerCase()) {
            const existing = await db.query("SELECT * FROM orbit.procurement_outcomes WHERE attempt_id=$1", [a.id]);
            await db.query("COMMIT");
            return send({ attempt: a, outcome: existing.rows[0] ?? null, idempotent: true });
          }
          await db.query("ROLLBACK");
          return send({ error: "attempt already finalized" }, 409);
        }
        const attemptCost = BigInt(a.amount_micro);
        const offer = o.offer_snapshot as Json;
        const meta = isObj(offer.metadata) ? offer.metadata : {};
        const expected = isObj(meta.expectedSettlement) ? meta.expectedSettlement : null;
        if (!expected || !expected.asset || !expected.recipient || !expected.atomic) {
          await db.query("ROLLBACK");
          return send({ error: "offer lacks expected Stellar settlement terms (asset, recipient, atomic); cannot independently verify" }, 422);
        }
        if (body.expectedSettlement !== undefined) {
          const requested = body.expectedSettlement as Json;
          if (String(requested.asset) !== String(expected.asset) || String(requested.recipient) !== String(expected.recipient) || String(requested.atomic) !== String(expected.atomic)) {
            await audit(db, actor.org_id, "order", id, "settlement_terms_change_rejected", actor.id, { attemptId: a.id });
            await db.query("COMMIT");
            return send({ error: "SETTLEMENT_TERMS_CHANGED: authorized payment terms cannot be changed; re-quote and obtain renewed authorization", attemptId: a.id }, 409);
          }
        }
        const txLower = String(body.txHash).toLowerCase();
        const usedOutcome = await db.query("SELECT id FROM orbit.procurement_outcomes WHERE settlement_tx_hash=$1 LIMIT 1", [txLower]);
        const usedAttempt = await db.query("SELECT id FROM orbit.procurement_attempts WHERE tx_hash=$1 AND id<>$2 LIMIT 1", [txLower, a.id]);
        if (usedOutcome.rows.length || usedAttempt.rows.length) {
          await audit(db, actor.org_id, "order", id, "settlement_tx_reuse_rejected", actor.id, { attemptId: a.id, txHash: txLower });
          await db.query("COMMIT");
          return send({ error: "SETTLEMENT_TX_ALREADY_ATTRIBUTED: this transaction is already linked to another evidence record", attemptId: a.id }, 409);
        }
        const criteria = o.acceptance_criteria_snapshot as CanonicalAcceptanceCriteria;
        const supplierId = String(offer.supplierId);
        const day = a.budget_day && DAY_RE.test(String(a.budget_day)) ? (typeof a.budget_day === "string" ? a.budget_day : new Date(a.budget_day).toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10);
        const supplierReserved = a.supplier_budget_reserved === true;

        let evidence: Awaited<ReturnType<typeof retrieve>>;
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 3 && !evidence; attempt++) {
          try { evidence = await retrieve(body.txHash); } catch (e) { lastErr = e; }
          if (!evidence && attempt < 2) await new Promise((r) => setTimeout(r, 700));
        }
        if (!evidence) {
          await db.query("ROLLBACK");
          return send({ error: lastErr ? `settlement verification error: ${String((lastErr as Error).message).slice(0, 120)}` : "settlement not found on Stellar RPC yet; retry", retryable: true }, 202);
        }
        const transfer = evidence.transfers.find(
          (t) => String(t.asset) === String(expected.asset) && String(t.recipient) === String(expected.recipient) && String(t.atomic) === String(expected.atomic),
        );
        if (String(evidence.transaction).toLowerCase() !== String(body.txHash).toLowerCase() || !transfer || evidence.network !== String(offer.network)) {
          await db.query("UPDATE orbit.procurement_attempts SET state='failed', tx_hash=$3, failure_class='SETTLEMENT_MISMATCH', evidence=$4, evidence_provenance='UNVERIFIED', updated_at=now() WHERE id=$1 AND order_id=$2", [a.id, id, String(body.txHash).toLowerCase(), JSON.stringify(evidence)]);
          await db.query("UPDATE orbit.procurement_orders SET status='failed', reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
          await releaseReservations(db, actor.org_id, supplierId, day, attemptCost, supplierReserved);
          await audit(db, actor.org_id, "order", id, "settlement_mismatch", actor.id, { attemptId: a.id, txHash: body.txHash, expectedNetwork: offer.network, evidenceNetwork: evidence.network });
          await db.query("COMMIT");
          return send({ error: "settlement transfer does not match expected network/asset/recipient/atomic", attemptId: a.id }, 422);
        }

        const simulated = body.simulated === true;
        const deliveryBody = isObj(body.delivery) ? (body.delivery as Json) : null;
        let acceptance: "acceptable" | "invalid" | "unknown";
        let provenance: Provenance;
        let authoritative: boolean;
        let validation: Json;
        let checks: Json;
        let validatorId: string | null = null;
        let validatorVersion: string | null = null;
        let criteriaVersion: number | null = null;
        let requestDigest: string | null = null;
        let responseDigest: string | null = null;
        let responseStatus: number | null = null;
        let responseContentType: string | null = null;
        let responseSize: number | null = null;
        let latencyMs: number | null = null;
        let excerpt: string | null = null;
        let validationPassed: boolean | null = null;
        const traceId = typeof body.traceId === "string" && body.traceId.length <= 100 ? body.traceId : null;
        const binding = {
          orderId: id, attemptId: a.id, attemptNo: a.attempt_no, orgId: actor.org_id,
          supplierId, offerId: offer.id, capabilityId: offer.capabilityId, method: offer.method, route: offer.route,
          network: offer.network, protocol: offer.protocol,
          criteriaValidatorId: String((criteria as Json)?.validatorId ?? ""),
        };
        const expectedRequestDigest = requestBindingDigest(binding);
        if (hasMaterial) {
          const result = validateResponse(criteria, body.material, expectedRequestDigest);
          provenance = "SERVER_VALIDATED";
          authoritative = !simulated;
          acceptance = result.passed ? "acceptable" : "invalid";
          validationPassed = result.passed;
          validatorId = result.validatorId;
          validatorVersion = result.validatorVersion;
          criteriaVersion = result.criteriaVersion;
          requestDigest = result.requestDigest;
          responseDigest = result.responseDigest || null;
          responseStatus = result.responseStatus;
          responseContentType = result.responseContentType;
          responseSize = result.responseSize;
          latencyMs = result.latencyMs;
          excerpt = result.excerpt;
          checks = { ...result.checks, failures: result.failures, callerDeliverySupplemental: deliveryBody };
          validation = {
            ...result,
            callerDeliverySupplemental: deliveryBody,
            note: "Acceptance resulting from server-executed bounded validator against submitted response material bound to this attempt.",
          };
        } else {
          const delivery = (body.delivery ?? {}) as Json;
          checks = isObj(delivery.checks) ? (delivery.checks as Json) : {};
          const expectedValidator = String((criteria as Json)?.validatorId ?? "");
          const validated = delivery.result === "validated" && checks.passed === true && checks.validatorId === expectedValidator;
          acceptance = validated ? "acceptable" : delivery.result === "unknown" || delivery.result == null ? "unknown" : "invalid";
          provenance = "CALLER_ASSERTED";
          authoritative = false;
          validationPassed = validated;
          validatorId = expectedValidator;
          checks = { ...checks, callerAsserted: true };
          validation = {
            callerAsserted: true,
            note: "Caller-asserted delivery only. Not server-validated and excluded from authoritative supplier performance and savings.",
            claimedValidatorId: checks.validatorId ?? null,
          };
        }

        // Refund verification: confirmed refunds must be backed by a matching
        // on-chain transfer and can never exceed attributable attempt cost.
        let confirmedRefundMicros = "0";
        let refundEvidence: Json | null = null;
        if (body.refund !== undefined) {
          if (!isObj(body.refund)) { await db.query("ROLLBACK"); return send({ error: "refund must be an object" }, 400); }
          const refund = body.refund as Json;
          let amount: string;
          try { amount = assertMicros(String(refund.amountMicros), "refund.amountMicros"); } catch (e) { await db.query("ROLLBACK"); return send({ error: String((e as Error).message) }, 400); }
          if (BigInt(amount) > attemptCost) { await db.query("ROLLBACK"); return send({ error: "refund amount exceeds attributable attempt cost" }, 422); }
          if (refund.confirmed === true) {
            if (BigInt(amount) === 0n) { await db.query("ROLLBACK"); return send({ error: "confirmed refund amount must be positive" }, 422); }
            if (typeof refund.txHash !== "string" || !sigRe.test(refund.txHash) || refund.txHash.toLowerCase() === String(body.txHash).toLowerCase()) {
              await db.query("ROLLBACK");
              return send({ error: "confirmed refund requires a distinct 64-hex Stellar refund transaction hash" }, 422);
            }
            let refundTx: Awaited<ReturnType<typeof retrieve>> = undefined;
            try { refundTx = await retrieve(refund.txHash); } catch { /* handled below */ }
            const expectedAtomic = (BigInt(transfer.atomic) * BigInt(amount)) / attemptCost;
            const refundTransfer = refundTx?.transfers.find(
              (t) => String(t.asset) === String(expected.asset) && String(t.recipient) === String(transfer.payer) && String(t.atomic) === expectedAtomic.toString(),
            );
            if (!refundTx || refundTx.network !== String(offer.network) || !refundTransfer) {
              await db.query("ROLLBACK");
              return send({ error: "confirmed refund could not be independently verified on Stellar (asset/recipient/amount mismatch or not found)", retryable: true }, 422);
            }
            confirmedRefundMicros = amount;
            refundEvidence = { txHash: refund.txHash.toLowerCase(), ledger: refundTx.ledger, status: refundTx.status, transfer: refundTransfer };
          }
          refundEvidence = { ...(refundEvidence ?? {}), claim: { confirmed: refund.confirmed === true, amountMicros: amount, txHash: refund.txHash ?? null }, confirmedRefundMicros };
        }

        const merchantEvidence = await merchantAttestationFor(db, traceId, offer, String(body.txHash), responseDigest, responseSize);
        const merchantAttested = merchantEvidence.attested === true;
        const orderStatus = acceptance === "acceptable" ? "accepted" : acceptance === "invalid" ? "rejected" : "delivery_unknown";
        const attemptState = acceptance === "acceptable" ? "accepted" : acceptance === "invalid" ? "rejected" : "delivery_unknown";
        const outcomeId = randomUUID();
        const outcomeEvidence = {
          txHash: String(body.txHash).toLowerCase(), traceId, ledger: evidence.ledger, closedAt: evidence.closedAt, transfer,
          delivery: deliveryBody, materialSummary: excerpt ? { excerpt, excerptTruncated: validation.excerptTruncated ?? false } : null,
          binding, validator: { id: validatorId, version: validatorVersion, criteriaVersion, passed: validationPassed },
          provenance, authoritative, simulated, refund: refundEvidence, merchantAttestation: merchantEvidence,
        };
        await db.query(
          `INSERT INTO orbit.procurement_outcomes(id,attempt_id,order_id,org_id,acceptance,checks,evidence,simulated,
             validation_provenance,authoritative,validator_id,validator_version,criteria_version,request_digest,response_digest,response_status,response_content_type,response_size,latency_ms,validation,merchant_attested,merchant_evidence,settlement_tx_hash)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
          [outcomeId, a.id, id, actor.org_id, acceptance, JSON.stringify(checks), JSON.stringify(outcomeEvidence), simulated,
           provenance, authoritative, validatorId, validatorVersion, criteriaVersion, requestDigest, responseDigest, responseStatus, responseContentType, responseSize, latencyMs, JSON.stringify(validation), merchantAttested, JSON.stringify(merchantEvidence), txLower],
        );
        await db.query(
          "UPDATE orbit.procurement_attempts SET state=$3, tx_hash=$4, trace_id=$5, delivery_result=$6, failure_class=$7, evidence=$8, evidence_provenance=$9, response_digest=$10, updated_at=now() WHERE id=$1 AND order_id=$2",
          [a.id, id, attemptState, String(body.txHash).toLowerCase(), traceId, String(acceptance === "acceptable" ? "validated" : acceptance === "invalid" ? "invalid" : "unknown"), acceptance === "invalid" ? "DELIVERY_INVALID" : acceptance === "unknown" ? "DELIVERY_UNKNOWN" : null, JSON.stringify(evidence), provenance, responseDigest],
        );
        await db.query(
          "UPDATE orbit.procurement_orders SET status=$3, reserved_micro=GREATEST(0,reserved_micro-$4), spent_micro=spent_micro+$4, updated_at=now() WHERE id=$1 AND org_id=$2",
          [id, actor.org_id, orderStatus, attemptCost.toString()],
        );
        await convertReservationToSpend(db, actor.org_id, supplierId, day, attemptCost, supplierReserved);

        if (!simulated) {
          const idx = acceptance === "acceptable" ? 0 : acceptance === "invalid" ? 1 : acceptance === "unknown" ? 2 : 3;
          const validatedCols = ["n_validated_acceptable", "n_validated_invalid", "n_validated_unknown", "n_validated_settlement_failed"];
          const legacyCols = ["n_acceptable", "n_invalid", "n_unknown", "n_settlement_failed"];
          const col = authoritative ? validatedCols[idx] : legacyCols[idx];
          const refundDelta = authoritative ? confirmedRefundMicros : "0";
          const merchantDelta = merchantAttested ? 1 : 0;
          await db.query(
            `INSERT INTO orbit.procurement_performance(org_id,supplier_id,capability_id,${col},confirmed_refund_micro,n_merchant_attested) VALUES($1,$2,$3,1,$4,$5)
             ON CONFLICT (org_id,supplier_id,capability_id) DO UPDATE SET ${col}=orbit.procurement_performance.${col}+1, confirmed_refund_micro=orbit.procurement_performance.confirmed_refund_micro+$4, n_merchant_attested=orbit.procurement_performance.n_merchant_attested+$5, updated_at=now()`,
            [actor.org_id, supplierId, String(offer.capabilityId), refundDelta, merchantDelta],
          );
        }

        const decision = o.decision_snapshot as ProcurementDecision;
        const base = decision.baselines?.cheapestEligible;
        const savings = computeRealizedSavings({
          orbitCostMicros: attemptCost.toString(),
          orbitAcceptable: acceptance === "acceptable" ? 1 : 0,
          baselineKind: "cheapest_eligible",
          baselineCostMicros: null,
          baselineAcceptable: null,
          notes: ["Baseline outcome is not observed in this record; realized savings remain unclaimable until comparative baseline outcomes with the same evidence provenance are recorded."],
        });
        const projected = projectedSavingsVsBaseline(decision, "cheapest_eligible");
        await db.query(
          "INSERT INTO orbit.procurement_savings(id,order_id,org_id,orbit_cost_micro,orbit_acceptable,baseline_kind,baseline_offer_id,baseline_cost_micro,baseline_acceptable,projected_savings_micro,realized_savings_micro,realized_savings_pct,claimable,details) VALUES($1,$2,$3,$4,$5,'cheapest_eligible',$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (order_id) DO NOTHING",
          [randomUUID(), id, actor.org_id, attemptCost.toString(), acceptance === "acceptable" ? 1 : 0, base?.offerId ?? null, null, null, projected.projectedSavingsMicros, savings.realizedSavingsMicros, savings.realizedSavingsPct, false,
           JSON.stringify({ savings, projected, algorithmVersion: decision.algorithmVersion, decisionId: decision.id, simulated, provenance, authoritative, validator: { id: validatorId, version: validatorVersion, criteriaVersion, passed: validationPassed }, note: "Projected values are estimates, not realized savings." })],
        );
        await audit(db, actor.org_id, "order", id, "attempt_outcome_recorded", actor.id, { attemptId: a.id, outcomeId, acceptance, provenance, authoritative, txHash: body.txHash, simulated, confirmedRefundMicros, merchantAttested, validatorId, validatorVersion, validationPassed });
        let sharedObservation: { shared: boolean; id?: string; evidenceDigest?: string; duplicate?: boolean; reason?: string } | null = null;
        if (body.shareToNetwork === true) {
          if (authoritative && provenance === "SERVER_VALIDATED" && !simulated) {
            sharedObservation = await insertSharedObservation(db, {
              contributorOrg: actor.org_id, contributorPseudonym: contributorPseudonym(actor.org_id, actor.actor),
              sourceOrderId: id, sourceAttemptId: a.id, supplierId, capabilityId: String(offer.capabilityId),
              validatorId: String(validatorId ?? (criteria as Json)?.validatorId ?? ""), validatorVersion: validatorVersion ?? null,
              criteriaHash: criteriaDigest(o.acceptance_criteria_snapshot), network: String(offer.network), protocol: String(offer.protocol),
              priceMicros: attemptCost.toString(), settlementTxHash: txLower, acceptance,
              observedAt: observedIso(evidence.closedAt), requestDigest, responseDigest,
            });
            await audit(db, actor.org_id, "order", id, "shared_observation_attempted", actor.id, { attemptId: a.id, ...sharedObservation });
          } else {
            sharedObservation = { shared: false, reason: "NOT_AUTHORITATIVE_SERVER_VALIDATED_OR_SIMULATED" };
          }
        }
        await db.query("COMMIT");
        return send({
          orderId: id, attemptId: a.id, outcomeId, orderStatus, acceptance, provenance, authoritative, simulated,
          validation: { passed: validationPassed, validatorId, validatorVersion, criteriaVersion, requestDigest, responseDigest, responseStatus, responseContentType, responseSize, latencyMs, excerpt, failures: validation.failures ?? [], checks: validation.checks ?? null },
          merchantAttested, merchantEvidence,
          settlement: { transaction: evidence.transaction, ledger: evidence.ledger, status: evidence.status, closedAt: evidence.closedAt },
          savings, projected, refund: { confirmedRefundMicros }, sharedObservation,
        }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "savings" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      const kind = body.baselineKind;
      if (kind !== "cheapest_eligible" && kind !== "agent402_native") return send({ error: "baselineKind must be cheapest_eligible or agent402_native" }, 400);
      const rawIds = body.baselineOrderIds;
      if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 50) return send({ error: "baselineOrderIds must be 1..50 valid order ids" }, 400);
      const ids: string[] = [];
      for (const x of rawIds) { if (typeof x !== "string" || !uuidRe.test(x)) return send({ error: "baselineOrderIds must be 1..50 valid order ids" }, 400); ids.push(x); }
      if (new Set(ids).size !== ids.length) return send({ error: "baselineOrderIds must be unique" }, 400);
      if (ids.includes(id)) return send({ error: "order cannot be its own baseline" }, 400);
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
        const o = oRes.rows[0];
        const decision = o.decision_snapshot as ProcurementDecision;
        const baseline = kind === "cheapest_eligible" ? decision.baselines.cheapestEligible : decision.baselines.agent402Native;
        const baselineOfferId = baseline?.offerId;
        if (!baselineOfferId) { await db.query("ROLLBACK"); return send({ error: "decision has no eligible baseline for this kind" }, 409); }
        const savRes = await db.query("SELECT * FROM orbit.procurement_savings WHERE order_id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!savRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "savings record not created yet; order has no finalized outcome" }, 409); }
        const targetOut = await db.query("SELECT acceptance, authoritative, simulated, validation_provenance FROM orbit.procurement_outcomes WHERE order_id=$1 AND org_id=$2", [id, actor.org_id]);
        if (!targetOut.rows.length || !targetOut.rows.every((r) => r.authoritative === true && r.simulated === false && r.validation_provenance === "SERVER_VALIDATED")) {
          await db.query("ROLLBACK");
          return send({ error: "realized savings require a server-validated, non-simulated outcome with authoritative provenance" }, 409);
        }
        const bRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE org_id=$1 AND id = ANY($2::uuid[])", [actor.org_id, ids]);
        if (bRes.rows.length !== ids.length) { await db.query("ROLLBACK"); return send({ error: "one or more baseline orders not found in organization" }, 404); }
        let baselineCost = 0n;
        let baselineAcceptable = 0;
        for (const row of bRes.rows) {
          const snap = row.offer_snapshot as Json;
          if (String(snap.supplierId) !== String(baseline?.supplierId) || String(snap.capabilityId) !== String(decision.capabilityId)) {
            await db.query("ROLLBACK");
            return send({ error: "baseline order supplier/capability does not match the recorded baseline arm", baselineOfferId, baselineSupplierId: baseline?.supplierId ?? null, orderId: row.id }, 409);
          }
          if (BigInt(String(snap.priceMicros)) + BigInt(String(snap.feesMicros ?? "0")) > BigInt(String(baseline!.attemptCostMicros ?? "0"))) {
            await db.query("ROLLBACK");
            return send({ error: "baseline order unit cost exceeds the recorded baseline arm cost", orderId: row.id }, 409);
          }
          if (!["accepted", "rejected", "delivery_unknown", "failed"].includes(String(row.status))) { await db.query("ROLLBACK"); return send({ error: `baseline order ${row.id} has no finalized outcome (status ${row.status})` }, 409); }
          const bOut = await db.query("SELECT acceptance, authoritative, simulated, validation_provenance FROM orbit.procurement_outcomes WHERE order_id=$1 AND org_id=$2", [row.id, actor.org_id]);
          if (!bOut.rows.length || !bOut.rows.every((r) => r.authoritative === true && r.simulated === false && r.validation_provenance === "SERVER_VALIDATED")) {
            await db.query("ROLLBACK");
            return send({ error: `baseline order ${row.id} lacks server-validated authoritative outcome evidence` }, 409);
          }
          baselineCost += BigInt(String(row.spent_micro));
          if (bOut.rows.some((r) => r.acceptance === "acceptable")) baselineAcceptable++;
        }
        if (baselineCost <= 0n) { await db.query("ROLLBACK"); return send({ error: "baseline orders have no verified spend" }, 409); }
        const outRes = await db.query("SELECT acceptance FROM orbit.procurement_outcomes WHERE order_id=$1 AND org_id=$2 AND authoritative=true AND simulated=false", [id, actor.org_id]);
        const orbitAcceptable = outRes.rows.filter((r) => r.acceptance === "acceptable").length;
        const orbitCost = BigInt(String(o.spent_micro));
        const realized = computeRealizedSavings({
          orbitCostMicros: orbitCost.toString(), orbitAcceptable, baselineKind: kind,
          baselineCostMicros: baselineCost.toString(), baselineAcceptable,
          notes: ["Baseline aggregate derived from finalized, server-validated, non-simulated baseline orders selected by caller."],
        });
        await db.query(
          "UPDATE orbit.procurement_savings SET baseline_kind=$3, baseline_offer_id=$4, baseline_cost_micro=$5, baseline_acceptable=$6, realized_savings_micro=$7, realized_savings_pct=$8, claimable=$9, details = details || $10::jsonb WHERE order_id=$1 AND org_id=$2",
          [id, actor.org_id, kind, baselineOfferId, baselineCost.toString(), baselineAcceptable, realized.realizedSavingsMicros, realized.realizedSavingsPct, realized.claimable,
           JSON.stringify({ realized, baselineOrderIds: ids, updatedAt: new Date().toISOString(), provenance: "SERVER_VALIDATED" })],
        );
        await audit(db, actor.org_id, "order", id, "baseline_outcome_observed", actor.id, { baselineKind: kind, baselineOfferId, baselineOrderIds: ids, baselineCostMicros: baselineCost.toString(), baselineAcceptable, realized });
        await db.query("COMMIT");
        return send({ orderId: id, baselineKind: kind, baselineOfferId, baselineCostMicros: baselineCost.toString(), baselineAcceptable, realized });
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    // ---------------- intelligence revocation & Soroban verification (Phase B/C) ----------------
    if (resource === "intelligence" && id === "revoke" && !action && req.method === "POST") {
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      const obsId = typeof body.observationId === "string" && uuidRe.test(body.observationId) ? body.observationId : null;
      const digestParam = typeof body.evidenceDigest === "string" && sigRe.test(body.evidenceDigest) ? body.evidenceDigest.toLowerCase() : null;
      if (!obsId && !digestParam) return send({ error: "observationId or evidenceDigest required" }, 400);
      const res = obsId
        ? await pool!.query("UPDATE orbit.procurement_shared_observations SET revoked_at=now() WHERE id=$1 AND contributor_org=$2 AND revoked_at IS NULL RETURNING id, evidence_digest, revoked_at", [obsId, actor.org_id])
        : await pool!.query("UPDATE orbit.procurement_shared_observations SET revoked_at=now() WHERE evidence_digest=$1 AND contributor_org=$2 AND revoked_at IS NULL RETURNING id, evidence_digest, revoked_at", [digestParam, actor.org_id]);
      if (!res.rows.length) return send({ error: "active shared observation not found for organization" }, 404);
      await audit(pool!, actor.org_id, "shared_observation", String(res.rows[0].id), "shared_observation_revoked", actor.id, { reason: String(body.reason ?? "contributor_revoked") });
      return send({ revoked: true, id: res.rows[0].id, evidenceDigest: res.rows[0].evidence_digest, revokedAt: res.rows[0].revoked_at });
    }

    if (resource === "intelligence" && id === "verify" && !action && req.method === "GET") {
      const commitment = url.searchParams.get("commitment")?.trim().toLowerCase() ?? "";
      const contractId = url.searchParams.get("contractId")?.trim() || process.env.ORBIT_REGISTRY_CONTRACT_ID || "";
      if (!sigRe.test(commitment)) return send({ error: "commitment must be 64 hex chars" }, 400);
      if (!contractId) return send({ error: "contractId query parameter or ORBIT_REGISTRY_CONTRACT_ID env required" }, 400);
      try {
        const status = await verifyEvidenceCommitment({ contractId, commitmentHex: commitment });
        return send({ verified: status.exists && status.active, status });
      } catch (e) {
        return send({ error: `Soroban registry verification unavailable: ${(e as Error).message}` }, 503);
      }
    }

    // ---------------- collective purchasing intelligence ----------------
    if (resource === "intelligence" && id === "contribute" && !action && req.method === "POST") {
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      if (typeof body.orderId !== "string" || !uuidRe.test(body.orderId) || typeof body.attemptId !== "string" || !uuidRe.test(body.attemptId)) return send({ error: "orderId and attemptId (UUID) required" }, 400);
      const res = await pool!.query(
        `SELECT o.id AS order_id, o.org_id, o.offer_snapshot, o.acceptance_criteria_snapshot, a.id AS attempt_id, a.amount_micro,
                out.acceptance, out.validation_provenance, out.authoritative, out.simulated, out.validator_id, out.validator_version,
                out.request_digest, out.response_digest, out.settlement_tx_hash, out.evidence, out.created_at AS outcome_created_at
         FROM orbit.procurement_orders o
         JOIN orbit.procurement_outcomes out ON out.order_id=o.id
         JOIN orbit.procurement_attempts a ON a.id=out.attempt_id
         WHERE o.id=$1 AND o.org_id=$2 AND a.id=$3 LIMIT 1`,
        [body.orderId, actor.org_id, body.attemptId],
      );
      if (!res.rows.length) return send({ error: "order outcome not found in organization" }, 404);
      const row = res.rows[0] as Json;
      if (row.authoritative !== true || row.validation_provenance !== "SERVER_VALIDATED" || row.simulated !== false) {
        return send({ error: "only authoritative server-validated non-simulated outcomes may be shared", provenance: row.validation_provenance, authoritative: row.authoritative, simulated: row.simulated }, 409);
      }
      if (!row.settlement_tx_hash || !["acceptable", "invalid", "unknown"].includes(String(row.acceptance))) return send({ error: "outcome lacks verified settlement or valid acceptance" }, 409);
      const offer = row.offer_snapshot as Json;
      const criteria = row.acceptance_criteria_snapshot as Json;
      const evidenceObj = isObj(row.evidence) ? row.evidence : {};
      const shared = await insertSharedObservation(pool!, {
        contributorOrg: actor.org_id, contributorPseudonym: contributorPseudonym(actor.org_id, actor.actor),
        sourceOrderId: String(row.order_id), sourceAttemptId: String(row.attempt_id), supplierId: String(offer.supplierId),
        capabilityId: String(offer.capabilityId), validatorId: String(row.validator_id ?? criteria.validatorId ?? ""), validatorVersion: row.validator_version == null ? null : String(row.validator_version),
        criteriaHash: criteriaDigest(criteria), network: String(offer.network), protocol: String(offer.protocol),
        priceMicros: String(row.amount_micro), settlementTxHash: String(row.settlement_tx_hash), acceptance: String(row.acceptance) as "acceptable" | "invalid" | "unknown",
        observedAt: observedIso(evidenceObj.closedAt ?? row.outcome_created_at), requestDigest: row.request_digest == null ? null : String(row.request_digest), responseDigest: row.response_digest == null ? null : String(row.response_digest),
      });
      await audit(pool!, actor.org_id, "shared_observation", shared.id ?? String(body.orderId), shared.shared ? "shared_observation_contributed" : "shared_observation_duplicate", actor.id, { orderId: body.orderId, attemptId: body.attemptId, result: shared });
      if (!shared.shared) return send({ error: "DUPLICATE_EVIDENCE: this settlement/evidence is already in shared intelligence", duplicate: true, existingId: shared.id ?? null }, 409);
      return send({ shared: true, id: shared.id, evidenceDigest: shared.evidenceDigest, scope: "network", trustModel: "Authenticated contributor; server-verified settlement + server-validated delivery; not Sybil-resistant." }, 201);
    }

    if (resource === "intelligence" && !id && req.method === "GET") {
      const capability = url.searchParams.get("capability");
      const validatorId = url.searchParams.get("validatorId");
      const criteriaHashParam = url.searchParams.get("criteriaHash");
      const maxAgeSeconds = Math.min(2_592_000, Math.max(60, Math.trunc(Number(url.searchParams.get("maxAgeSeconds") ?? 86_400))));
      const cutoffIso = new Date(Date.now() - maxAgeSeconds * 1000).toISOString();
      const where: string[] = ["observed_at >= $1"];
      const params: unknown[] = [cutoffIso];
      if (capability) { params.push(capability); where.push(`capability_id=$${params.length}`); }
      if (validatorId) { params.push(validatorId); where.push(`validator_id=$${params.length}`); }
      if (criteriaHashParam) { params.push(criteriaHashParam); where.push(`criteria_hash=$${params.length}`); }
      const rows = (await pool!.query(`SELECT * FROM orbit.procurement_shared_observations WHERE ${where.join(" AND ")} ORDER BY observed_at DESC LIMIT 500`, params)).rows as Json[];
      const staleWhere = where.map((w) => w.replace("observed_at >= $1", "observed_at < $1"));
      const staleRes = await pool!.query(`SELECT COUNT(*)::int AS n FROM orbit.procurement_shared_observations WHERE ${staleWhere.join(" AND ")}`, params);
      const agg = new Map<string, { supplierId: string; capabilityId: string; validatorId: string; criteriaHash: string; network: string; protocol: string; nAcceptable: number; nInvalid: number; nUnknown: number; contributors: Set<string>; observations: number; newestObservedAt: string; oldestObservedAt: string }>();
      for (const r of rows) {
        const key = `${String(r.supplier_id)}|${String(r.capability_id)}|${String(r.validator_id)}|${String(r.criteria_hash)}|${String(r.network)}|${String(r.protocol)}`;
        const a = agg.get(key) ?? { supplierId: String(r.supplier_id), capabilityId: String(r.capability_id), validatorId: String(r.validator_id), criteriaHash: String(r.criteria_hash), network: String(r.network), protocol: String(r.protocol), nAcceptable: 0, nInvalid: 0, nUnknown: 0, contributors: new Set<string>(), observations: 0, newestObservedAt: String(r.observed_at), oldestObservedAt: String(r.observed_at) };
        if (r.acceptance === "acceptable") a.nAcceptable++; else if (r.acceptance === "invalid") a.nInvalid++; else a.nUnknown++;
        a.contributors.add(String(r.contributor_pseudonym)); a.observations++;
        const obs = observedIso(r.observed_at);
        if (obs > a.newestObservedAt) a.newestObservedAt = obs;
        if (obs < a.oldestObservedAt) a.oldestObservedAt = obs;
        agg.set(key, a);
      }
      return send({
        scope: "network opt-in shared observations (metadata/digests/verdicts only; no response bodies, secrets or customer data)",
        filters: { capability, validatorId, criteriaHash: criteriaHashParam, maxAgeSeconds },
        trustModel: { contributors: "authenticated operator-provisioned organizations/actors, pseudonymous in output", verification: "server-verified Stellar settlement + server-validated delivery against frozen acceptance criteria; authoritative, non-simulated", sybilResistance: "NOT Sybil-resistant; pseudonyms do not prove independent economic actors", digestMeaning: "SHA-256 evidence digest establishes integrity and deduplication within this service, not truth of underlying observation or supplier origin" },
        summary: [...agg.values()].map((a) => ({ ...a, contributors: a.contributors.size })),
        observations: rows.map((r) => ({
          id: r.id, contributorPseudonym: r.contributor_pseudonym, supplierId: r.supplier_id, capabilityId: r.capability_id,
          validatorId: r.validator_id, validatorVersion: r.validator_version, criteriaHash: r.criteria_hash,
          network: r.network, protocol: r.protocol, priceMicros: String(r.price_micro), settlementTxHash: r.settlement_tx_hash,
          acceptance: r.acceptance, provenance: r.provenance, authoritative: r.authoritative, simulated: r.simulated,
          observedAt: observedIso(r.observed_at), ageSeconds: Math.max(0, Math.round((Date.now() - Date.parse(observedIso(r.observed_at))) / 1000)),
          requestDigest: r.request_digest, responseDigest: r.response_digest, evidenceDigest: r.evidence_digest, shareScope: r.share_scope,
        })),
        staleExcludedCount: Number(staleRes.rows[0]?.n ?? 0),
        stalePolicy: { maxAgeSeconds, cutoffIso },
      });
    }

    // ---------------- suppliers / savings / overview ----------------
    if (resource === "suppliers" && id && action === "performance" && req.method === "GET") {
      const cap = url.searchParams.get("capability");
      const res = cap
        ? await pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 AND supplier_id=$2 AND capability_id=$3", [actor.org_id, id, cap])
        : await pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 AND supplier_id=$2 ORDER BY capability_id", [actor.org_id, id]);
      return send({ performance: res.rows });
    }
    if (resource === "suppliers" && !id && req.method === "GET") {
      const res = await pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 ORDER BY capability_id, supplier_id", [actor.org_id]);
      return send({ performance: res.rows });
    }
    if (resource === "savings" && !id && req.method === "GET") {
      const res = await pool!.query("SELECT * FROM orbit.procurement_savings WHERE org_id=$1 ORDER BY created_at DESC LIMIT 200", [actor.org_id]);
      return send({ savings: res.rows });
    }
    if (resource === "overview" && !id && req.method === "GET") {
      const [reqs, orders, perf, savings] = await Promise.all([
        pool!.query("SELECT id,capability_id,status,budget_micro,decision_id,created_at FROM orbit.procurement_requisitions WHERE org_id=$1 ORDER BY created_at DESC LIMIT 20", [actor.org_id]),
        pool!.query("SELECT id,requisition_id,status,authorized_cap_micro,spent_micro,created_at FROM orbit.procurement_orders WHERE org_id=$1 ORDER BY created_at DESC LIMIT 20", [actor.org_id]),
        pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 ORDER BY updated_at DESC LIMIT 20", [actor.org_id]),
        pool!.query("SELECT * FROM orbit.procurement_savings WHERE org_id=$1 ORDER BY created_at DESC LIMIT 20", [actor.org_id]),
      ]);
      return send({ requisitions: reqs.rows, orders: orders.rows, performance: perf.rows, savings: savings.rows, algorithmVersion: ALGORITHM_VERSION, criteriaVersion: CRITERIA_VERSION });
    }
    if (resource === "offers" && !id && req.method === "GET") {
      const cap = url.searchParams.get("capability");
      const res = cap
        ? await pool!.query("SELECT * FROM orbit.procurement_offers WHERE active=true AND capability_id=$1 ORDER BY id", [cap])
        : await pool!.query("SELECT * FROM orbit.procurement_offers WHERE active=true ORDER BY capability_id, id");
      return send({ offers: res.rows.map(dbOffer) });
    }
    return send({ error: "unknown route" }, 404);
  } catch (e) {
    if ((e as Error).name === "OrbitTransitionError") return send({ error: (e as Error).message }, 409);
    console.error("[orbit-procurement-error]", e);
    return send({ error: "procurement service error", detail: process.env.NODE_ENV === "development" ? String((e as Error).message) : undefined }, 503);
  }
}

export const GET = handle;
export const POST = handle;
