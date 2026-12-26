import pg from "pg";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { retrieve } from "../../../../verify.ts";
import {
  evaluateOffers,
  assertTransition,
  usdToMicros,
  assertMicros,
  computeRealizedSavings,
  projectedSavingsVsBaseline,
  formatMicrosUsd,
  ALGORITHM_VERSION,
  type PurchaseRequisition,
  type SupplierOffer,
  type SupplierPerformance,
  type ProcurementDecision,
  type ProcurementPolicy,
  type Micros,
} from "../../../orbit-lib/engine.ts";
import { discoverAgent402 } from "../../../orbit-lib/agent402.ts";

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
function send(value: unknown, status = 200) {
  return Response.json(value as never, { status, headers: NO_STORE });
}
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sigRe = /^[0-9a-f]{64}$/i;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

type Actor = { id: string; org_id: string; actor: string; role: string };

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
    explorationCapMicros: raw.explorationCapUsd != null ? usdToMicros(String(raw.explorationCapUsd)) : undefined,
    dailyBudgetMicros: raw.dailyBudgetUsd != null ? usdToMicros(String(raw.dailyBudgetUsd)) : undefined,
  };
  return policy;
}

function parseRequisition(body: Json, actor: Actor) {
  if (typeof body.capabilityId !== "string" || !body.capabilityId.trim()) throw Error("capabilityId required");
  if (!isObj(body.taskSpec)) throw Error("taskSpec object required");
  if (!isObj(body.acceptanceCriteria) || typeof (body.acceptanceCriteria as Json).validatorId !== "string") throw Error("acceptanceCriteria.validatorId required");
  const budgetMicros = body.budgetMicros != null ? assertMicros(body.budgetMicros, "budgetMicros") : usdToMicros(String(body.budgetUsd ?? ""));
  if (BigInt(budgetMicros) <= 0n) throw Error("budget must be positive");
  const maxAttempts = Number(body.maxAttempts ?? 2);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw Error("maxAttempts must be 1..10");
  const policy = parsePolicy(body.policy);
  return {
    id: typeof body.id === "string" && uuidRe.test(body.id) ? body.id : randomUUID(),
    orgId: actor.org_id,
    createdBy: actor.id,
    capabilityId: String(body.capabilityId).trim().slice(0, 120),
    taskSpec: body.taskSpec as Json,
    acceptanceCriteria: body.acceptanceCriteria as unknown as PurchaseRequisition["acceptanceCriteria"],
    budgetMicros,
    maxAttempts,
    policy,
  } as PurchaseRequisition;
}

async function handle(req: Request) {
  const url = new URL(req.url);
  const parts = url.pathname.split("/").slice(3).filter(Boolean); // after /api/procurement
  const [resource, id, action] = parts;
  const authz = await auth(req);
  if ("error" in authz) return authz.error;
  const actor = authz.actor;
  try {
    if (resource === "whoami" && req.method === "GET") return send({ actor: { id: actor.id, orgId: actor.org_id, actor: actor.actor, role: actor.role } });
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
          await audit(db, r.orgId, "requisition", r.id, "requisition_created", actor.id, { capabilityId: r.capabilityId, budgetMicros: r.budgetMicros });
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
      try { body = (await req.json()) as Json; } catch {}
      const reqRes = await pool!.query("SELECT * FROM orbit.procurement_requisitions WHERE id=$1 AND org_id=$2", [id, actor.org_id]);
      if (!reqRes.rows.length) return send({ error: "requisition not found" }, 404);
      const row = reqRes.rows[0];
      const status = String(row.status);
      if (!["draft", "decided", "deciding"].includes(status)) return send({ error: `cannot decide requisition in status ${status}` }, 409);
      if (status === "draft" || status === "decided") await assertTransitionAsync(pool!, "requisition", status, "deciding", row.id, actor.org_id);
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
          network, top: 10,
        });
        // Agent402 offers keep their provider metadata; protocol/network are
        // unknown unless returned by the provider and are filtered by policy.
        offers = [...offers, ...d.offers];
        discovery = {
          routeStatus: d.provenance.routeStatus, findStatus: d.provenance.findStatus,
          retrievedAt: d.provenance.retrievedAt, cacheHit: d.provenance.cacheHit,
          staleFallback: d.provenance.staleFallback, warnings: d.provenance.warnings,
          offersFound: d.offers.length, findTools: d.findTools.length,
          rawRouteRows: d.provenance.rawRouteRows,
        };
      }
      const perfRes = await pool!.query("SELECT * FROM orbit.procurement_performance WHERE org_id=$1 AND capability_id=$2", [actor.org_id, reqObj.capabilityId]);
      const performance: SupplierPerformance[] = perfRes.rows.map((p) => ({
        supplierId: p.supplier_id, capabilityId: p.capability_id, nAcceptable: p.n_acceptable,
        nInvalid: p.n_invalid, nUnknown: p.n_unknown, nSettlementFailed: p.n_settlement_failed,
        confirmedRefundMicros: String(p.confirmed_refund_micro), updatedAt: p.updated_at?.toISOString?.() ?? undefined,
      }));
      const decision = evaluateOffers({ requisition: reqObj, offers, performance });
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        await db.query(
          "UPDATE orbit.procurement_requisitions SET status='decided', decision=$3, decision_hash=$4, decision_id=$5, updated_at=now() WHERE id=$1 AND org_id=$2",
          [id, actor.org_id, JSON.stringify(decision), decision.inputsHash, decision.id],
        );
        await audit(db, actor.org_id, "requisition", id, "decision_recorded", actor.id, { decisionId: decision.id, inputsHash: decision.inputsHash, discovery });
        await db.query("COMMIT");
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
      return send({ decision, discovery });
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
      const cap = attemptCost * BigInt(maxAttempts) < requisitionBudget ? attemptCost * BigInt(maxAttempts) : requisitionBudget;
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
          [orderId, id, actor.org_id, actor.id, JSON.stringify(cand.rawOffer), JSON.stringify(decision), JSON.stringify(policy), JSON.stringify(decision.acceptanceCriteriaSnapshot), cap.toString(), maxAttempts, status, approvalRequired, idem],
        );
        await audit(db, actor.org_id, "order", orderId, "order_created", actor.id, { requisitionId: id, offerId: cand.offerId, approvalRequired, capMicros: cap.toString(), attemptCostMicros: cand.attemptCostMicros });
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
        assertTransition("order", o.status, "authorized");
        const token = randomBytes(32).toString("base64url");
        const approvalId = randomUUID();
        const expiresAt = new Date(Date.now() + 10 * 60_000);
        await db.query(
          "INSERT INTO orbit.procurement_approvals(id,order_id,org_id,approver_id,scope,token_digest,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [approvalId, id, actor.org_id, actor.id, JSON.stringify({ orderId: id, maxMicros: String(o.authorized_cap_micro), offerId: o.offer_snapshot.offerId ?? o.offer_snapshot.id }), digest(token), expiresAt],
        );
        await db.query("UPDATE orbit.procurement_orders SET status='authorized', approval_id=$3, updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, approvalId]);
        await audit(db, actor.org_id, "order", id, "order_approved", actor.id, { approvalId, approverActor: actor.actor, expiresAt: expiresAt.toISOString() });
        await db.query("COMMIT");
        return send({ orderId: id, approvalId, approvalToken: token, expiresAt: expiresAt.toISOString() });
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "execute" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json = {};
      try { body = (await req.json()) as Json; } catch {}
      const db = await pool!.connect();
      try {
        await db.query("BEGIN");
        const oRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE id=$1 AND org_id=$2 FOR UPDATE", [id, actor.org_id]);
        if (!oRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "order not found" }, 404); }
        const o = oRes.rows[0];
        if (o.status !== "authorized") { await db.query("ROLLBACK"); return send({ error: `order not authorized (status ${o.status})` }, 409); }
        assertTransition("order", o.status, "executing");
        if (o.approval_id) {
          const token = typeof body.approvalToken === "string" ? body.approvalToken : "";
          const aRes = await db.query("SELECT * FROM orbit.procurement_approvals WHERE id=$1 AND order_id=$2 AND org_id=$3 FOR UPDATE", [o.approval_id, id, actor.org_id]);
          if (!aRes.rows.length) { await db.query("ROLLBACK"); return send({ error: "approval missing" }, 403); }
          const a = aRes.rows[0];
          if (a.revoked_at) { await db.query("ROLLBACK"); return send({ error: "approval revoked" }, 403); }
          if (a.used_at) { await db.query("ROLLBACK"); return send({ error: "approval already used" }, 409); }
          if (new Date(a.expires_at).getTime() <= Date.now()) { await db.query("ROLLBACK"); return send({ error: "approval expired" }, 403); }
          if (!token || digest(token) !== a.token_digest) { await db.query("ROLLBACK"); return send({ error: "invalid approval token" }, 403); }
          if (BigInt(a.scope.maxMicros) < BigInt(o.authorized_cap_micro)) { await db.query("ROLLBACK"); return send({ error: "approval scope insufficient" }, 403); }
          await db.query("UPDATE orbit.procurement_approvals SET used_at=now() WHERE id=$1", [a.id]);
        }
        const offer = o.offer_snapshot as Json;
        const attemptCost = BigInt(String(offer.priceMicros)) + BigInt(String(offer.feesMicros ?? "0"));
        if (attemptCost > BigInt(o.authorized_cap_micro)) { await db.query("ROLLBACK"); return send({ error: "attempt cost exceeds authorized cap" }, 409); }
        const maxAttempts = Number(o.max_attempts);
        const cnt = await db.query("SELECT COALESCE(MAX(attempt_no),0)::int AS n FROM orbit.procurement_attempts WHERE order_id=$1", [id]);
        const nextNo = Number(cnt.rows[0].n) + 1;
        if (nextNo > maxAttempts) { await db.query("ROLLBACK"); return send({ error: "max attempts reached" }, 409); }
        // Atomic daily budget reservation.
        const day = new Date().toISOString().slice(0, 10);
        const limit = BigInt(o.policy_snapshot.dailyBudgetMicros ?? o.authorized_cap_micro);
        await db.query(
          "INSERT INTO orbit.procurement_budgets(org_id,day,limit_micro) VALUES($1,$2,$3) ON CONFLICT (org_id,day) DO UPDATE SET limit_micro=GREATEST(orbit.procurement_budgets.limit_micro, EXCLUDED.limit_micro)",
          [actor.org_id, day, limit.toString()],
        );
        const bud = await db.query(
          "UPDATE orbit.procurement_budgets SET reserved_micro=reserved_micro+$3, updated_at=now() WHERE org_id=$1 AND day=$2 AND reserved_micro+spent_micro+$3 <= limit_micro RETURNING *",
          [actor.org_id, day, attemptCost.toString()],
        );
        if (!bud.rows.length) { await db.query("ROLLBACK"); return send({ error: "daily budget exceeded" }, 409); }
        const attemptId = randomUUID();
        await db.query(
          "INSERT INTO orbit.procurement_attempts(id,order_id,org_id,attempt_no,state,protocol,network,amount_micro) VALUES($1,$2,$3,$4,'executing',$5,$6,$7)",
          [attemptId, id, actor.org_id, nextNo, String(offer.protocol), String(offer.network), attemptCost.toString()],
        );
        await db.query("UPDATE orbit.procurement_orders SET status='executing', reserved_micro=reserved_micro+$3, updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
        await audit(db, actor.org_id, "order", id, "execution_authorized", actor.id, { attemptId, attemptNo: nextNo, attemptCostMicros: attemptCost.toString() });
        await db.query("COMMIT");
        return send({ orderId: id, attemptId, attemptNo: nextNo, status: "executing", reservedMicros: attemptCost.toString() }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "attempts" && req.method === "POST") {
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      if (typeof body.attemptId !== "string" || !uuidRe.test(body.attemptId)) return send({ error: "attemptId required" }, 400);
      if (typeof body.txHash !== "string" || !sigRe.test(body.txHash)) return send({ error: "txHash must be 64 hex characters" }, 400);
      if (!isObj(body.delivery)) return send({ error: "delivery object required" }, 400);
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
          // idempotent replay if same tx already recorded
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
        const meta = (offer.metadata && typeof offer.metadata === "object" ? offer.metadata : {}) as Json;
        const expected = (body.expectedSettlement && typeof body.expectedSettlement === "object" ? body.expectedSettlement : meta.expectedSettlement) as Json | undefined;
        if (!expected || !expected.asset || !expected.recipient || !expected.atomic) {
          await db.query("ROLLBACK");
          return send({ error: "offer lacks expected Stellar settlement terms (asset, recipient, atomic); cannot independently verify" }, 422);
        }
        let evidence: Awaited<ReturnType<typeof retrieve>> = undefined;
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
        if (String(evidence.transaction).toLowerCase() !== String(body.txHash).toLowerCase() || !transfer) {
          await db.query("UPDATE orbit.procurement_attempts SET state='failed', tx_hash=$3, failure_class='SETTLEMENT_MISMATCH', evidence=$4, updated_at=now() WHERE id=$1 AND order_id=$2", [a.id, id, String(body.txHash).toLowerCase(), JSON.stringify(evidence)]);
          await db.query("UPDATE orbit.procurement_orders SET status='failed', reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE id=$1 AND org_id=$2", [id, actor.org_id, attemptCost.toString()]);
          const day = new Date().toISOString().slice(0, 10);
          await db.query("UPDATE orbit.procurement_budgets SET reserved_micro=GREATEST(0,reserved_micro-$3), updated_at=now() WHERE org_id=$1 AND day=$2", [actor.org_id, day, attemptCost.toString()]);
          await audit(db, actor.org_id, "order", id, "settlement_mismatch", actor.id, { attemptId: a.id, txHash: body.txHash });
          await db.query("COMMIT");
          return send({ error: "settlement transfer does not match expected asset/recipient/atomic", attemptId: a.id }, 422);
        }
        const delivery = body.delivery as Json;
        const checks = isObj(delivery.checks) ? (delivery.checks as Json) : {};
        const validatorId = o.acceptance_criteria_snapshot?.validatorId;
        const validated = delivery.result === "validated" && checks.passed === true && checks.validatorId === validatorId;
        // Settlement is independently verified above, so a delivery failure is a
        // delivery rejection, not a settlement failure.
        const acceptance = validated
          ? "acceptable"
          : delivery.result === "unknown" || delivery.result == null
            ? "unknown"
            : "invalid";
        const orderStatus = acceptance === "acceptable" ? "accepted" : acceptance === "invalid" ? "rejected" : "delivery_unknown";
        const refund = isObj(body.refund) ? (body.refund as Json) : null;
        const confirmedRefundMicros = refund?.confirmed === true && refund?.amountMicros != null ? assertMicros(String(refund.amountMicros), "refund.amountMicros") : "0";
        const simulated = body.simulated === true;
        const outcomeId = randomUUID();
        await db.query(
          "INSERT INTO orbit.procurement_outcomes(id,attempt_id,order_id,org_id,acceptance,checks,evidence,simulated) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [outcomeId, a.id, id, actor.org_id, acceptance, JSON.stringify(checks), JSON.stringify({ txHash: body.txHash, traceId: body.traceId ?? null, ledger: evidence.ledger, closedAt: evidence.closedAt, transfer, delivery }), simulated],
        );
        await db.query(
          "UPDATE orbit.procurement_attempts SET state=$3, tx_hash=$4, trace_id=$5, delivery_result=$6, failure_class=$7, evidence=$8, updated_at=now() WHERE id=$1 AND order_id=$2",
          [a.id, id, orderStatus === "accepted" ? "accepted" : orderStatus === "rejected" ? "rejected" : orderStatus === "delivery_unknown" ? "delivery_unknown" : "failed", String(body.txHash).toLowerCase(), body.traceId == null ? null : String(body.traceId), String(delivery.result ?? "unknown"), acceptance === "invalid" ? "DELIVERY_INVALID" : acceptance === "unknown" ? "DELIVERY_UNKNOWN" : null, JSON.stringify(evidence)],
        );
        await db.query(
          "UPDATE orbit.procurement_orders SET status=$3, reserved_micro=GREATEST(0,reserved_micro-$4), spent_micro=spent_micro+$4, updated_at=now() WHERE id=$1 AND org_id=$2",
          [id, actor.org_id, orderStatus, attemptCost.toString()],
        );
        const day = new Date().toISOString().slice(0, 10);
        await db.query(
          "UPDATE orbit.procurement_budgets SET reserved_micro=GREATEST(0,reserved_micro-$3), spent_micro=spent_micro+$3, updated_at=now() WHERE org_id=$1 AND day=$2",
          [actor.org_id, day, attemptCost.toString()],
        );
        // Supplier performance upsert (capability-specific, org-scoped, idempotent via unique outcome).
        const col = acceptance === "acceptable" ? "n_acceptable" : acceptance === "invalid" ? "n_invalid" : acceptance === "unknown" ? "n_unknown" : "n_settlement_failed";
        await db.query(
          `INSERT INTO orbit.procurement_performance(org_id,supplier_id,capability_id,${col},confirmed_refund_micro) VALUES($1,$2,$3,1,$4)
           ON CONFLICT (org_id,supplier_id,capability_id) DO UPDATE SET ${col}=orbit.procurement_performance.${col}+1, confirmed_refund_micro=orbit.procurement_performance.confirmed_refund_micro+$4, updated_at=now()`,
          [actor.org_id, String(offer.supplierId), String(offer.capabilityId), confirmedRefundMicros],
        );
        // Savings record from decision baselines (realized baseline unobserved unless recorded elsewhere).
        const decision = o.decision_snapshot as ProcurementDecision;
        const base = decision.baselines?.cheapestEligible;
        const savings = computeRealizedSavings({
          orbitCostMicros: attemptCost.toString(),
          orbitAcceptable: acceptance === "acceptable" ? 1 : 0,
          baselineKind: "cheapest_eligible",
          baselineCostMicros: null,
          baselineAcceptable: null,
          notes: ["Baseline A/B outcomes are not observed in this order record; realized savings remain unclaimable until comparative baseline outcomes execute."],
        });
        const projected = projectedSavingsVsBaseline(decision, "cheapest_eligible");
        await db.query(
          "INSERT INTO orbit.procurement_savings(id,order_id,org_id,orbit_cost_micro,orbit_acceptable,baseline_kind,baseline_offer_id,baseline_cost_micro,baseline_acceptable,projected_savings_micro,realized_savings_micro,realized_savings_pct,claimable,details) VALUES($1,$2,$3,$4,$5,'cheapest_eligible',$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (order_id) DO NOTHING",
          [randomUUID(), id, actor.org_id, attemptCost.toString(), acceptance === "acceptable" ? 1 : 0, base?.offerId ?? null, null, null, projected.projectedSavingsMicros, savings.realizedSavingsMicros, savings.realizedSavingsPct, savings.claimable, JSON.stringify({ savings, projected, algorithmVersion: decision.algorithmVersion, decisionId: decision.id, simulated })],
        );
        await audit(db, actor.org_id, "order", id, "attempt_outcome_recorded", actor.id, { attemptId: a.id, outcomeId, acceptance, txHash: body.txHash, simulated, confirmedRefundMicros });
        await db.query("COMMIT");
        return send({ orderId: id, attemptId: a.id, outcomeId, orderStatus, acceptance, settlement: { transaction: evidence.transaction, ledger: evidence.ledger, status: evidence.status, closedAt: evidence.closedAt }, savings, projected }, 201);
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
    }

    if (resource === "orders" && id && action === "savings" && req.method === "POST") {
      // Record an observed baseline aggregate from already-executed, independently
      // verified baseline orders. No caller-supplied cost or success figures are
      // trusted: totals are derived from stored baseline order outcomes.
      if (!uuidRe.test(id)) return send({ error: "invalid order id" }, 400);
      let body: Json;
      try { body = (await req.json()) as Json; } catch { return send({ error: "invalid JSON" }, 400); }
      const kind = body.baselineKind;
      if (kind !== "cheapest_eligible" && kind !== "agent402_native") return send({ error: "baselineKind must be cheapest_eligible or agent402_native" }, 400);
      const ids = Array.isArray(body.baselineOrderIds) ? body.baselineOrderIds.filter((x): x is string => typeof x === "string" && uuidRe.test(x)) : [];
      if (!ids.length || ids.length > 50 || ids.length !== (body.baselineOrderIds as unknown[]).length) return send({ error: "baselineOrderIds must be 1..50 valid order ids" }, 400);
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
        const bRes = await db.query("SELECT * FROM orbit.procurement_orders WHERE org_id=$1 AND id = ANY($2::uuid[])", [actor.org_id, ids]);
        if (bRes.rows.length !== ids.length) { await db.query("ROLLBACK"); return send({ error: "one or more baseline orders not found in organization" }, 404); }
        let baselineCost = 0n;
        let baselineAcceptable = 0;
        for (const row of bRes.rows) {
          const snap = row.offer_snapshot as Json;
          // Baseline arm is the baseline supplier/offer. Multiple endpoints from
          // the same baseline supplier at the same normalized price are allowed.
          if (String(snap.supplierId) !== String(baseline?.supplierId) || String(snap.capabilityId) !== String(decision.capabilityId)) {
            await db.query("ROLLBACK");
            return send({ error: "baseline order supplier/capability does not match the recorded baseline arm", baselineOfferId, baselineSupplierId: baseline?.supplierId ?? null, orderId: row.id }, 409);
          }
          if (BigInt(String(snap.priceMicros)) + BigInt(String(snap.feesMicros ?? "0")) > BigInt(String(baseline!.attemptCostMicros ?? "0"))) {
            await db.query("ROLLBACK");
            return send({ error: "baseline order unit cost exceeds the recorded baseline arm cost", orderId: row.id }, 409);
          }
          if (!["accepted", "rejected", "delivery_unknown", "failed"].includes(String(row.status))) { await db.query("ROLLBACK"); return send({ error: `baseline order ${row.id} has no finalized outcome (status ${row.status})` }, 409); }
          baselineCost += BigInt(String(row.spent_micro));
          if (row.status === "accepted") baselineAcceptable++;
        }
        if (baselineCost <= 0n) { await db.query("ROLLBACK"); return send({ error: "baseline orders have no verified spend" }, 409); }
        const outRes = await db.query("SELECT acceptance, COUNT(*)::int AS n FROM orbit.procurement_outcomes WHERE order_id=$1 AND org_id=$2 GROUP BY acceptance", [id, actor.org_id]);
        let orbitAcceptable = 0;
        for (const r of outRes.rows) if (r.acceptance === "acceptable") orbitAcceptable += Number(r.n);
        const orbitCost = BigInt(String(o.spent_micro));
        const realized = computeRealizedSavings({
          orbitCostMicros: orbitCost.toString(),
          orbitAcceptable,
          baselineKind: kind,
          baselineCostMicros: baselineCost.toString(),
          baselineAcceptable,
          notes: ["Baseline aggregate derived from finalized, verified baseline orders selected by caller."],
        });
        await db.query(
          "UPDATE orbit.procurement_savings SET baseline_kind=$3, baseline_offer_id=$4, baseline_cost_micro=$5, baseline_acceptable=$6, realized_savings_micro=$7, realized_savings_pct=$8, claimable=$9, details = details || $10::jsonb WHERE order_id=$1 AND org_id=$2",
          [id, actor.org_id, kind, baselineOfferId, baselineCost.toString(), baselineAcceptable,
           realized.realizedSavingsMicros, realized.realizedSavingsPct, realized.claimable,
           JSON.stringify({ realized, baselineOrderIds: ids, updatedAt: new Date().toISOString() })],
        );
        await audit(db, actor.org_id, "order", id, "baseline_outcome_observed", actor.id, { baselineKind: kind, baselineOfferId, baselineOrderIds: ids, baselineCostMicros: baselineCost.toString(), baselineAcceptable, realized });
        await db.query("COMMIT");
        return send({ orderId: id, baselineKind: kind, baselineOfferId, baselineCostMicros: baselineCost.toString(), baselineAcceptable, realized });
      } catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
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
      return send({ requisitions: reqs.rows, orders: orders.rows, performance: perf.rows, savings: savings.rows, algorithmVersion: ALGORITHM_VERSION });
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
    return send({ error: "procurement service error", detail: process.env.NODE_ENV === "development" ? String((e as Error).message) : undefined }, 503);
  }
}

async function assertTransitionAsync(pool: pg.Pool, entity: "requisition" | "order", from: string, to: string, id: string, orgId: string) {
  assertTransition(entity, from, to);
  // state update happens by caller; this helper exists to keep transition guard consistent.
  void pool; void id; void orgId;
}

export const GET = handle;
export const POST = handle;
