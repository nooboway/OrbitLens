// Dependency degradation / operational readiness tests (Phase II).
// Verifies procurement fails closed without a database while the legacy health
// contract stays intact, and that free supplier discovery outages degrade to
// local offers with explicit warnings rather than blocking decisions.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-degraded-"));
const evidence = { checks: [], timestamp: new Date().toISOString() };
const pass = (name, detail) => { console.log("PASS", name, detail ? JSON.stringify(detail).slice(0, 220) : ""); evidence.checks.push({ name, ok: true, detail }); };
const baseEnv = { ...process.env };
for (const k of Object.keys(baseEnv)) if (/^(ORBIT_|DATABASE_URL|VERCEL_|AGENT402_)/.test(k)) delete baseEnv[k];
const run = (args, extra = {}, envBase = baseEnv) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...envBase, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", (code) => resolve({ code, out }));
});
async function startApp(port, extraEnv = {}) {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env: { ...baseEnv, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/v1/health`)).ok) break; } catch {} await pause(300); }
  return { app, log: () => log };
}
const servers = [];
let socket = null, db = null;
try {
  // 1. No database configured: procurement fails closed 503, legacy health stays archive mode.
  const noDb = await startApp(3321);
  servers.push(noDb);
  const who = await fetch("http://127.0.0.1:3321/api/procurement/whoami", { headers: { authorization: "Bearer anything" } });
  assert.equal(who.status, 503);
  const whoJson = await who.json();
  assert.match(whoJson.error, /database unavailable/);
  const legacyHealth = await (await fetch("http://127.0.0.1:3321/api/v1/health")).json();
  assert.equal(legacyHealth.mode, "archive");
  pass("procurement fails closed with 503 when database is not configured; legacy /api/v1/health contract preserved", { procurementStatus: who.status, legacyHealth });
  noDb.app.kill();

  // 2. DB available, Agent402 discovery endpoint unreachable: decision still works with local offers and warnings.
  const PG_PORT = 55476, APP_PORT = 3322;
  const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
  db = new PGlite(join(dir, "pg"));
  await db.waitReady;
  socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 8 });
  await socket.start();
  assert.equal((await run(["migrate.mjs"], { DATABASE_URL: DB_URL })).code, 0, "migrate failed");
  const token = randomBytes(32).toString("hex");
  assert.equal((await run(["scripts/orbit-provision.mjs"], { DATABASE_URL: DB_URL, ORBIT_PROCUREMENT_ORG: "org-degraded", ORBIT_PROCUREMENT_ACTOR: "buyer", ORBIT_PROCUREMENT_ROLE: "requester", ORBIT_PROCUREMENT_TOKEN: token })).code, 0);
  const offersFile = join(dir, "offers.json");
  writeFileSync(offersFile, JSON.stringify([{
    id: "local-offer", supplierId: "local-supplier", supplierName: "Local Operator Offer", origin: "http://127.0.0.1:4319",
    capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", method: "GET", route: "/mpp/forecast",
    priceMicros: "2000", feesMicros: "0", network: "stellar:testnet", protocol: "mpp", source: "controlled-testnet",
  }]));
  assert.equal((await run(["scripts/orbit-seed-offers.mjs", offersFile], { DATABASE_URL: DB_URL })).code, 0);
  const degraded = await startApp(APP_PORT, { DATABASE_URL: DB_URL, AGENT402_BASE_URL: "http://127.0.0.1:9" });
  servers.push(degraded);
  const call = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${APP_PORT}/api/procurement${path}`, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  const req = await call("POST", "/requisitions", {
    capabilityId: "weather.current", taskSpec: { text: "weather" }, acceptanceCriteria: { validatorId: "weather-json-v1", json: { requiredFields: ["temperature", "unit"] } },
    budgetUsd: "0.01", maxAttempts: 2,
    policy: { minEvidence: 5, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["mpp"], approvalThresholdUsd: "0.01", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.005", dailyBudgetUsd: "0.02" },
  });
  assert.equal(req.status, 201, JSON.stringify(req.json));
  const decided = await call("POST", `/requisitions/${req.json.requisition.id}/decide`, { discoverAgent402: true });
  assert.equal(decided.status, 200, JSON.stringify(decided.json));
  assert.equal(decided.json.decision.recommendedOfferId, "local-offer");
  assert.equal(decided.json.discovery.offersFound, 0);
  assert.ok(decided.json.discovery.warnings.some((w) => w.includes("Discovery request failed")), JSON.stringify(decided.json.discovery.warnings));
  assert.equal(decided.json.discovery.staleFallback, false);
  evidence.discoveryDegraded = decided.json.discovery;
  pass("supplier discovery outage degrades to local offers with explicit warnings; decision still produced", { recommended: decided.json.decision.recommendedOfferId, warnings: decided.json.discovery.warnings });
  // Unknown/wrong network in degraded mode unchanged.
  assert.equal((await fetch(`http://127.0.0.1:${APP_PORT}/api/procurement/whoami`)).status, 401);
  pass("authentication remains required even when external discovery is unavailable");
  degraded.app.kill();
  mkdirSync("docs/orbit/phase-iii/evidence", { recursive: true });
  writeFileSync("docs/orbit/phase-iii/evidence/degraded-dependencies.json", JSON.stringify(evidence, null, 2));
  console.log("ORBIT DEGRADED DEPENDENCY TESTS PASSED");
} catch (e) {
  console.error("ORBIT DEGRADED TEST FAILED:", e);
  for (const s of servers) console.error(s.log().slice(-800));
  process.exitCode = 1;
} finally {
  for (const s of servers) { try { s.app.kill(); } catch {} }
  await pause(400);
  try { await socket?.stop(); } catch {}
  try { await db?.close(); } catch {}
}
