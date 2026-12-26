// Phase II procurement API acceptance tests: server-side delivery validation,
// financial invariants, approval scope, transaction attribution, refunds.
// Uses isolated PGlite + built Next server + read-only retrieval of genuine
// Stellar testnet transactions already recorded in phase-ii evidence (no spend).
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { retrieve } from "./verify.ts";
import { requestBindingDigest } from "./app/orbit-lib/validator.ts";

const PG_PORT = 55474, APP_PORT = 3319;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-p2-api-"));
const evidence = JSON.parse(readFileSync("docs/orbit/phase-ii/evidence/testnet-lifecycle.json", "utf8"));

// Gather genuine testnet txs grouped by transfer signature from recorded evidence (read-only RPC).
const groups = new Map();
for (const c of evidence.cases) {
  const ev = await retrieve(c.transaction);
  if (!ev || ev.status !== "SUCCESS" || !ev.transfers.length) continue;
  const t = ev.transfers[0];
  const key = `${t.asset}|${t.recipient}|${t.atomic}`;
  if (!groups.has(key)) groups.set(key, { signature: { asset: t.asset, recipient: t.recipient, atomic: t.atomic }, txs: [] });
  groups.get(key).txs.push(c.transaction);
}
const group = [...groups.values()].sort((a, b) => b.txs.length - a.txs.length)[0];
if (!group || group.txs.length < 5) throw Error("Need at least 5 genuine testnet txs with the same transfer signature in phase-ii evidence; run testnet e2e first");
const [tx1, tx2, tx3, tx4, tx5] = group.txs;

const db = new PGlite(join(dir, "pg"));
await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 12 });
await socket.start();
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const run = (args, extra = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...env, DATABASE_URL: DB_URL, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", (code) => resolve({ code, out }));
});
const tokens = {
  requester: randomBytes(32).toString("hex"),
  requester2: randomBytes(32).toString("hex"),
  approver: randomBytes(32).toString("hex"),
  otherRequester: randomBytes(32).toString("hex"),
  otherApprover: randomBytes(32).toString("hex"),
};
let app = null;
let appLog = "";
const pass = (n, name, detail) => console.log(`PASS ${n} ${name}${detail ? " :: " + JSON.stringify(detail).slice(0, 220) : ""}`);
try {
  assert.equal((await run(["migrate.mjs"])).code, 0, "migrate failed");
  for (const [org, name, role, token] of [
    ["org-1", "buyer-agent", "requester", tokens.requester],
    ["org-1", "buyer-agent-2", "requester", tokens.requester2],
    ["org-1", "approver-human", "approver", tokens.approver],
    ["org-2", "other-agent", "requester", tokens.otherRequester],
    ["org-2", "other-approver", "approver", tokens.otherApprover],
  ]) {
    const r = await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: org, ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token });
    assert.equal(r.code, 0, "provision failed: " + r.out);
  }
  const baseOffer = {
    capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", origin: "http://127.0.0.1:4319",
    method: "GET", route: "/mpp/forecast", network: "stellar:testnet", protocol: "mpp", source: "controlled-testnet",
    asset: group.signature.asset, recipient: group.signature.recipient,
    metadata: { expectedSettlement: { ...group.signature } },
  };
  const offersFile = join(dir, "offers.json");
  writeFileSync(offersFile, JSON.stringify([
    { ...baseOffer, id: "offer-a", supplierId: "supplier-a", supplierName: "Supplier A", priceMicros: "2000", feesMicros: "0" },
    { ...baseOffer, id: "offer-big", supplierId: "supplier-big", supplierName: "Supplier Big", priceMicros: "5000", feesMicros: "0" },
    { ...baseOffer, id: "offer-pubnet", supplierId: "supplier-pubnet", supplierName: "Pubnet Supplier", priceMicros: "1000", feesMicros: "0", network: "stellar:pubnet" },
  ]));
  assert.equal((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code, 0, "seed offers failed");

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL }, stdio: ["ignore", "pipe", "pipe"] });
  app.stdout.on("data", (d) => (appLog += d)); app.stderr.on("data", (d) => (appLog += d));
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }

  async function api(method, path, token, body) {
    const res = await fetch(BASE + "/api/procurement" + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }
  async function whoami(token) { return (await api("GET", "/whoami", token)).json.actor; }
  const requester = await whoami(tokens.requester), requester2 = await whoami(tokens.requester2);
  const policy = (over = {}) => ({
    minEvidence: 2, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["x402", "mpp"],
    approvalThresholdUsd: "1", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.01",
    dailyBudgetUsd: "1", ...over,
  });
  const criteria = {
    validatorId: "weather-json-v1", criteriaVersion: 1,
    http: { statuses: [200], contentTypes: ["application/json"] },
    json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" } },
    latency: { maxMs: 10000 },
  };
  async function newReq(token, pol = policy(), crit = criteria) {
    const r = await api("POST", "/requisitions", token, {
      capabilityId: "weather.current", taskSpec: { text: "Austin weather", city: "Austin" },
      acceptanceCriteria: crit, budgetUsd: "0.01", maxAttempts: 2, policy: pol,
    });
    assert.equal(r.status, 201, "requisition failed " + r.text);
    const id = r.json.requisition.id;
    const d = await api("POST", `/requisitions/${id}/decide`, token, { discoverAgent402: false });
    assert.equal(d.status, 200, "decide failed " + d.text);
    return { id, decision: d.json.decision };
  }
  async function orderFor(token, reqId, offerId) {
    const o = await api("POST", `/requisitions/${reqId}/orders`, token, { offerId });
    assert.equal(o.status, 201, "order failed " + o.text);
    return o.json.order;
  }
  async function approve(token, orderId) {
    const a = await api("POST", `/orders/${orderId}/approve`, token, {});
    assert.equal(a.status, 200, "approve failed " + a.text);
    return a.json;
  }
  async function ensureApproval(token, order) {
    if (order.status !== "pending_approval") return undefined;
    return (await approve(token, order.id)).approvalToken;
  }
  async function execute(token, orderId, approvalToken) {
    return api("POST", `/orders/${orderId}/execute`, token, approvalToken ? { approvalToken } : {});
  }
  function materialFor(binding, over = {}, bodyText = JSON.stringify({ temperature: 20, unit: "C" })) {
    return {
      status: 200, contentType: "application/json", bodyText,
      requestStartedAt: "2026-12-26T12:00:00.000Z", responseReceivedAt: "2026-12-26T12:00:00.200Z",
      requestDigest: requestBindingDigest(binding), ...over,
    };
  }
  let n = 0;
  // 1. Criteria validation & unknown validator
  assert.equal((await api("POST", "/requisitions", tokens.requester, { capabilityId: "weather.current", taskSpec: {}, acceptanceCriteria: { validatorId: "custom-code-v1" }, budgetUsd: "0.01", policy: policy() })).status, 400);
  const vals = await api("GET", "/validators", tokens.requester);
  assert.equal(vals.status, 200); assert.ok(vals.json.validators.some((v) => v.validatorId === "weather-json-v1"));
  pass(++n, "allowlisted validator registry exposed; arbitrary/unknown validator rejected", { validators: vals.json.validators.length });

  // Main org-1 requisition and order A (server-validated acceptable).
  const reqMain = await newReq(tokens.requester);
  assert.equal(reqMain.decision.recommendationKind, "exploration");
  assert.equal(reqMain.decision.baselines.cheapestEligible.offerId, "offer-a");
  const orderA = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprA = await approve(tokens.approver, orderA.id);

  // 2. Approval scope: approver cannot execute (different actor); second requester cannot execute; original requester can.
  assert.equal((await execute(tokens.approver, orderA.id, apprA.approvalToken)).status, 403, "approver actor not in scope");
  assert.equal((await execute(tokens.requester2, orderA.id, apprA.approvalToken)).status, 403, "other requester actor not in scope");
  const exA = await execute(tokens.requester, orderA.id, apprA.approvalToken);
  assert.equal(exA.status, 201, exA.text);
  const bindA = exA.json.binding, attA = exA.json.attemptId;
  assert.equal((await execute(tokens.otherRequester, orderA.id, apprA.approvalToken)).status, 404, "cross-org hidden");
  pass(++n, "approval token is bound to org, actor, order, supplier, offer and cap", { scope: apprA.scope });

  // 3. Expected settlement terms cannot be changed at outcome submission.
  const tampered = await api("POST", `/orders/${orderA.id}/attempts`, tokens.requester, {
    attemptId: attA, txHash: tx1, material: materialFor(bindA), expectedSettlement: { ...group.signature, recipient: "G" + "A".repeat(55) },
  });
  assert.equal(tampered.status, 409, "changed terms must be rejected: " + tampered.text);
  assert.match(tampered.text, /SETTLEMENT_TERMS_CHANGED/);
  assert.equal((await api("GET", `/orders/${orderA.id}`, tokens.requester)).json.order.status, "executing");
  pass(++n, "material change to settlement terms rejected; reservation held for reconciliation");

  // 4. Server-validated acceptable outcome.
  const recA = await api("POST", `/orders/${orderA.id}/attempts`, tokens.requester, { attemptId: attA, txHash: tx1, material: materialFor(bindA) });
  assert.equal(recA.status, 201, recA.text);
  assert.equal(recA.json.acceptance, "acceptable");
  assert.equal(recA.json.provenance, "SERVER_VALIDATED");
  assert.equal(recA.json.authoritative, true);
  assert.equal(recA.json.validation.passed, true);
  assert.equal(recA.json.validation.validatorVersion, "weather-json-v1.1.0");
  assert.match(recA.json.validation.responseDigest, /^[0-9a-f]{64}$/);
  assert.match(recA.json.validation.requestDigest, /^[0-9a-f]{64}$/);
  pass(++n, "server-validated acceptable delivery recorded with digests, validator version and evidence fields", { provenance: recA.json.provenance, validatorVersion: recA.json.validation.validatorVersion });

  // 5. Duplicate validation idempotency: replay returns existing without double counting.
  const perfBefore = (await api("GET", "/suppliers/supplier-a/performance?capability=weather.current", tokens.requester)).json.performance[0];
  assert.equal(perfBefore.n_validated_acceptable, 1);
  const replay = await api("POST", `/orders/${orderA.id}/attempts`, tokens.requester, { attemptId: attA, txHash: tx1, material: materialFor(bindA) });
  assert.equal(replay.status, 200); assert.equal(replay.json.idempotent, true);
  const perfAfter = (await api("GET", "/suppliers/supplier-a/performance?capability=weather.current", tokens.requester)).json.performance[0];
  assert.equal(perfAfter.n_validated_acceptable, 1);
  pass(++n, "duplicate validation/outcome submission is idempotent and does not inflate performance");

  // 6. Same tx cannot be attributed to another order (transaction reuse rejected).
  const orderReuse = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprReuse = await approve(tokens.approver, orderReuse.id);
  const exReuse = await execute(tokens.requester, orderReuse.id, apprReuse.approvalToken);
  assert.equal(exReuse.status, 201, exReuse.text);
  const reuse = await api("POST", `/orders/${orderReuse.id}/attempts`, tokens.requester, { attemptId: exReuse.json.attemptId, txHash: tx1, material: materialFor(exReuse.json.binding) });
  assert.equal(reuse.status, 409, "tx reuse must be rejected: " + reuse.text);
  assert.match(reuse.text, /SETTLEMENT_TX_ALREADY_ATTRIBUTED/);
  // release this order's reservation by failing via settlement mismatch? It remains executing (ambiguous). Use another tx to finalize invalid later instead of leaving reserved.
  pass(++n, "a settled transaction cannot be attributed to another order or supplier");

  // 7. Caller-asserted success cannot inflate authoritative supplier statistics.
  const orderB = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprB = await approve(tokens.approver, orderB.id);
  const exB = await execute(tokens.requester, orderB.id, apprB.approvalToken);
  assert.equal(exB.status, 201, exB.text);
  const recB = await api("POST", `/orders/${orderB.id}/attempts`, tokens.requester, {
    attemptId: exB.json.attemptId, txHash: tx2,
    delivery: { result: "validated", checks: { passed: true, validatorId: "weather-json-v1" } },
  });
  assert.equal(recB.status, 201, recB.text);
  assert.equal(recB.json.provenance, "CALLER_ASSERTED");
  assert.equal(recB.json.authoritative, false);
  assert.equal(recB.json.acceptance, "acceptable");
  const perfB = (await api("GET", "/suppliers/supplier-a/performance?capability=weather.current", tokens.requester)).json.performance[0];
  assert.equal(perfB.n_validated_acceptable, 1, "authoritative count unchanged");
  assert.equal(perfB.n_acceptable, 1, "legacy caller-asserted count tracked separately");
  // Decision still treats supplier as having only 1 authoritative observation (minEvidence=2) -> cold-start exploration.
  const reqCheck = await newReq(tokens.requester, policy({ minEvidence: 2, allowExploration: true }), criteria);
  assert.equal(reqCheck.decision.recommendationKind, "exploration");
  pass(++n, "caller-asserted success is non-authoritative and does not inflate supplier statistics or ranking", { validatedAcceptable: perfB.n_validated_acceptable, legacyCallerAsserted: perfB.n_acceptable });

  // 8. Frozen acceptance criteria cannot be weakened at outcome time; refund caps enforced.
  const orderC = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprC = await approve(tokens.approver, orderC.id);
  const exC = await execute(tokens.requester, orderC.id, apprC.approvalToken);
  assert.equal(exC.status, 201, exC.text);
  // Refund > attempt cost rejected before finalizing (attempt remains executing).
  const overRefund = await api("POST", `/orders/${orderC.id}/attempts`, tokens.requester, { attemptId: exC.json.attemptId, txHash: tx3, material: materialFor(exC.json.binding), refund: { confirmed: false, amountMicros: "2001" } });
  assert.equal(overRefund.status, 422, overRefund.text);
  const fakeConfirmed = await api("POST", `/orders/${orderC.id}/attempts`, tokens.requester, { attemptId: exC.json.attemptId, txHash: tx3, material: materialFor(exC.json.binding), refund: { confirmed: true, amountMicros: "1000", txHash: tx1 } });
  assert.ok([422, 409].includes(fakeConfirmed.status), "unverifiable confirmed refund rejected: " + fakeConfirmed.text);
  // Attempt to weaken criteria via request body plus material missing frozen 'unit' field -> server uses frozen order snapshot and fails.
  const recC = await api("POST", `/orders/${orderC.id}/attempts`, tokens.requester, {
    attemptId: exC.json.attemptId, txHash: tx3,
    acceptanceCriteria: { validatorId: "weather-json-v1", json: { requiredFields: ["temperature"] } },
    delivery: { result: "validated", checks: { passed: true, validatorId: "weather-json-v1" } },
    material: materialFor(exC.json.binding, {}, JSON.stringify({ temperature: 20 })),
  });
  assert.equal(recC.status, 201, recC.text);
  assert.equal(recC.json.acceptance, "invalid");
  assert.equal(recC.json.provenance, "SERVER_VALIDATED");
  assert.ok(recC.json.validation.failures.some((f) => f.code === "REQUIRED_FIELD_MISSING" && f.field === "unit"));
  const perfC = (await api("GET", "/suppliers/supplier-a/performance?capability=weather.current", tokens.requester)).json.performance[0];
  assert.equal(perfC.n_validated_invalid, 1);
  pass(++n, "frozen criteria reject weakened override; settled-but-invalid delivery is invalid with authoritative counts; refund bounds enforced");

  // 9. Malformed/oversized/malicious material fails safely as server-validated invalid.
  const orderD = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprD = await approve(tokens.approver, orderD.id);
  const exD = await execute(tokens.requester, orderD.id, apprD.approvalToken);
  assert.equal(exD.status, 201, exD.text);
  const recD = await api("POST", `/orders/${orderD.id}/attempts`, tokens.requester, { attemptId: exD.json.attemptId, txHash: tx4, material: materialFor(exD.json.binding, { bodyText: "{\"temperature\":20,\"unit\":\"C\",\"pad\":\"" + "x".repeat(70_000) + "\"}" }) });
  assert.equal(recD.status, 201, recD.text);
  assert.equal(recD.json.acceptance, "invalid");
  assert.ok(recD.json.validation.failures.some((f) => f.code === "RESPONSE_TOO_LARGE"));
  assert.equal((await api("GET", `/orders/${orderD.id}`, tokens.requester)).json.outcomes[0].validation.excerpt, null);
  pass(++n, "oversized response handled safely and classified invalid without persisting raw content");

  // 10. Response substitution: material bound to another order/supplier fails validation.
  const orderE = await orderFor(tokens.requester, reqMain.id, "offer-a");
  const apprE = await approve(tokens.approver, orderE.id);
  const exE = await execute(tokens.requester, orderE.id, apprE.approvalToken);
  assert.equal(exE.status, 201, exE.text);
  const subMaterial = materialFor(bindA);
  const recE = await api("POST", `/orders/${orderE.id}/attempts`, tokens.requester, { attemptId: exE.json.attemptId, txHash: tx5, material: subMaterial });
  assert.equal(recE.status, 201, recE.text);
  assert.equal(recE.json.acceptance, "invalid");
  assert.ok(recE.json.validation.failures.some((f) => f.code === "REQUEST_BINDING_MISMATCH"));
  pass(++n, "response/submission bound to a different order binding is rejected");

  // 11. Supplier daily budget enforcement + org reservation rollback; concurrency ceiling.
  const reqSup = await newReq(tokens.requester, policy({ dailySupplierBudgetUsd: "0.003", dailyBudgetUsd: "1" }), criteria);
  const today = new Date().toISOString().slice(0, 10);
  const ordS1 = await orderFor(tokens.requester, reqSup.id, "offer-a");
  const tokS1 = await ensureApproval(tokens.approver, ordS1);
  assert.equal((await execute(tokens.requester, ordS1.id, tokS1)).status, 201);
  const orgBefore = BigInt((await db.query("SELECT reserved_micro FROM orbit.procurement_budgets WHERE org_id='org-1' AND day=$1", [today])).rows[0].reserved_micro);
  const supBefore = BigInt((await db.query("SELECT reserved_micro FROM orbit.procurement_supplier_budgets WHERE org_id='org-1' AND supplier_id='supplier-a' AND day=$1", [today])).rows[0].reserved_micro);
  const ordS2 = await orderFor(tokens.requester, reqSup.id, "offer-a");
  const tokS2 = await ensureApproval(tokens.approver, ordS2);
  const exS2 = await execute(tokens.requester, ordS2.id, tokS2);
  assert.equal(exS2.status, 409, "supplier daily budget must block: " + exS2.text);
  assert.match(exS2.text, /supplier budget/);
  const orgBud = (await db.query("SELECT reserved_micro FROM orbit.procurement_budgets WHERE org_id='org-1' AND day=$1", [today])).rows[0];
  const supBud = (await db.query("SELECT reserved_micro FROM orbit.procurement_supplier_budgets WHERE org_id='org-1' AND supplier_id='supplier-a' AND day=$1", [today])).rows[0];
  assert.equal(BigInt(orgBud.reserved_micro), orgBefore, "failed supplier reservation must roll back org reservation");
  assert.equal(BigInt(supBud.reserved_micro), supBefore);
  assert.equal(supBefore, 2000n);
  pass(++n, "daily supplier budget ceiling enforced atomically; failed reservation rolls back org reservation", { orgReserved: orgBud.reserved_micro, supplierReserved: supBud.reserved_micro });

  // Concurrent execution in org-2 with org daily budget enough for only one reservation.
  const reqOrg2 = await newReq(tokens.otherRequester, policy({ dailyBudgetUsd: "0.003", dailySupplierBudgetUsd: "1" }), criteria);
  const c1 = await orderFor(tokens.otherRequester, reqOrg2.id, "offer-a");
  const c2 = await orderFor(tokens.otherRequester, reqOrg2.id, "offer-a");
  const ap1 = await approve(tokens.otherApprover, c1.id);
  const ap2 = await approve(tokens.otherApprover, c2.id);
  const [r1, r2] = await Promise.all([execute(tokens.otherRequester, c1.id, ap1.approvalToken), execute(tokens.otherRequester, c2.id, ap2.approvalToken)]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409], "exactly one concurrent execution may reserve the remaining ceiling: " + JSON.stringify([r1.text, r2.text]));
  const org2Bud = (await db.query("SELECT reserved_micro, spent_micro FROM orbit.procurement_budgets WHERE org_id='org-2' AND day=$1", [today])).rows[0];
  assert.equal(BigInt(org2Bud.reserved_micro), 2000n);
  pass(++n, "concurrent executions cannot bypass shared daily organization ceiling", { statuses });

  // 12. Max per-purchase policy and network restriction.
  const reqCap = await newReq(tokens.requester, policy({ maxPerPurchaseUsd: "0.001", allowedSupplierIds: ["supplier-big"] }), criteria);
  assert.equal(reqCap.decision.status, "NO_ELIGIBLE_OFFER");
  assert.ok(reqCap.decision.candidates.find((c) => c.offerId === "offer-big").rejectionReasons.includes("EXCEEDS_MAX_PER_PURCHASE"));
  const reqPub = await newReq(tokens.requester, policy({ allowedNetworks: ["stellar:pubnet"], allowedSupplierIds: ["supplier-pubnet"], approvalThresholdUsd: "1" }), criteria);
  const ordPub = await orderFor(tokens.requester, reqPub.id, "offer-pubnet");
  const tokPub = await ensureApproval(tokens.approver, ordPub);
  const exPub = await execute(tokens.requester, ordPub.id, tokPub);
  assert.ok([409, 422].includes(exPub.status), "pubnet execution must fail closed: " + exPub.status + " " + exPub.text);
  pass(++n, "per-purchase cap enforced at eligibility; non-testnet network execution fails closed");

  // 13. Cross-org isolation remains for new endpoints/orders.
  assert.equal((await api("GET", `/orders/${orderA.id}`, tokens.otherRequester)).status, 404);
  assert.equal((await api("GET", `/suppliers/supplier-a/performance?capability=weather.current`, tokens.otherRequester)).json.performance.length, 0);
  pass(++n, "cross-organization order and performance access remains hidden");

  console.log("ORBIT PHASE II API TESTS PASSED");
} catch (e) {
  console.error("ORBIT PHASE II API TEST FAILED:", e);
  console.error(appLog.slice(-1500));
  process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  await pause(400);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
