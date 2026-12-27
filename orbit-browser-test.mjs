// Orbit browser acceptance test at 1440x900 and 390x844 using Playwright +
// isolated PGlite + built Next server. Saves sanitized screenshots as evidence.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const PG_PORT = 55473, APP_PORT = 3318;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-browser-"));
const SHOTS = "docs/orbit/phase-iii/evidence/browser-screenshots";
mkdirSync(SHOTS, { recursive: true });
const db = new PGlite(join(dir, "pg"));
await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 10 });
await socket.start();
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const run = (args, extra = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: process.cwd(), env: { ...env, DATABASE_URL: DB_URL, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("exit", (code) => resolve({ code, out }));
});
const requester = randomBytes(32).toString("hex"), approver = randomBytes(32).toString("hex");
let app, browser;
try {
  assert.equal((await run(["migrate.mjs"])).code, 0, "migrate failed");
  for (const [name, role, token] of [["buyer-agent", "requester", requester], ["approver-human", "approver", approver]]) {
    const r = await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: "org-1", ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token });
    assert.equal(r.code, 0, "provision failed: " + r.out);
  }
  const offersFile = join(dir, "offers.json");
  const base = { capabilityId: "weather.current", acceptanceValidatorId: "weather-json-v1", origin: "http://127.0.0.1:4319", method: "GET", network: "stellar:testnet", source: "controlled-testnet" };
  writeFileSync(offersFile, JSON.stringify([
    { ...base, id: "offer-valid", supplierId: "controlled-valid", supplierName: "Controlled Valid Supplier", route: "/x402/forecast", protocol: "x402", priceMicros: "5000", feesMicros: "0" },
    { ...base, id: "offer-cheap", supplierId: "controlled-cheap", supplierName: "Cheap Unproven Supplier", route: "/mpp/forecast", protocol: "mpp", priceMicros: "1000", feesMicros: "0" },
    { ...base, id: "offer-wrong-net", supplierId: "wrong-net", supplierName: "Wrong Network Supplier", route: "/x402/forecast", protocol: "x402", priceMicros: "500", feesMicros: "0", network: "stellar:pubnet" },
  ]));
  assert.equal((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code, 0, "seed offers failed");
  await db.query("INSERT INTO orbit.procurement_performance(org_id,supplier_id,capability_id,n_validated_acceptable,n_validated_invalid) VALUES('org-1','controlled-valid','weather.current',8,2)");
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL }, stdio: ["ignore", "pipe", "pipe"] });
  let appLog = ""; app.stdout.on("data", (d) => (appLog += d)); app.stderr.on("data", (d) => (appLog += d));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });

  // ---- Landing page at desktop + mobile ----
  for (const [label, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    const p = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(BASE + "/");
    await p.getByRole("heading", { level: 1, name: /Why should a thousand AI agents pay to learn the same thing/ }).waitFor();
    assert.match(await p.locator("body").innerText(), /Orbit turns verified purchases into collective procurement intelligence/);
    assert.match(await p.locator("#economics").innerText(), /Not a live supplier quote/);
    assert.match(await p.locator("#economics").innerText(), /INSUFFICIENT_EVIDENCE/);
    await p.getByRole("button", { name: "Delivery" }).click();
    assert.match(await p.locator(".o-replay [aria-live='polite']").innerText(), /failed the forecast check/);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "landing overflow at " + width);
    await p.screenshot({ path: `${SHOTS}/landing-${label}.png`, fullPage: true });
    assert.deepEqual(errors, [], "page errors on landing " + label);
    console.log(`PASS landing ${label} ${width}px`);
    await p.close();
  }

  // ---- Workspace desktop flow ----
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/orbit");
  await page.getByRole("heading", { name: "Open the procurement workspace" }).waitFor();
  await page.getByLabel("Procurement access token").fill("wrong-token");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator(".o-alert.bad").waitFor();
  assert.match(await page.locator(".o-alert.bad").innerText(), /invalid credential/);
  await page.getByLabel("Procurement access token").fill(requester);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("heading", { name: "Procurement overview" }).waitFor();
  const headerText = await page.locator("header").innerText();
  assert.ok(headerText.includes("buyer-agent") && headerText.includes("org-1") && headerText.includes("requester"));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "overview overflow desktop");

  await page.getByRole("button", { name: "Requests and sourcing" }).click();
  await page.getByRole("heading", { name: "New purchase requisition" }).waitFor();
  await page.getByLabel("Approval threshold (USD)").fill("0.0001");
  await page.getByLabel("Daily organization budget (USD)").fill("0.02");
  await page.getByLabel("Daily supplier budget (USD)").fill("0.02");
  await page.getByLabel("Max per purchase (USD)").fill("0.01");
  await page.getByLabel("Required response fields (comma separated)").fill("temperature,unit");
  await page.getByLabel("Max response latency (ms)").fill("15000");
  await page.getByRole("checkbox", { name: /Allow bounded cold-start exploration/ }).check();
  await page.getByRole("button", { name: "Create requisition" }).click();
  await page.getByRole("heading", { name: "Decision for weather.current" }).waitFor();
  await page.getByRole("checkbox", { name: /Include Agent402 public discovery/ }).uncheck();
  await page.getByRole("button", { name: "Discover offers and recommend" }).click();
  await page.getByText("RECOMMENDED.").waitFor();
  const decisionPanel = page.locator("section[aria-labelledby='decision-title']");
  const decisionText = await decisionPanel.innerText();
  assert.match(decisionText, /Controlled Valid Supplier/);
  assert.match(decisionText, /INSUFFICIENT_EVIDENCE/);
  assert.match(decisionText, /no performance percentage is assigned/);
  assert.match(decisionText, /NETWORK_NOT_ALLOWED:stellar:pubnet/);
  assert.match(decisionText, /Selected by lowest conservative expected cost per acceptable outcome/);
  assert.match(decisionText, /Cheapest eligible/);
  assert.match(decisionText, /Agent402 native routing/);
  assert.match(decisionText, /Limitations/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "decision overflow desktop");
  await page.screenshot({ path: `${SHOTS}/workspace-decision-desktop.png`, fullPage: true });
  console.log("PASS requisition, decision explanation, cold-start and eligibility states");

  await page.getByRole("button", { name: "Authorize recommended offer" }).click();
  await page.getByRole("heading", { name: "Purchase orders and evidence" }).waitFor();
  await page.getByRole("heading", { name: "Selected order" }).waitFor();
  await page.getByText("Waiting for an approver").waitFor();
  await page.getByText("pending_approval").first().waitFor();
  assert.match(await page.locator("main").innerText(), /Waiting for an approver/);
  console.log("PASS order created pending approval with no execute control for requester");

  // Switch to approver.
  await page.getByRole("button", { name: "Switch token" }).click();
  await page.getByLabel("Procurement access token").fill(approver);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator(".o-connection .o-fine").filter({ hasText: "approver-human" }).waitFor();
  await page.getByRole("button", { name: "Orders and evidence" }).click();
  await page.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await page.locator(".o-split .o-list button").first().click();
  await page.getByRole("button", { name: "Approve order" }).click();
  await page.locator(".o-alert.good").filter({ hasText: "Order authorized." }).waitFor();
  assert.match(await page.locator(".o-alert.good").innerText(), /Approval token/);
  await page.getByRole("heading", { name: "Selected order" }).waitFor();
  await page.getByText("Authorized. Execute with the scoped approval token").waitFor();
  assert.match(await page.locator("main").innerText(), /Authorized\. Execute with the scoped approval token/);
  await page.screenshot({ path: `${SHOTS}/workspace-order-authorized-desktop.png`, fullPage: true });
  console.log("PASS approver authorization and authorized order state");

  await page.getByRole("button", { name: "Suppliers and performance" }).click();
  await page.getByRole("heading", { name: "Suppliers and performance" }).waitFor();
  assert.match(await page.locator("main").innerText(), /controlled-valid/);
  assert.match(await page.locator("main").innerText(), /Confirmed refunds/);
  await page.getByRole("button", { name: "Policies and savings" }).click();
  await page.getByRole("heading", { name: "Policies and savings" }).waitFor();
  assert.match(await page.locator("main").innerText(), /Projected savings compare the decision estimate/);
  assert.match(await page.locator("main").innerText(), /Savings records|No savings records yet/);
  console.log("PASS suppliers and policies/savings areas render");

  // ---- Workspace mobile ----
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Overview" }).click();
  await page.getByRole("heading", { name: "Procurement overview" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "overview overflow mobile");
  await page.getByRole("button", { name: "Orders and evidence" }).click();
  await page.getByRole("heading", { name: "Purchase orders and evidence" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "orders overflow mobile");
  await page.screenshot({ path: `${SHOTS}/workspace-orders-mobile.png`, fullPage: true });
  await page.getByRole("button", { name: "Requests and sourcing" }).click();
  await page.getByRole("heading", { name: "Requests and sourcing" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "requests overflow mobile");
  console.log("PASS workspace responsive at 390px");
  assert.deepEqual(errors, [], "workspace page errors");
  await page.close();
  console.log("ORBIT BROWSER TESTS PASSED");
} catch (e) {
  console.error("ORBIT BROWSER TEST FAILED:", e);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { app?.kill(); } catch {}
  await pause(400);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
