// Integration test: bounded rate limiting returns 429 + Retry-After on
// externally accessible procurement endpoints (process-local enforcement).
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const PG_PORT = 55477, APP_PORT = 3323;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-rl-"));
const db = new PGlite(join(dir, "pg"));
await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 8 });
await socket.start();
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const run = (args, extra = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...env, DATABASE_URL: DB_URL, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", (code) => resolve({ code, out }));
});
let app;
try {
  assert.equal((await run(["migrate.mjs"])).code, 0);
  const token = randomBytes(32).toString("hex");
  assert.equal((await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: "org-rl", ORBIT_PROCUREMENT_ACTOR: "rl-agent", ORBIT_PROCUREMENT_ROLE: "requester", ORBIT_PROCUREMENT_TOKEN: token })).code, 0);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL, ORBIT_RL_GENERAL_PER_MIN: "3", ORBIT_RL_SENSITIVE_PER_MIN: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }
  const call = (method, path, body) => fetch(BASE + "/api/procurement" + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await call("GET", "/whoami")).status);
  assert.deepEqual(statuses, [200, 200, 200, 429], "general actor bucket should allow 3 then 429");
  const limited = await call("GET", "/whoami");
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) >= 1, "Retry-After header present");
  assert.equal((await limited.json()).error, "rate limit exceeded");
  // Sensitive endpoint bucket: separate actor so general bucket does not mask it.
  const token2 = randomBytes(32).toString("hex");
  assert.equal((await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: "org-rl", ORBIT_PROCUREMENT_ACTOR: "rl-agent-2", ORBIT_PROCUREMENT_ROLE: "requester", ORBIT_PROCUREMENT_TOKEN: token2 })).code, 0);
  const call2 = (method, path, body) => fetch(BASE + "/api/procurement" + path, { method, headers: { authorization: "Bearer " + token2, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const body = { capabilityId: "weather.current", taskSpec: {}, acceptanceCriteria: { validatorId: "weather-json-v1" }, budgetUsd: "0.01", policy: { minEvidence: 5, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["mpp"], approvalThresholdUsd: "0.01", maxAttempts: 1 } };
  const first = await call2("POST", "/requisitions", body);
  assert.equal(first.status, 201);
  const second = await call2("POST", "/requisitions", body);
  assert.equal(second.status, 429);
  const unauth = await fetch(BASE + "/api/procurement/whoami");
  assert.equal(unauth.status, 401, "unauthenticated requests still 401 before rate bucket");
  console.log("ORBIT RATE LIMIT API TESTS PASSED");
} catch (e) {
  console.error("ORBIT RATE LIMIT API TEST FAILED:", e);
  process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  await pause(400);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
