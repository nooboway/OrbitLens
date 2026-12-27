// Controlled collective-intelligence Stellar testnet demonstration (x402 + MPP).
// Two organizations/actors share verified observations; Agent B starts cold and
// uses Agent A's evidence. Disposable friendbot accounts + existing controlled
// merchant. No mainnet funds. Response material is client-submitted and then
// server-validated (labelled serverObserved:false).
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";

const PG_PORT = 55479, APP_PORT = 3325, MERCHANT_PORT = 4319;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`, BASE = `http://127.0.0.1:${APP_PORT}`;
const ASSET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const OUT = "docs/orbit/final/evidence/collective-testnet-evidence.json";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-collective-e2e-"));
const db = new PGlite(join(dir, "pg")); await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 12 }); await socket.start();
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DEMO_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const run = (args, extra = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...env, DATABASE_URL: DB_URL, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); p.on("exit", (code) => resolve({ code, out }));
});
let app, merchant, appLog = "";
const evidence = { mode: "controlled_testnet", startedAt: new Date().toISOString(), network: "stellar:testnet", expenditure: "disposable friendbot testnet XLM only; no mainnet funds", note: "Controlled team testnet merchant; both supplier labels share the same team merchant wallet. Multiple agent identities are distinct actors/organizations but not independent external market suppliers. Response bytes are client-submitted then server-validated (not independently server-observed origin).", cases: [], checks: [] };
const pass = (name, detail) => { evidence.checks.push({ name, ok: true, detail }); console.log("PASS", name, detail ? JSON.stringify(detail).slice(0, 220) : ""); };
try {
  if ((await run(["migrate.mjs"])).code !== 0) throw Error("migrate failed");
  const buyerToken = randomBytes(32).toString("hex"), sellerToken = randomBytes(32).toString("hex");
  if ((await run(["migrate.mjs"], { ORBIT_SOURCE: "private-buyer", ORBIT_SOURCE_TOKEN: buyerToken })).code !== 0) throw Error("buyer migrate failed");
  if ((await run(["migrate.mjs"], { ORBIT_SOURCE: "private-seller-demo", ORBIT_SOURCE_TOKEN: sellerToken })).code !== 0) throw Error("seller migrate failed");
  const tokens = { aReq: randomBytes(32).toString("hex"), aApp: randomBytes(32).toString("hex"), bReq: randomBytes(32).toString("hex"), bApp: randomBytes(32).toString("hex") };
  for (const [org, name, role, token] of [["org-alpha", "agent-alpha", "requester", tokens.aReq], ["org-alpha", "approver-alpha", "approver", tokens.aApp], ["org-beta", "agent-beta", "requester", tokens.bReq], ["org-beta", "approver-beta", "approver", tokens.bApp]]) {
    const r = await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: org, ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token });
    if (r.code !== 0) throw Error("provision failed " + r.out);
  }
  const recipient = Keypair.random(), payer = Keypair.random(), sponsor = Keypair.random();
  for (const account of [recipient, payer, sponsor]) {
    let ok = false;
    for (let i = 0; i < 4 && !ok; i++) { try { const res = await fetch("https://friendbot.stellar.org/?addr=" + account.publicKey(), { signal: AbortSignal.timeout(45000) }); ok = res.ok; if (!ok) await pause(1200); } catch { await pause(1500); } }
    if (!ok) throw Error("friendbot failed");
  }
  evidence.accounts = { payer: payer.publicKey(), recipient: recipient.publicKey(), note: "disposable testnet accounts; secret keys used in-process only and not saved" };
  pass("disposable testnet accounts funded via friendbot", { recipient: recipient.publicKey() });
  const meta = (atomic) => ({ expectedSettlement: { asset: ASSET, recipient: recipient.publicKey(), atomic }, merchantSource: "private-seller-demo", buyerSource: "private-buyer", label: "controlled team testnet merchant" });
  const offersFile = join(dir, "offers.json");
  writeFileSync(offersFile, JSON.stringify([
    { id: "offer-budget-cheap", supplierId: "budget-forecast", supplierName: "Budget Forecast (controlled low-cost, invalid-route demo)", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/invalid", priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: meta("20000") },
    { id: "offer-northstar-reliable", supplierId: "northstar-forecast", supplierName: "Northstar Forecast (controlled reliable)", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/x402/forecast", priceMicros: "3000", feesMicros: "0", network: "stellar:testnet", protocol: "x402", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: meta("30000") },
  ]));
  if ((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code !== 0) throw Error("seed offers failed");
  merchant = spawn(process.execPath, ["examples/merchant.mjs"], { env: { ...env, DEMO_SPONSOR: sponsor.secret(), DEMO_RECIPIENT: recipient.publicKey(), DEMO_PORT: String(MERCHANT_PORT), DEMO_X402_AMOUNT: "30000", DEMO_MPP_AMOUNT: "0.002", ORBIT_URL: BASE, ORBIT_MERCHANT_TOKEN: sellerToken }, stdio: ["ignore", "pipe", "pipe"] });
  await Promise.race([once(merchant.stdout, "data"), pause(8000)]);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL, ORBIT_MERCHANT_PAIRS: JSON.stringify({ "private-seller-demo": "private-buyer" }) }, stdio: ["ignore", "pipe", "pipe"] });
  app.stdout.on("data", (d) => (appLog += d)); app.stderr.on("data", (d) => (appLog += d));
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }
  pass("isolated database, collector, controlled merchant and Orbit app started");
  const api = async (method, path, token, body) => {
    const res = await fetch(BASE + "/api/procurement" + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  };
  const criteria = { validatorId: "weather-json-v1", criteriaVersion: 1, http: { statuses: [200], contentTypes: ["application/json"] }, json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" }, numericRanges: { temperature: { min: -100, max: 150 } }, assertions: [{ path: "unit", op: "in", value: ["C", "F"] }] }, latency: { maxMs: 20000 } };
  const policy = { minEvidence: 2, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["x402", "mpp"], approvalThresholdUsd: "1", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.01", dailyBudgetUsd: "1" };
  async function purchase({ buyerOrg, agent, reqTok, appTok, offerId, protocol, scenario, expected, useShared = true, label }) {
    const req = await api("POST", "/requisitions", reqTok, { capabilityId: "weather.current", taskSpec: { text: "Get current weather conditions for Austin, Texas", controlledTestnet: true }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy });
    if (req.status !== 201) throw Error("requisition failed " + req.text);
    const reqId = req.json.requisition.id;
    const dec = await api("POST", `/requisitions/${reqId}/decide`, reqTok, { discoverAgent402: false, useSharedEvidence: useShared });
    if (dec.status !== 200) throw Error("decide failed " + dec.text);
    const ord = await api("POST", `/requisitions/${reqId}/orders`, reqTok, { offerId });
    if (ord.status !== 201) throw Error("order failed " + ord.text);
    const orderId = ord.json.order.id;
    let approvalToken;
    if (ord.json.order.status === "pending_approval") {
      const ap = await api("POST", `/orders/${orderId}/approve`, appTok, {});
      if (ap.status !== 200) throw Error("approve failed " + ap.text);
      approvalToken = ap.json.approvalToken;
    }
    const ex = await api("POST", `/orders/${orderId}/execute`, reqTok, approvalToken ? { approvalToken } : {});
    if (ex.status !== 201) throw Error("execute failed " + ex.text);
    const cr = await run(["examples/client.mjs", protocol, scenario], { DEMO_PAYER: payer.secret(), DEMO_RECIPIENT: recipient.publicKey(), ORBIT_URL: BASE, ORBIT_TOKEN: buyerToken, ORBIT_RESPONSE_MATERIAL: "1" });
    if (cr.code !== 0) throw Error("client failed: " + cr.out.slice(-500));
    const result = JSON.parse(cr.out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.startsWith("{")).pop());
    if (!result.transaction || !result.material) throw Error("client missing tx/material");
    await pause(900);
    let rec = null;
    for (let i = 0; i < 12; i++) {
      const r = await api("POST", `/orders/${orderId}/attempts`, reqTok, { attemptId: ex.json.attemptId, txHash: result.transaction, traceId: result.trace, material: result.material, shareToNetwork: true });
      if (r.status === 201) { rec = r; break; }
      if (r.status === 202) { await pause(1500); continue; }
      throw Error("attempt failed " + r.status + " " + r.text);
    }
    if (!rec) throw Error("settlement not indexed");
    if (rec.json.acceptance !== expected) throw Error(`unexpected acceptance ${rec.json.acceptance} expected ${expected}`);
    if (rec.json.provenance !== "SERVER_VALIDATED" || rec.json.authoritative !== true) throw Error("not authoritative server-validated");
    if (rec.json.sharedObservation?.shared !== true) throw Error("shared observation not recorded: " + JSON.stringify(rec.json.sharedObservation));
    const c = { label, buyerOrg, agent, supplierId: offerId === "offer-budget-cheap" ? "budget-forecast" : "northstar-forecast", supplierName: offerId === "offer-budget-cheap" ? "Budget Forecast (controlled)" : "Northstar Forecast (controlled)", protocol, scenario, requisitionId: reqId, orderId, attemptId: ex.json.attemptId, trace: result.trace, transaction: result.transaction, ledger: rec.json.settlement.ledger, status: rec.json.settlement.status, acceptance: rec.json.acceptance, provenance: rec.json.provenance, authoritative: rec.json.authoritative, merchantAttested: rec.json.merchantAttested, serverObserved: false, responseOrigin: "client_submitted_material_server_validated", shared: true, sharedReason: "SERVER_VALIDATED authoritative + settlement verified + opt-in", explorer: `https://stellar.expert/explorer/testnet/tx/${result.transaction}` };
    evidence.cases.push(c);
    pass(label, { tx: result.transaction, ledger: c.ledger, acceptance: c.acceptance, shared: true });
    return { reqId, orderId, decision: dec.json.decision, sharedIntelligence: dec.json.sharedIntelligence, rec: rec.json };
  }
  // Agent A (org-alpha) contributes evidence: cheap fails 2/2, reliable succeeds 2/2.
  await purchase({ buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, offerId: "offer-budget-cheap", protocol: "mpp", scenario: "invalid", expected: "invalid", label: "Agent A · Budget Forecast · settled MPP payment · invalid delivery · shared" });
  await purchase({ buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, offerId: "offer-budget-cheap", protocol: "mpp", scenario: "invalid", expected: "invalid", label: "Agent A · Budget Forecast · second invalid delivery · shared" });
  await purchase({ buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, offerId: "offer-northstar-reliable", protocol: "x402", scenario: "forecast", expected: "acceptable", label: "Agent A · Northstar Forecast · x402 accepted · shared" });
  await purchase({ buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, offerId: "offer-northstar-reliable", protocol: "x402", scenario: "forecast", expected: "acceptable", label: "Agent A · Northstar Forecast · second x402 accepted · shared" });
  // Agent B (org-beta) cold start without shared evidence.
  const reqNo = await api("POST", "/requisitions", tokens.bReq, { capabilityId: "weather.current", taskSpec: { text: "Get current weather conditions for Austin, Texas", controlledTestnet: true }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false } });
  const decNo = await api("POST", `/requisitions/${reqNo.json.requisition.id}/decide`, tokens.bReq, { discoverAgent402: false, useSharedEvidence: false });
  if (decNo.json.decision.status !== "INSUFFICIENT_EVIDENCE") throw Error("expected cold-start abstention");
  pass("Agent B cold start without shared evidence abstains", { status: decNo.json.decision.status });
  // Agent B with shared evidence decides northstar.
  const reqB = await api("POST", "/requisitions", tokens.bReq, { capabilityId: "weather.current", taskSpec: { text: "Get current weather conditions for Austin, Texas", controlledTestnet: true }, acceptanceCriteria: criteria, budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false } });
  const decB = await api("POST", `/requisitions/${reqB.json.requisition.id}/decide`, tokens.bReq, { discoverAgent402: false, useSharedEvidence: true });
  if (decB.status !== 200 || decB.json.decision.recommendedOfferId !== "offer-northstar-reliable") throw Error("Agent B shared decision failed: " + decB.text);
  if (decB.json.sharedIntelligence.observationsMatched < 4) throw Error("expected shared observations");
  const sharedExplanation = decB.json.decision.candidates.find((c) => c.offerId === "offer-northstar-reliable")?.explanation?.find((e) => e.includes("Collective intelligence"));
  if (!sharedExplanation) throw Error("missing shared evidence explanation");
  evidence.decisions = { coldStartWithoutShared: { status: decNo.json.decision.status, outcome: decNo.json.decision.outcome }, withShared: { status: decB.json.decision.status, outcome: decB.json.decision.outcome, recommendedOfferId: decB.json.decision.recommendedOfferId, sharedIntelligence: { observationsMatched: decB.json.sharedIntelligence.observationsMatched, contributors: decB.json.sharedIntelligence.contributors, criteriaHash: decB.json.sharedIntelligence.criteriaHash, countsBySupplier: decB.json.sharedIntelligence.countsBySupplier }, explanation: sharedExplanation } };
  pass("Agent B retrieves Agent A's shared verified evidence and recommends Northstar with explanation", { matched: decB.json.sharedIntelligence.observationsMatched, contributors: decB.json.sharedIntelligence.contributors, explanation: sharedExplanation });
  // Agent B purchases Northstar using shared intelligence and contributes its own new verified observation.
  await purchase({ buyerOrg: "org-beta", agent: "agent-beta", reqTok: tokens.bReq, appTok: tokens.bApp, offerId: "offer-northstar-reliable", protocol: "x402", scenario: "forecast", expected: "acceptable", label: "Agent B · Northstar Forecast · x402 accepted using shared evidence · contributes new observation", useShared: true });
  const intel = await api("GET", "/intelligence?capability=weather.current&validatorId=weather-json-v1", tokens.bReq);
  evidence.sharedSummary = intel.json.summary;
  evidence.sharedStaleExcluded = intel.json.staleExcludedCount;
  evidence.summary = { purchases: evidence.cases.length, accepted: evidence.cases.filter((c) => c.acceptance === "acceptable").length, invalid: evidence.cases.filter((c) => c.acceptance === "invalid").length, sharedObservations: intel.json.observations.length, contributors: intel.json.summary.reduce((m, s) => Math.max(m, s.contributors), 0), protocols: [...new Set(evidence.cases.map((c) => c.protocol))], ledgerRange: [Math.min(...evidence.cases.map((c) => c.ledger)), Math.max(...evidence.cases.map((c) => c.ledger))] };
  evidence.learningStep = `Agent A (org-alpha) paid for 4 controlled testnet purchases: Budget Forecast settled but failed delivery twice (MPP); Northstar Forecast delivered twice acceptably (x402). All 4 verified observations entered shared intelligence. Agent B (org-beta) started with no history: without shared evidence it returned INSUFFICIENT_EVIDENCE; with shared evidence it retrieved the 4 observations (1 contributor) and Orbit recommended Northstar Forecast (2 acceptable, 0 invalid vs Budget 0 acceptable, 2 invalid), explaining the shared counts. Agent B then purchased Northstar via x402; its verified observation became the 5th shared observation.`;
  evidence.ledgerRange = evidence.summary.ledgerRange;
  evidence.finishedAt = new Date().toISOString();
  mkdirSync("docs/orbit/final/evidence", { recursive: true });
  writeFileSync(OUT, JSON.stringify(evidence, null, 2));
  console.log("ORBIT COLLECTIVE TESTNET E2E PASSED", JSON.stringify(evidence.summary));
} catch (e) {
  evidence.error = String(e?.stack || e); evidence.finishedAt = new Date().toISOString();
  try { mkdirSync("docs/orbit/final/evidence", { recursive: true }); writeFileSync(OUT, JSON.stringify(evidence, null, 2)); } catch {}
  console.error("ORBIT COLLECTIVE TESTNET E2E FAILED", e);
  console.error(appLog?.slice(-1000) || "");
  process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  try { merchant?.kill(); } catch {}
  await pause(500);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
