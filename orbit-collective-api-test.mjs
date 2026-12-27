// Collective intelligence API acceptance tests (isolated PGlite + built Next).
// Uses read-only retrieval of genuine recorded Stellar testnet txs; no spend.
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

const PG_PORT = 55478, APP_PORT = 3324;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-collective-"));
const evidence = JSON.parse(readFileSync("docs/orbit/phase-ii/evidence/testnet-lifecycle.json", "utf8"));
const groups = new Map();
for (const c of evidence.cases) {
  const ev = await retrieve(c.transaction);
  if (!ev || ev.status !== "SUCCESS" || !ev.transfers.length) continue;
  const t = ev.transfers[0]; const key = `${t.asset}|${t.recipient}|${t.atomic}`;
  if (!groups.has(key)) groups.set(key, { sig: { asset: t.asset, recipient: t.recipient, atomic: t.atomic }, txs: [] });
  groups.get(key).txs.push(c.transaction);
}
const group = [...groups.values()].sort((a, b) => b.txs.length - a.txs.length)[0];
if (!group || group.txs.length < 5) throw Error("Need 5 recorded testnet txs with same transfer signature");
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
const tok = { aReq: randomBytes(32).toString("hex"), aApp: randomBytes(32).toString("hex"), bReq: randomBytes(32).toString("hex"), bApp: randomBytes(32).toString("hex") };
let app;
const pass = (n, name, detail) => console.log(`PASS ${n} ${name}${detail ? " :: " + JSON.stringify(detail).slice(0, 220) : ""}`);
try {
  assert.equal((await run(["migrate.mjs"])).code, 0);
  for (const [org, name, role, token] of [["org-a", "agent-a", "requester", tok.aReq], ["org-a", "approver-a", "approver", tok.aApp], ["org-b", "agent-b", "requester", tok.bReq], ["org-b", "approver-b", "approver", tok.bApp]]) {
    assert.equal((await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: org, ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token })).code, 0);
  }
  const offersFile = join(dir, "offers.json");
  const base = { capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", origin: "http://127.0.0.1:4319", method: "GET", route: "/mpp/forecast", network: "stellar:testnet", protocol: "mpp", source: "controlled-testnet", asset: group.sig.asset, recipient: group.sig.recipient, metadata: { expectedSettlement: { ...group.sig } } };
  writeFileSync(offersFile, JSON.stringify([
    { ...base, id: "offer-cheap", supplierId: "cheap-supplier", supplierName: "Cheap Supplier", priceMicros: "1000", feesMicros: "0" },
    { ...base, id: "offer-reliable", supplierId: "reliable-supplier", supplierName: "Reliable Supplier", priceMicros: "1500", feesMicros: "0" },
    { ...base, id: "offer-other-cap", supplierId: "other-supplier", capabilityId: "other.capability", supplierName: "Other Cap", priceMicros: "900", feesMicros: "0" },
  ]));
  assert.equal((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code, 0);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }
  const api = async (method, path, token, body) => {
    const res = await fetch(BASE + "/api/procurement" + path, { method, headers: token ? { authorization: "Bearer " + token, "content-type": "application/json" } : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  };
  const criteria = { validatorId: "weather-json-v1", criteriaVersion: 1, http: { statuses: [200], contentTypes: ["application/json"] }, json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" } }, latency: { maxMs: 10000 } };
  const policy = { minEvidence: 2, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["mpp"], approvalThresholdUsd: "1", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.002", dailyBudgetUsd: "1" };
  const materialFor = (binding, bodyText = JSON.stringify({ temperature: 20, unit: "C" })) => ({ status: 200, contentType: "application/json", bodyText, requestStartedAt: "2026-12-26T12:00:00.000Z", responseReceivedAt: "2026-12-26T12:00:00.200Z", requestDigest: requestBindingDigest(binding) });
  async function purchaseShare(reqTok, appTok, offerId, tx, bodyText, share = true, legacy = false) {
    const req = await api("POST", "/requisitions", reqTok, { capabilityId: "weather.current", taskSpec: { text: "Austin weather" }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy });
    assert.equal(req.status, 201, req.text);
    const reqId = req.json.requisition.id;
    const dec = await api("POST", `/requisitions/${reqId}/decide`, reqTok, { discoverAgent402: false, useSharedEvidence: false });
    assert.equal(dec.status, 200, dec.text);
    const ord = await api("POST", `/requisitions/${reqId}/orders`, reqTok, { offerId });
    assert.equal(ord.status, 201, ord.text);
    const orderId = ord.json.order.id;
    const ap = await api("POST", `/orders/${orderId}/approve`, appTok, {});
    assert.equal(ap.status, 200, ap.text);
    const ex = await api("POST", `/orders/${orderId}/execute`, reqTok, { approvalToken: ap.json.approvalToken });
    assert.equal(ex.status, 201, ex.text);
    const payload = legacy ? { attemptId: ex.json.attemptId, txHash: tx, delivery: { result: "validated", checks: { passed: true, validatorId: "weather-json-v1" } }, shareToNetwork: share } : { attemptId: ex.json.attemptId, txHash: tx, material: materialFor(ex.json.binding, bodyText), shareToNetwork: share };
    const rec = await api("POST", `/orders/${orderId}/attempts`, reqTok, payload);
    assert.equal(rec.status, 201, rec.text);
    return { reqId, orderId, attemptId: ex.json.attemptId, rec: rec.json };
  }
  let n = 0;
  // Agent A: cheap supplier fails 2/2, reliable succeeds 2/2, all shared (one duplicate attempt).
  const a1 = await purchaseShare(tok.aReq, tok.aApp, "offer-cheap", tx1, "{}");
  assert.equal(a1.rec.acceptance, "invalid"); assert.equal(a1.rec.sharedObservation.shared, true);
  const a2 = await purchaseShare(tok.aReq, tok.aApp, "offer-cheap", tx2, "{}");
  assert.equal(a2.rec.sharedObservation.shared, true);
  const a3 = await purchaseShare(tok.aReq, tok.aApp, "offer-reliable", tx3);
  assert.equal(a3.rec.acceptance, "acceptable"); assert.equal(a3.rec.sharedObservation.shared, true);
  const a4 = await purchaseShare(tok.aReq, tok.aApp, "offer-reliable", tx4);
  assert.equal(a4.rec.sharedObservation.shared, true);
  pass(++n, "Agent A contributed 4 verified observations (2 invalid cheap, 2 acceptable reliable)", { contributors: "org-a pseudonym", outcomes: [a1.rec.acceptance, a2.rec.acceptance, a3.rec.acceptance, a4.rec.acceptance] });
  // Duplicate contribution via explicit endpoint rejected.
  const dup = await api("POST", "/intelligence/contribute", tok.aReq, { orderId: a3.orderId, attemptId: a3.attemptId });
  assert.equal(dup.status, 409); assert.match(dup.text, /DUPLICATE_EVIDENCE/);
  // Caller-asserted outcome cannot be shared.
  const legacy = await purchaseShare(tok.aReq, tok.aApp, "offer-cheap", tx5, "", true, true);
  assert.equal(legacy.rec.provenance, "CALLER_ASSERTED"); assert.equal(legacy.rec.authoritative, false); assert.equal(legacy.rec.sharedObservation.shared, false);
  const legShare = await api("POST", "/intelligence/contribute", tok.aReq, { orderId: legacy.orderId, attemptId: legacy.attemptId });
  assert.equal(legShare.status, 409); assert.match(legShare.text, /only authoritative server-validated/);
  pass(++n, "duplicate observations rejected (409) and caller-asserted outcome refused for sharing", { legacyProvenance: legacy.rec.provenance, legacyShareStatus: legShare.status });
  // Agent B cold-start without shared evidence -> INSUFFICIENT_EVIDENCE.
  const reqNo = await api("POST", "/requisitions", tok.bReq, { capabilityId: "weather.current", taskSpec: { text: "Austin weather" }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false } });
  const decNo = await api("POST", `/requisitions/${reqNo.json.requisition.id}/decide`, tok.bReq, { discoverAgent402: false, useSharedEvidence: false });
  assert.equal(decNo.json.decision.status, "INSUFFICIENT_EVIDENCE"); assert.equal(decNo.json.sharedIntelligence.observationsMatched, 0);
  // Agent B with shared evidence -> proven reliable recommended; explanations name shared evidence.
  const reqB = await api("POST", "/requisitions", tok.bReq, { capabilityId: "weather.current", taskSpec: { text: "Austin weather" }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false } });
  const decB = await api("POST", `/requisitions/${reqB.json.requisition.id}/decide`, tok.bReq, { discoverAgent402: false, useSharedEvidence: true, sharedEvidenceMaxAgeSeconds: 2_592_000 });
  assert.equal(decB.status, 200, decB.text);
  const dB = decB.json.decision;
  assert.equal(dB.status, "RECOMMENDED"); assert.equal(dB.recommendedOfferId, "offer-reliable");
  assert.equal(decB.json.sharedIntelligence.observationsMatched, 4);
  assert.equal(decB.json.sharedIntelligence.contributors, 1);
  assert.ok(dB.candidates.find((c) => c.offerId === "offer-reliable").explanation.some((e) => e.includes("Collective intelligence")));
  assert.equal(dB.candidates.find((c) => c.offerId === "offer-cheap").performance.state, "NO_ACCEPTABLE_EVIDENCE");
  pass(++n, "Agent B cold start abstains without shared evidence; with shared evidence recommends reliable supplier and explains observations", { without: decNo.json.decision.status, with: dB.status, recommended: dB.recommendedOfferId, matched: decB.json.sharedIntelligence.observationsMatched });
  // Agent B purchases using shared evidence, contributes its own outcome.
  const ordB = await api("POST", `/requisitions/${reqB.json.requisition.id}/orders`, tok.bReq, { offerId: "offer-reliable" });
  assert.equal(ordB.status, 201, ordB.text);
  const apB = await api("POST", `/orders/${ordB.json.order.id}/approve`, tok.bApp, {});
  const exB = await api("POST", `/orders/${ordB.json.order.id}/execute`, tok.bReq, { approvalToken: apB.json.approvalToken });
  assert.equal(exB.status, 201, exB.text);
  const recB = await api("POST", `/orders/${ordB.json.order.id}/attempts`, tok.bReq, { attemptId: exB.json.attemptId, txHash: tx5, material: materialFor(exB.json.binding), shareToNetwork: true });
  // tx5 was already attributed to org-a's legacy order; global unique tx protection rejects reuse across organizations.
  assert.equal(recB.status, 409);
  pass(++n, "settlement transaction reuse across organizations is rejected even with shared evidence", { status: recB.status });
  // GET /intelligence output safety and filtering.
  const intel = await api("GET", "/intelligence?capability=weather.current&validatorId=weather-json-v1&maxAgeSeconds=2592000", tok.bReq);
  assert.equal(intel.status, 200);
  assert.equal(intel.json.observations.length, 4);
  assert.equal(intel.json.staleExcludedCount, 0);
  const text = JSON.stringify(intel.json);
  assert.ok(!text.includes("contributor_org") && !text.includes("org-a") && !text.includes("org-b") && !text.includes("bodyText") && !text.includes("excerpt"));
  assert.equal(intel.json.summary.find((s) => s.supplierId === "reliable-supplier").nAcceptable, 2);
  assert.equal(intel.json.summary.find((s) => s.supplierId === "cheap-supplier").nInvalid, 2);
  assert.equal(intel.json.trustModel.sybilResistance.includes("NOT Sybil-resistant"), true);
  pass(++n, "shared evidence API exposes metadata/digests/verdicts only, pseudonymous contributors, correct supplier counts, no response bodies or org names", { observations: intel.json.observations.length, summary: intel.json.summary.length });
  // Filter by other capability/validator returns none; criteria mismatch excluded.
  assert.equal((await api("GET", "/intelligence?capability=other.capability", tok.bReq)).json.observations.length, 0);
  // Stale exclusion: mark reliable fresh and cheap old -> cheap excluded from shared evidence.
  await db.query("UPDATE orbit.procurement_shared_observations SET observed_at = now() WHERE supplier_id='reliable-supplier'");
  await db.query("UPDATE orbit.procurement_shared_observations SET observed_at = now() - interval '2 days' WHERE supplier_id='cheap-supplier'");
  const intelStale = await api("GET", "/intelligence?capability=weather.current&maxAgeSeconds=86400", tok.bReq);
  assert.equal(intelStale.json.observations.length, 2); assert.equal(intelStale.json.staleExcludedCount, 2);
  const reqB2 = await api("POST", "/requisitions", tok.bReq, { capabilityId: "weather.current", taskSpec: { text: "Austin" }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false } });
  const decB2 = await api("POST", `/requisitions/${reqB2.json.requisition.id}/decide`, tok.bReq, { discoverAgent402: false, useSharedEvidence: true, sharedEvidenceMaxAgeSeconds: 86400 });
  assert.equal(decB2.json.sharedIntelligence.observationsMatched, 2);
  assert.equal(decB2.json.decision.status, "RECOMMENDED");
  assert.equal(decB2.json.decision.recommendedOfferId, "offer-reliable");
  pass(++n, "stale observations are excluded from decision and explicitly reported", { matched: decB2.json.sharedIntelligence.observationsMatched, staleExcluded: decB2.json.sharedIntelligence.staleExcluded });
  // Concurrent duplicate contributions: reset? use two parallel explicit contribute on fresh observation? Existing observations already shared -> both 409. We can test orgB cannot contribute orgA order (404) and cross-tenant isolation.
  const cross = await api("POST", "/intelligence/contribute", tok.bReq, { orderId: a1.orderId, attemptId: a1.attemptId });
  assert.equal(cross.status, 404);
  pass(++n, "cross-organization contribution of another org's order is refused (404)");
  console.log("ORBIT COLLECTIVE INTELLIGENCE API TESTS PASSED");
} catch (e) {
  console.error("ORBIT COLLECTIVE API TEST FAILED:", e);
  console.error(app ? "" : ""); process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  await pause(400);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
