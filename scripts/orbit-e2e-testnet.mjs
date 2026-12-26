// Genuine Stellar testnet Procurement lifecycle (x402 Exact + MPP Charge) and
// controlled comparative baseline run. Uses disposable friendbot-funded
// accounts, the repository's existing merchant/client, isolated PGlite + built
// Next server, and the Orbit procurement API. No mainnet funds are used. No
// secrets or keys are written to evidence output.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";

const PG_PORT = 55472;
const APP_PORT = 3317;
const MERCHANT_PORT = 4319;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const ASSET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const OUT = "C:/Users/dev/OrbitLens/docs/orbit/phase-ii/evidence/testnet-lifecycle.json";
const OUT_DIR = "docs/orbit/phase-ii/evidence";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), "orbit-testnet-"));
const db = new PGlite(join(dir, "pg"));
await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 12 });
await socket.start();
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DEMO_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const run = (args, extra = {}, capture = true) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...env, DATABASE_URL: DB_URL, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d) => { out += d; if (!capture) process.stdout.write(d); });
  p.stderr.on("data", (d) => { out += d; if (!capture) process.stderr.write(d); });
  p.on("exit", (code) => resolve({ code, out }));
});

let app = null, merchant = null;
const evidence = { startedAt: new Date().toISOString(), network: "stellar:testnet", expenditure: "testnet XLM via friendbot (no mainnet funds)", cases: [], checks: [] };
const pass = (name, detail) => { evidence.checks.push({ name, ok: true, detail }); console.log("PASS", name, detail ? JSON.stringify(detail).slice(0, 240) : ""); };
const fail = (name, detail) => { evidence.checks.push({ name, ok: false, detail }); console.error("FAIL", name, detail); };
try {
  // Setup DB + sources + procurement actors + controlled merchant offers.
  if ((await run(["migrate.mjs"])).code !== 0) throw Error("migrate failed");
  const buyerToken = randomBytes(32).toString("hex");
  const sellerToken = randomBytes(32).toString("hex");
  if ((await run(["migrate.mjs"], { ORBIT_SOURCE: "private-buyer", ORBIT_SOURCE_TOKEN: buyerToken })).code !== 0) throw Error("buyer migrate failed");
  if ((await run(["migrate.mjs"], { ORBIT_SOURCE: "private-seller-demo", ORBIT_SOURCE_TOKEN: sellerToken })).code !== 0) throw Error("seller migrate failed");
  const requesterToken = randomBytes(32).toString("hex");
  const approverToken = randomBytes(32).toString("hex");
  for (const [name, role, token] of [["agent-testnet", "requester", requesterToken], ["approver-testnet", "approver", approverToken]]) {
    const r = await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: "org-testnet", ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token });
    if (r.code !== 0) throw Error("provision failed: " + r.out);
  }
  // Disposable testnet accounts via friendbot.
  const recipient = Keypair.random(), payer = Keypair.random(), sponsor = Keypair.random();
  for (const account of [recipient, payer, sponsor]) {
    let ok = false;
    for (let attempt = 0; attempt < 4 && !ok; attempt++) {
      try {
        const res = await fetch("https://friendbot.stellar.org/?addr=" + account.publicKey(), { signal: AbortSignal.timeout(45000) });
        ok = res.ok;
        if (!ok) await pause(1200);
      } catch { await pause(1500); }
    }
    if (!ok) throw Error("friendbot funding failed");
  }
  evidence.accounts = { payer: payer.publicKey(), recipient: recipient.publicKey() };
  pass("disposable testnet accounts funded via friendbot", evidence.accounts);

  const settle = (atomic) => ({ expectedSettlement: { asset: ASSET, recipient: recipient.publicKey(), atomic }, label: "controlled team testnet merchant, not an external market supplier", merchantSource: "private-seller-demo", buyerSource: "private-buyer" });
  const offers = [
    { id: "offer-testnet-x402-forecast", supplierId: "controlled-testnet-merchant", supplierName: "Controlled Testnet Merchant", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/x402/forecast", description: "Controlled testnet weather forecast (x402 Exact)", priceMicros: "3000", feesMicros: "0", network: "stellar:testnet", protocol: "x402", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: settle("30000") },
    { id: "offer-testnet-mpp-forecast", supplierId: "controlled-testnet-merchant", supplierName: "Controlled Testnet Merchant", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/forecast", description: "Controlled testnet weather forecast (MPP Charge)", priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: settle("20000") },
    { id: "offer-testnet-mpp-invalid", supplierId: "controlled-testnet-merchant", supplierName: "Controlled Testnet Merchant", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/invalid", description: "Controlled testnet invalid forecast (MPP Charge)", priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: settle("20000") },
    // Second controlled supplier label sharing the same testnet merchant wallet.
    // Used only to exercise the cheapest-eligible baseline arm; not claimed to
    // be an independent external seller.
    { id: "offer-testnet-budget-mpp-forecast", supplierId: "controlled-testnet-budget", supplierName: "Controlled Testnet Budget Supplier (same team wallet)", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/forecast", description: "Controlled budget baseline forecast (MPP Charge)", priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: settle("20000") },
    { id: "offer-testnet-budget-mpp-invalid", supplierId: "controlled-testnet-budget", supplierName: "Controlled Testnet Budget Supplier (same team wallet)", origin: `http://127.0.0.1:${MERCHANT_PORT}`, capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/invalid", description: "Controlled budget baseline invalid forecast (MPP Charge)", priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", asset: ASSET, recipient: recipient.publicKey(), source: "controlled-testnet", metadata: settle("20000") },
  ];
  const offersFile = join(dir, "offers.json");
  writeFileSync(offersFile, JSON.stringify(offers));
  if ((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code !== 0) throw Error("seed offers failed");

  // Start merchant + Next app.
  merchant = spawn(process.execPath, ["examples/merchant.mjs"], {
    env: { ...env, DEMO_SPONSOR: sponsor.secret(), DEMO_RECIPIENT: recipient.publicKey(), DEMO_PORT: String(MERCHANT_PORT), DEMO_X402_AMOUNT: "30000", DEMO_MPP_AMOUNT: "0.002", ORBIT_URL: BASE, ORBIT_MERCHANT_TOKEN: sellerToken },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let merchantLog = ""; merchant.stdout.on("data", (d) => (merchantLog += d)); merchant.stderr.on("data", (d) => (merchantLog += d));
  await Promise.race([once(merchant.stdout, "data"), pause(8000)]);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], {
    env: { ...env, DATABASE_URL: DB_URL, ORBIT_MERCHANT_PAIRS: JSON.stringify({ "private-seller-demo": "private-buyer" }) }, stdio: ["ignore", "pipe", "pipe"],
  });
  let appLog = ""; app.stdout.on("data", (d) => (appLog += d)); app.stderr.on("data", (d) => (appLog += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }
  pass("isolated Postgres-compatible DB, collector, merchant and Orbit app started", { appPort: APP_PORT, merchantPort: MERCHANT_PORT });

  const auth = (t) => ({ authorization: "Bearer " + t, "content-type": "application/json" });
  async function api(method, path, token, body) {
    const res = await fetch(BASE + "/api/procurement" + path, { method, headers: auth(token), body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }
  const basePolicy = { minEvidence: 5, allowedNetworks: ["stellar:testnet"], approvalThresholdUsd: "0.0001", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.01", dailyBudgetUsd: "1.00" };

  async function createRequisition(policy) {
    const reqRes = await api("POST", "/requisitions", requesterToken, {
      capabilityId: "weather.current",
      taskSpec: { text: "Get current weather conditions for Austin, Texas", input: { city: "Austin, TX" }, controlledTestnet: true },
      acceptanceCriteria: {
        validatorId: "weather-json-v1", criteriaVersion: 1,
        http: { statuses: [200], contentTypes: ["application/json"] },
        json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" }, numericRanges: { temperature: { min: -100, max: 150 } }, assertions: [{ path: "unit", op: "in", value: ["C", "F"] }] },
        latency: { maxMs: 20000 },
      },
      budgetUsd: "0.01", maxAttempts: 2, policy,
    });
    if (reqRes.status !== 201) throw Error("requisition failed " + reqRes.text);
    return reqRes.json.requisition.id;
  }
  async function decide(reqId) {
    const dec = await api("POST", `/requisitions/${reqId}/decide`, requesterToken, { discoverAgent402: false });
    if (dec.status !== 200) throw Error("decide failed " + dec.text);
    return dec.json.decision;
  }
  async function executeOrder({ label, reqId, offerId, protocol, scenario, decision }) {
    const orderRes = await api("POST", `/requisitions/${reqId}/orders`, requesterToken, { offerId });
    if (orderRes.status !== 201) throw Error("order failed " + orderRes.text);
    const orderId = orderRes.json.order.id;
    const appr = await api("POST", `/orders/${orderId}/approve`, approverToken, {});
    if (appr.status !== 200) throw Error("approve failed " + appr.text);
    const ex = await api("POST", `/orders/${orderId}/execute`, requesterToken, { approvalToken: appr.json.approvalToken });
    if (ex.status !== 201) throw Error("execute failed " + ex.text);
    const attemptId = ex.json.attemptId;
    if (label) pass(`${label}: authorized order and atomic reservation`, { orderId, attemptId, decision: decision.status, kind: decision.recommendationKind });
    // Execute genuine payment using existing client.
    const clientRun = await run(["examples/client.mjs", protocol, scenario], { DEMO_PAYER: payer.secret(), DEMO_RECIPIENT: recipient.publicKey(), ORBIT_URL: BASE, ORBIT_TOKEN: buyerToken, ORBIT_RESPONSE_MATERIAL: "1" });
    if (clientRun.code !== 0) throw Error("client failed: " + clientRun.out.slice(-600));
    const line = clientRun.out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.startsWith("{")).pop();
    const result = JSON.parse(line);
    if (!result.transaction) throw Error("client returned no transaction");
    if (!result.material) throw Error("client did not capture response material");
    await pause(900); // allow the merchant's asynchronous response observation to reach the collector
    let recorded = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const rec = await api("POST", `/orders/${orderId}/attempts`, requesterToken, {
        attemptId, txHash: result.transaction, traceId: result.trace, material: result.material,
      });
      if (rec.status === 201) { recorded = rec; break; }
      if (rec.status === 202) { await pause(1500); continue; }
      throw Error(`attempt record failed ${rec.status}: ${rec.text}`);
    }
    if (!recorded) throw Error("settlement not indexed in time");
    const expectedAcceptance = scenario === "invalid" ? "invalid" : "acceptable";
    if (recorded.json.acceptance !== expectedAcceptance) throw Error(`unexpected acceptance ${recorded.json.acceptance}`);
    if (recorded.json.provenance !== "SERVER_VALIDATED") throw Error("expected SERVER_VALIDATED provenance, got " + recorded.json.provenance);
    if (recorded.json.authoritative !== true) throw Error("expected authoritative outcome");
    if (recorded.json.validation.passed !== (scenario !== "invalid")) throw Error("unexpected server validation result: " + JSON.stringify(recorded.json.validation.failures));
    if (recorded.json.merchantAttested !== true) throw Error("expected merchant attestation match for trace " + result.trace + ": " + JSON.stringify(recorded.json.merchantEvidence));
    const orderView = await api("GET", `/orders/${orderId}`, requesterToken);
    evidence.cases.push({ label: label || "comparative arm", protocol, scenario, requisitionId: reqId, offerId, orderId, attemptId, trace: result.trace, transaction: result.transaction, ledger: recorded.json.settlement.ledger, status: recorded.json.settlement.status, deliveryReported: result.delivery, acceptance: recorded.json.acceptance, provenance: recorded.json.provenance, authoritative: recorded.json.authoritative, validationPassed: recorded.json.validation.passed, validationFailures: recorded.json.validation.failures, requestDigest: recorded.json.validation.requestDigest, responseDigest: recorded.json.validation.responseDigest, responseStatus: recorded.json.validation.responseStatus, responseContentType: recorded.json.validation.responseContentType, responseSize: recorded.json.validation.responseSize, latencyMs: recorded.json.validation.latencyMs, validatorVersion: recorded.json.validation.validatorVersion, merchantAttested: recorded.json.merchantAttested, orderStatus: orderView.json.order.status, explorer: `https://stellar.expert/explorer/testnet/tx/${result.transaction}` });
    if (label) pass(`${label}: genuine Stellar testnet ${protocol} lifecycle verified with server-side delivery validation`, { tx: result.transaction, ledger: recorded.json.settlement.ledger, acceptance: recorded.json.acceptance, provenance: recorded.json.provenance, merchantAttested: recorded.json.merchantAttested });
    return { orderId, attemptId, result, recorded: recorded.json, orderStatus: orderView.json.order.status };
  }

  // Part 1: cold-start lifecycle, one protocol each.
  for (const [label, protocol, offerId, scenario] of [
    ["x402 forecast validated", "x402", "offer-testnet-x402-forecast", "forecast"],
    ["MPP forecast validated", "mpp", "offer-testnet-mpp-forecast", "forecast"],
    ["MPP invalid delivery", "mpp", "offer-testnet-mpp-invalid", "invalid"],
  ]) {
    const reqId = await createRequisition({ ...basePolicy, allowedProtocols: [protocol], explorationCapUsd: "0.01" });
    const decision = await decide(reqId);
    if (decision.recommendationKind !== "exploration") throw Error("expected cold-start exploration recommendation, got " + decision.recommendationKind);
    await executeOrder({ label, reqId, offerId, protocol, scenario, decision });
  }

  // Part 2: controlled comparative experiment (all outcomes genuine testnet).
  // Stage 2a: five additional accepted x402 purchases for the reliable supplier
  // so it crosses minEvidence=5 from real verified outcomes.
  const reliablePolicy = { ...basePolicy, allowedProtocols: ["x402"], explorationCapUsd: "0.003" };
  for (let i = 1; i <= 5; i++) {
    const reqId = await createRequisition(reliablePolicy);
    const decision = await decide(reqId);
    if (decision.recommendedOfferId !== "offer-testnet-x402-forecast") throw Error("reliable seed expected x402 forecast offer, got " + decision.recommendedOfferId);
    await executeOrder({ reqId, offerId: "offer-testnet-x402-forecast", protocol: "x402", scenario: "forecast", decision });
  }
  const perfBefore = (await api("GET", "/suppliers/controlled-testnet-merchant/performance?capability=weather.current", requesterToken)).json.performance[0];
  evidence.reliableSeed = perfBefore;
  if (!perfBefore || perfBefore.n_validated_acceptable !== 7 || perfBefore.n_validated_invalid !== 1) throw Error("authoritative reliable performance mismatch: " + JSON.stringify(perfBefore));
  pass("reliable supplier reached minEvidence through genuine server-validated testnet outcomes", { acceptable: perfBefore.n_validated_acceptable, invalid: perfBefore.n_validated_invalid, legacyCallerAsserted: perfBefore.n_acceptable });
  const perfBudgetBefore = (await api("GET", "/suppliers/controlled-testnet-budget/performance?capability=weather.current", requesterToken)).json.performance;
  if (perfBudgetBefore.length !== 0) throw Error("budget supplier should have no outcome evidence yet");

  // Stage 2b: comparative requisition. Orbit should recommend the proven
  // reliable supplier; cheapest-eligible baseline arm is the budget supplier.
  const comparativePolicy = { ...basePolicy, allowedProtocols: ["x402", "mpp"], explorationCapUsd: "0.002" };
  const compReqId = await createRequisition(comparativePolicy);
  const compDecision = await decide(compReqId);
  if (compDecision.recommendationKind !== "proven") throw Error("expected proven recommendation, got " + compDecision.recommendationKind);
  if (compDecision.recommendedOfferId !== "offer-testnet-mpp-forecast") throw Error("expected reliable supplier mpp offer recommended, got " + compDecision.recommendedOfferId);
  if (compDecision.baselines.cheapestEligible.supplierId !== "controlled-testnet-budget") throw Error("expected budget supplier as cheapest baseline, got " + JSON.stringify(compDecision.baselines.cheapestEligible));
  evidence.comparativeDecision = {
    requisitionId: compReqId,
    recommendedOfferId: compDecision.recommendedOfferId,
    recommendationKind: compDecision.recommendationKind,
    baselineCheapest: compDecision.baselines.cheapestEligible,
    baselineAgent402Native: compDecision.baselines.agent402Native,
    reliableCandidate: compDecision.candidates.find((c) => c.offerId === "offer-testnet-mpp-forecast")?.performance,
    budgetCandidate: compDecision.candidates.find((c) => c.offerId === "offer-testnet-budget-mpp-forecast")?.performance,
  };
  pass("comparative decision: proven supplier recommended over cheaper cold-start supplier", { recommended: compDecision.recommendedOfferId, cheapestBaseline: compDecision.baselines.cheapestEligible.supplierId });

  // Orbit arm: one accepted mpp forecast purchase at $0.002 (recommended proven offer).
  const orbitArm = await executeOrder({ label: "comparative Orbit arm", reqId: compReqId, offerId: "offer-testnet-mpp-forecast", protocol: "mpp", scenario: "forecast", decision: compDecision });
  // Baseline arm: one invalid + one accepted budget purchase at $0.002 each.
  const baseInvalid = await executeOrder({ label: "comparative baseline invalid attempt", reqId: compReqId, offerId: "offer-testnet-budget-mpp-invalid", protocol: "mpp", scenario: "invalid", decision: compDecision });
  const baseAccepted = await executeOrder({ label: "comparative baseline accepted attempt", reqId: compReqId, offerId: "offer-testnet-budget-mpp-forecast", protocol: "mpp", scenario: "forecast", decision: compDecision });
  const observed = await api("POST", `/orders/${orbitArm.orderId}/savings`, requesterToken, { baselineKind: "cheapest_eligible", baselineOrderIds: [baseInvalid.orderId, baseAccepted.orderId] });
  if (observed.status !== 200) throw Error("observe baseline failed " + observed.status + " " + observed.text);
  if (observed.json.realized.claimable !== true) throw Error("expected claimable realized savings");
  if (observed.json.realized.realizedSavingsMicros !== "2000") throw Error("expected realized savings 2000 micros, got " + observed.json.realized.realizedSavingsMicros);
  if (observed.json.realized.realizedSavingsPct !== "50.00") throw Error("expected 50.00%, got " + observed.json.realized.realizedSavingsPct);
  evidence.comparative = {
    note: "Controlled testnet arms sharing the team merchant wallet. Micro-USD accounting treats 1 testnet XLM as $1; this is a testnet demonstration, not external market evidence.",
    orbitArm: { orderId: orbitArm.orderId, costMicros: "2000", acceptable: 1, tx: orbitArm.result.transaction },
    baselineArm: { orderIds: [baseInvalid.orderId, baseAccepted.orderId], costMicros: "4000", acceptable: 1, txs: [baseInvalid.result.transaction, baseAccepted.result.transaction] },
    realized: observed.json.realized,
  };
  pass("realized savings computed from genuine executed baseline and Orbit outcomes", { savingsMicros: observed.json.realized.realizedSavingsMicros, savingsPct: observed.json.realized.realizedSavingsPct, claimable: observed.json.realized.claimable });

  // Part 3: verify performance + evidence aggregates.
  const perf = await api("GET", "/suppliers/controlled-testnet-merchant/performance?capability=weather.current", requesterToken);
  if (perf.status !== 200) throw Error("performance fetch failed");
  const row = perf.json.performance[0];
  if (!row || row.n_validated_acceptable !== 8 || row.n_validated_invalid !== 1 || row.n_acceptable !== 0 || row.n_merchant_attested < 1) throw Error("performance update mismatch: " + JSON.stringify(row));
  evidence.performance = row;
  pass("authoritative supplier performance updated idempotently by capability", { validatedAcceptable: row.n_validated_acceptable, validatedInvalid: row.n_validated_invalid, legacyCallerAssertedAcceptable: row.n_acceptable, merchantAttested: row.n_merchant_attested });
  const perfBudget = (await api("GET", "/suppliers/controlled-testnet-budget/performance?capability=weather.current", requesterToken)).json.performance[0];
  if (!perfBudget || perfBudget.n_validated_acceptable !== 1 || perfBudget.n_validated_invalid !== 1) throw Error("budget performance mismatch: " + JSON.stringify(perfBudget));
  evidence.budgetPerformance = perfBudget;
  const sav = await api("GET", "/savings", requesterToken);
  evidence.savings = sav.json.savings;
  const claimable = sav.json.savings.filter((s) => s.claimable === true);
  if (claimable.length !== 1) throw Error("expected exactly one claimable savings record, got " + claimable.length);
  pass("savings records: one claimable realized record, others explicitly unclaimable", { records: sav.json.savings.length, claimable: claimable.length });
  evidence.finishedAt = new Date().toISOString();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT, JSON.stringify(evidence, null, 2));
  console.log("ORBIT TESTNET LIFECYCLE PASSED");
} catch (e) {
  evidence.error = String(e?.stack || e);
  evidence.finishedAt = new Date().toISOString();
  try { mkdirSync(OUT_DIR, { recursive: true }); writeFileSync(OUT, JSON.stringify(evidence, null, 2)); } catch {}
  fail("testnet lifecycle", String(e?.message || e));
  console.error((app?.__log || "") + (merchant?.__log || ""));
  process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  try { merchant?.kill(); } catch {}
  await pause(500);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
