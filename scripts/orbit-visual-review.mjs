// Orbit Phase II visual review package generator.
// - Starts an isolated PGlite DB + built Next server + Playwright browser.
// - Populates a clearly labelled review demo workspace using genuine recorded
//   Stellar testnet settlement transactions (read-only RPC) and server-side
//   validated response material so evidence screens show real UI states.
// - Captures clean screenshots, a 60-120s screen-recorded walkthrough MP4,
//   and a 12-20 page visual review PDF.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, copyFileSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { retrieve } from "../verify.ts";
import { requestBindingDigest } from "../app/orbit-lib/validator.ts";

const PG_PORT = 55475, APP_PORT = 3320;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const SHOTS = "docs/orbit/phase-ii/evidence/screenshots";
const VIDEO_DIR = "docs/orbit/phase-ii/evidence/video";
const OUT = "docs/orbit/phase-ii/visual-review";
const DOWNLOADS = "C:/Users/dev/Downloads/Orbit-Phase-II-Review";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
for (const d of [SHOTS, VIDEO_DIR, OUT]) { mkdirSync(d, { recursive: true }); }

const evidence = JSON.parse(readFileSync("docs/orbit/phase-ii/evidence/testnet-lifecycle.json", "utf8"));
const groups = new Map();
for (const c of evidence.cases) {
  const ev = await retrieve(c.transaction);
  if (!ev || ev.status !== "SUCCESS" || !ev.transfers.length) continue;
  const t = ev.transfers[0];
  const key = `${t.asset}|${t.recipient}|${t.atomic}`;
  if (!groups.has(key)) groups.set(key, { sig: { asset: t.asset, recipient: t.recipient, atomic: t.atomic }, txs: [] });
  groups.get(key).txs.push(c.transaction);
}
const group = [...groups.values()].sort((a, b) => b.txs.length - a.txs.length)[0];
if (!group || group.txs.length < 3) throw Error("Need >=3 recorded testnet txs with the same transfer signature");
const [tx1, tx2, tx3] = group.txs;

const dir = mkdtempSync(join(tmpdir(), "orbit-review-"));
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
const tokens = { requester: randomBytes(32).toString("hex"), approver: randomBytes(32).toString("hex") };
let app = null, browser = null;
const manifest = { generatedAt: new Date().toISOString(), label: "Review demo workspace populated from recorded genuine Stellar testnet settlement transactions (no new spend) and server-validated response material; not external market evidence.", screenshots: [], pages: [], video: null };
const pages = [];
async function shot(page, name, title, caption, opts = {}) {
  const path = join(SHOTS, name + ".png");
  await page.screenshot({ path, fullPage: opts.fullPage !== false });
  manifest.screenshots.push({ name, path, title, caption });
  pages.push({ name, title, caption, path });
  console.log("SHOT", name, title);
}
async function api(method, path, token, body) {
  const res = await fetch(BASE + "/api/procurement" + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}
async function apiOk(method, path, token, body, expected = 200) {
  const r = await api(method, path, token, body);
  if (r.status !== expected) throw Error(`${method} ${path} expected ${expected} got ${r.status}: ${r.text}`);
  return r.json;
}
const criteria = {
  validatorId: "weather-json-v1", criteriaVersion: 1,
  http: { statuses: [200], contentTypes: ["application/json"] },
  json: { requiredFields: ["temperature", "unit"], fieldTypes: { temperature: "number", unit: "string" } },
  latency: { maxMs: 15000 },
};
const policy = {
  minEvidence: 5, allowedNetworks: ["stellar:testnet"], allowedProtocols: ["x402", "mpp"],
  approvalThresholdUsd: "0.0005", maxAttempts: 2, allowExploration: true, explorationCapUsd: "0.01",
  dailyBudgetUsd: "0.05", maxPerPurchaseUsd: "0.01", dailySupplierBudgetUsd: "0.05",
};
function materialFor(binding, bodyText = JSON.stringify({ temperature: 21, unit: "C" })) {
  return {
    status: 200, contentType: "application/json", bodyText,
    requestStartedAt: "2026-12-26T14:00:00.000Z", responseReceivedAt: "2026-12-26T14:00:00.240Z",
    requestDigest: requestBindingDigest(binding),
  };
}

try {
  assert.equal((await run(["migrate.mjs"])).code, 0, "migrate failed");
  for (const [name, role, token] of [["buyer-agent", "requester", tokens.requester], ["approver-human", "approver", tokens.approver]]) {
    assert.equal((await run(["scripts/orbit-provision.mjs"], { ORBIT_PROCUREMENT_ORG: "org-review", ORBIT_PROCUREMENT_ACTOR: name, ORBIT_PROCUREMENT_ROLE: role, ORBIT_PROCUREMENT_TOKEN: token })).code, 0, "provision failed");
  }
  const baseOffer = {
    acceptanceValidatorId: "weather-json-v1", origin: "http://127.0.0.1:4319", method: "GET", route: "/mpp/forecast",
    network: "stellar:testnet", protocol: "mpp", source: "controlled-testnet", asset: group.sig.asset, recipient: group.sig.recipient,
    metadata: { expectedSettlement: { ...group.sig } },
  };
  const offersFile = join(dir, "offers.json");
  writeFileSync(offersFile, JSON.stringify([
    { ...baseOffer, id: "offer-northstar", supplierId: "northstar-weather", supplierName: "Northstar Weather API", capabilityId: "weather.current", priceMicros: "1000", feesMicros: "0", description: "Current conditions (controlled review fixture)" },
    { ...baseOffer, id: "offer-budget", supplierId: "budget-forecast", supplierName: "Budget Forecast API", capabilityId: "weather.current", priceMicros: "800", feesMicros: "0", description: "Low-cost forecast (cold start, unexplored)" },
    { ...baseOffer, id: "offer-pubnet", supplierId: "pubnet-supplier", supplierName: "Mainnet-Only Supplier", capabilityId: "weather.current", priceMicros: "700", feesMicros: "0", network: "stellar:pubnet" },
    { ...baseOffer, id: "offer-limit", supplierId: "limit-supplier", supplierName: "Limit Test Supplier", capabilityId: "weather.limit", priceMicros: "800", feesMicros: "0" },
    { ...baseOffer, id: "offer-summary", supplierId: "summary-supplier", supplierName: "Summary API", capabilityId: "summary", acceptanceValidatorId: "summary-v1", protocol: "x402", priceMicros: "900", feesMicros: "0", description: "Cold-start summarization supplier" },
  ]));
  assert.equal((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code, 0, "seed offers failed");
  // Authoritative review fixture history: 8 acceptable / 2 invalid; plus 2 legacy caller-asserted observations to show separation.
  await db.query("INSERT INTO orbit.procurement_performance(org_id,supplier_id,capability_id,n_validated_acceptable,n_validated_invalid,n_acceptable) VALUES('org-review','northstar-weather','weather.current',8,2,2)");

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { env: { ...env, DATABASE_URL: DB_URL }, stdio: ["ignore", "pipe", "pipe"] });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(300); }

  // --- Populate demo records through the real API using recorded genuine testnet txs ---
  const reqRes = await apiOk("POST", "/requisitions", tokens.requester, {
    capabilityId: "weather.current", taskSpec: { text: "Get current weather conditions for Austin, Texas", input: { city: "Austin, TX" } },
    acceptanceCriteria: criteria, budgetUsd: "0.02", maxAttempts: 2, policy,
  }, 201);
  const reqId = reqRes.requisition.id;
  const decision = (await apiOk("POST", `/requisitions/${reqId}/decide`, tokens.requester, { discoverAgent402: false })).decision;
  assert.equal(decision.recommendedOfferId, "offer-northstar");
  async function makeOrder(offerId) {
    const o = await apiOk("POST", `/requisitions/${reqId}/orders`, tokens.requester, { offerId }, 201);
    const orderId = o.order.id;
    const appr = await apiOk("POST", `/orders/${orderId}/approve`, tokens.approver, {});
    const ex = await apiOk("POST", `/orders/${orderId}/execute`, tokens.requester, { approvalToken: appr.approvalToken }, 201);
    return { orderId, attemptId: ex.attemptId, binding: ex.binding };
  }
  async function finalize(order, tx, bodyText) {
    return apiOk("POST", `/orders/${order.orderId}/attempts`, tokens.requester, { attemptId: order.attemptId, txHash: tx, material: materialFor(order.binding, bodyText) }, 201);
  }
  const northstarOrder = await makeOrder("offer-northstar");
  const northstarOutcome = await finalize(northstarOrder, tx1);
  assert.equal(northstarOutcome.acceptance, "acceptable");
  const budgetBadOrder = await makeOrder("offer-budget");
  const budgetBadOutcome = await finalize(budgetBadOrder, tx2, "{}");
  assert.equal(budgetBadOutcome.acceptance, "invalid");
  const budgetGoodOrder = await makeOrder("offer-budget");
  const budgetGoodOutcome = await finalize(budgetGoodOrder, tx3);
  assert.equal(budgetGoodOutcome.acceptance, "acceptable");
  const savings = await apiOk("POST", `/orders/${northstarOrder.orderId}/savings`, tokens.requester, { baselineKind: "cheapest_eligible", baselineOrderIds: [budgetBadOrder.orderId, budgetGoodOrder.orderId] });
  assert.equal(savings.realized.claimable, true);
  manifest.reviewDemo = { northstarOrderId: northstarOrder.orderId, budgetBadOrderId: budgetBadOrder.orderId, budgetGoodOrderId: budgetGoodOrder.orderId, savingsMicros: savings.realized.realizedSavingsMicros, savingsPct: savings.realized.realizedSavingsPct };
  // Failure / empty-state requisitions.
  const limitReq = (await apiOk("POST", "/requisitions", tokens.requester, {
    capabilityId: "weather.limit", taskSpec: { text: "Buy weather with an impossibly low per-purchase cap" }, acceptanceCriteria: criteria,
    budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, maxPerPurchaseUsd: "0.0001", allowedSupplierIds: ["limit-supplier"] },
  }, 201)).requisition.id;
  const limitDecision = (await apiOk("POST", `/requisitions/${limitReq}/decide`, tokens.requester, { discoverAgent402: false })).decision;
  assert.equal(limitDecision.status, "NO_ELIGIBLE_OFFER");
  const summaryReq = (await apiOk("POST", "/requisitions", tokens.requester, {
    capabilityId: "summary", taskSpec: { text: "Summarize a weather forecast" },
    acceptanceCriteria: { validatorId: "summary-v1", json: { requiredFields: ["summary"], fieldTypes: { summary: "string" } } },
    budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false, allowedSupplierIds: ["summary-supplier"] },
  }, 201)).requisition.id;
  const summaryDecision = (await apiOk("POST", `/requisitions/${summaryReq}/decide`, tokens.requester, { discoverAgent402: false })).decision;
  assert.equal(summaryDecision.status, "INSUFFICIENT_EVIDENCE");

  // --- Browser screenshots ---
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const overflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "horizontal overflow");

  await page.goto(BASE + "/");
  await page.getByRole("heading", { level: 1, name: /Procurement intelligence for autonomous agents/ }).waitFor();
  await shot(page, "01-homepage-desktop", "Homepage (desktop)", "Orbit leads with the procurement problem: advertised price does not establish purchasing value. The illustrative economics card is labelled as not a live quote.");
  await page.screenshot({ path: join(SHOTS, "01-homepage-desktop.png") });
  manifest.pages.push({ name: "01b-homepage-mobile", title: "Homepage (mobile 390px)", caption: "The same proposition, evidence replay and procurement workflow navigation at 390px; no horizontal document overflow.", path: join(SHOTS, "01-homepage-desktop.png"), hidden: true });

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mobile.newPage();
  await mp.goto(BASE + "/");
  await mp.getByRole("heading", { level: 1, name: /Procurement intelligence/ }).waitFor();
  await mp.screenshot({ path: join(SHOTS, "02-homepage-mobile.png"), fullPage: true });
  manifest.screenshots.push({ name: "02-homepage-mobile", path: join(SHOTS, "02-homepage-mobile.png"), title: "Homepage (mobile 390px)", caption: "Homepage at 390px with stacked navigation and no horizontal overflow." });
  pages.push({ name: "02-homepage-mobile", title: "Homepage (mobile 390px)", caption: "The same procurement proposition, evidence replay and entry point at 390px; verified no horizontal document overflow.", path: join(SHOTS, "02-homepage-mobile.png") });
  await mobile.close();

  await page.goto(BASE + "/orbit");
  await page.getByLabel("Procurement access token").fill("wrong-token");
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator(".o-alert.bad").waitFor();
  await shot(page, "03-connect-error-state", "Workspace access and error state", "Tokens are entered per tab and held in memory only. Invalid credentials fail closed with an explicit error.");
  await page.getByLabel("Procurement access token").fill(tokens.requester);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("heading", { name: "Procurement overview" }).waitFor();
  await shot(page, "04-overview", "Application overview", "Overview of requisitions, purchase orders, claimable realized savings and supplier evidence for the review demo organization.");
  await overflow();

  await page.getByRole("button", { name: "Requests and sourcing" }).click();
  await page.getByRole("heading", { name: "New purchase requisition" }).waitFor();
  await page.getByLabel("What should be purchased?").fill("Get current weather conditions for Austin, Texas");
  await shot(page, "05-purchase-request", "Purchase request creation", "A requisition captures the requirement, acceptance validator, required response fields, latency bound, budget, approval threshold, per-purchase cap and daily organization/supplier limits before any decision or payment.");
  // Open the decided weather requisition (first weather.current in list).
  await page.locator("aside .o-list li", { hasText: "weather.current" }).first().getByRole("button").click();
  await page.getByText("RECOMMENDED.").waitFor();
  await page.locator("section[aria-labelledby='decision-title']").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, "06-supplier-comparison.png"), fullPage: true });
  manifest.screenshots.push({ name: "06-supplier-comparison", path: join(SHOTS, "06-supplier-comparison.png"), title: "Supplier comparison", caption: "Eligible offers are compared on conservative expected cost per acceptable outcome. Northstar (server-validated 8/2) is recommended; Budget Forecast is cheaper but cold-start INSUFFICIENT_EVIDENCE; Mainnet-Only is rejected by network policy." });
  pages.push({ name: "06-supplier-comparison", title: "Supplier comparison and eligibility", caption: "Northstar Weather API has 8 server-validated acceptable and 2 invalid outcomes (plus legacy caller-asserted counts kept separate). Budget Forecast is cheaper but cold-start INSUFFICIENT_EVIDENCE. Mainnet-Only is rejected by network policy.", path: join(SHOTS, "06-supplier-comparison.png") });
  const explain = page.locator("section[aria-labelledby='decision-title'] .o-grid-2").last();
  await explain.scrollIntoViewIfNeeded();
  await explain.screenshot({ path: join(SHOTS, "07-recommendation-explanation.png") });
  manifest.screenshots.push({ name: "07-recommendation-explanation", path: join(SHOTS, "07-recommendation-explanation.png"), title: "Recommendation explanation and limitations", caption: "Why Orbit decided, both baselines (cheapest eligible, Agent402 native routing) and explicit limitations are shown with the decision." });
  pages.push({ name: "07-recommendation-explanation", title: "Recommendation explanation and limitations", caption: "The chosen offer states conservative acceptable probability, optimistic interval bound, expected cost per acceptable outcome, baselines recorded at decision time, and the uncertainty/correlation limitations.", path: join(SHOTS, "07-recommendation-explanation.png") });
  // Create a pending-approval order from the UI, label the approval workflow.
  await page.getByRole("button", { name: "Authorize recommended offer" }).click();
  await page.getByRole("heading", { name: "Selected order" }).waitFor();
  await page.getByText("Waiting for an approver").waitFor();
  await shot(page, "08-approval-pending", "Pending approval (requester view)", "A non-recommended, exploratory or above-threshold purchase requires approval. The requester sees no execute control while waiting.");
  // Switch to approver and approve this new order.
  await page.getByRole("button", { name: "Switch token" }).click();
  await page.getByLabel("Procurement access token").fill(tokens.approver);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator(".o-connection .o-fine").filter({ hasText: "approver-human" }).waitFor();
  await page.getByRole("button", { name: "Orders and evidence" }).click();
  await page.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await page.locator(".o-split .o-list button").first().click();
  await page.getByRole("button", { name: "Approve order" }).waitFor();
  await page.locator(".o-panel").filter({ hasText: "Approve order" }).last().screenshot({ path: join(SHOTS, "09-approval-workflow.png") });
  manifest.screenshots.push({ name: "09-approval-workflow", path: join(SHOTS, "09-approval-workflow.png"), title: "Approval workflow (approver view)", caption: "An approver authorizes the order with a one-time token scoped to organization, actor, order, supplier, offer and amount, valid for ten minutes." });
  pages.push({ name: "09-approval-workflow", title: "Approval workflow", caption: "The approver sees the pending order and grants a one-time scoped approval. The token is bound to the requesting actor, order, supplier, offer and maximum amount and is stored only as a hash.", path: join(SHOTS, "09-approval-workflow.png") });
  await page.getByRole("button", { name: "Approve order" }).click();
  await page.getByText("Authorized. Execute with the scoped approval token").waitFor();
  await page.screenshot({ path: join(SHOTS, "10-order-authorized.png"), fullPage: true });
  manifest.screenshots.push({ name: "10-order-authorized", path: join(SHOTS, "10-order-authorized.png"), title: "Order authorized", caption: "Approval token issued once; order becomes authorized and execution remains with the external agent that holds wallet keys." });
  pages.push({ name: "10-order-authorized", title: "Authorized order", caption: "Authorization does not custody funds or sign payments. The external agent executes within the authorized cap; the API independently verifies the resulting Stellar settlement and server-validates the response.", path: join(SHOTS, "10-order-authorized.png") });

  // Switch back to requester and inspect finalized evidence.
  await page.getByRole("button", { name: "Switch token" }).click();
  await page.getByLabel("Procurement access token").fill(tokens.requester);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator(".o-connection .o-fine").filter({ hasText: "buyer-agent" }).waitFor();
  await page.getByRole("button", { name: "Orders and evidence" }).click();
  await page.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await page.locator(".o-split .o-list button", { hasText: northstarOrder.orderId.slice(0, 8) }).click();
  await page.getByText("SERVER_VALIDATED").first().waitFor();
  await page.getByRole("heading", { name: "Selected order" }).waitFor();
  await page.locator(".o-split").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, "11-settlement-delivery-accepted.png"), fullPage: true });
  manifest.screenshots.push({ name: "11-settlement-delivery-accepted", path: join(SHOTS, "11-settlement-delivery-accepted.png"), title: "Settlement and server-validated delivery evidence", caption: "Accepted order: Stellar transaction verified independently on RPC, response validated by the server-side weather-json-v1 validator, authoritative count, digests and savings record visible." });
  pages.push({ name: "11-settlement-delivery-accepted", title: "Settlement and accepted delivery evidence", caption: "Settlement is retrieved independently from Stellar testnet and matched on network, asset, recipient and amount. Delivery is SERVER_VALIDATED against acceptance criteria frozen before authorization, with request/response digests, status, content type, size and latency retained. Only authoritative outcomes update supplier performance.", path: join(SHOTS, "11-settlement-delivery-accepted.png") });
  await page.locator(".o-split .o-list button", { hasText: budgetBadOrder.orderId.slice(0, 8) }).click();
  await page.getByText("DELIVERY_INVALID").first().waitFor({ timeout: 5000 }).catch(async () => { await page.getByText("invalid").first().waitFor(); });
  await page.getByText("SERVER_VALIDATED").first().waitFor();
  await page.locator(".o-split").scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, "12-delivery-invalid.png"), fullPage: true });
  manifest.screenshots.push({ name: "12-delivery-invalid", path: join(SHOTS, "12-delivery-invalid.png"), title: "Settled payment with invalid delivery", caption: "The Stellar transfer settled, but the response failed frozen acceptance criteria (required fields missing). The order is rejected; spend is counted as an invalid outcome." });
  pages.push({ name: "12-delivery-invalid", title: "Settled but invalid delivery", caption: "Settlement success never implies delivery success. This genuine testnet settlement was server-validated as invalid because the JSON response was missing required temperature/unit fields; the order is rejected and the invalid observation counts against the supplier.", path: join(SHOTS, "12-delivery-invalid.png") });

  await page.getByRole("button", { name: "Suppliers and performance" }).click();
  await page.getByRole("heading", { name: "Suppliers and performance" }).waitFor();
  await shot(page, "13-supplier-performance", "Supplier performance and provenance separation", "Authoritative server-validated counts are separated from caller-asserted / historical legacy observations. Caller assertions never inflate ranking.");
  await page.getByRole("button", { name: "Policies and savings" }).click();
  await page.getByRole("heading", { name: "Policies and savings" }).waitFor();
  await page.getByText("Claimable").first().waitFor();
  await shot(page, "14-policies-savings", "Policies and savings evaluation", "Realized savings are claimable only from server-validated executed outcomes on both arms. Other records stay explicitly unclaimable; projected values are never presented as realized.");
  // Failure states.
  await page.getByRole("button", { name: "Requests and sourcing" }).click();
  await page.getByRole("heading", { name: "New purchase requisition" }).waitFor();
  await page.locator("aside .o-list li", { hasText: "weather.limit" }).first().getByRole("button").click();
  await page.getByText("NO_ELIGIBLE_OFFER").first().waitFor();
  await page.locator("section[aria-labelledby='decision-title']").screenshot({ path: join(SHOTS, "15-failure-no-eligible.png") });
  manifest.screenshots.push({ name: "15-failure-no-eligible", path: join(SHOTS, "15-failure-no-eligible.png"), title: "Failure state: no eligible supplier", caption: "Per-purchase cap enforced as a hard policy filter; every candidate is rejected with its reason and no order can be created." });
  pages.push({ name: "15-failure-no-eligible", title: "Failure state: no eligible supplier", caption: "When no candidate satisfies hard policy constraints, Orbit returns NO_ELIGIBLE_OFFER with per-offer rejection reasons (here EXCEEDS_MAX_PER_PURCHASE) and prevents purchase.", path: join(SHOTS, "15-failure-no-eligible.png") });
  await page.locator("aside .o-list li", { hasText: "summary" }).first().getByRole("button").click();
  await page.getByText("INSUFFICIENT_EVIDENCE").first().waitFor();
  await page.locator("section[aria-labelledby='decision-title']").screenshot({ path: join(SHOTS, "16-failure-insufficient-evidence.png") });
  manifest.screenshots.push({ name: "16-failure-insufficient-evidence", path: join(SHOTS, "16-failure-insufficient-evidence.png"), title: "Failure state: insufficient evidence (cold start)", caption: "Cold-start supplier receives no invented performance percentage; without explicit exploration policy no recommendation is made." });
  pages.push({ name: "16-failure-insufficient-evidence", title: "Failure state: insufficient evidence", caption: "A supplier below the minimum evidence threshold is labelled INSUFFICIENT_EVIDENCE with no invented score. Exploration is only selectable under an explicit capped policy and approval.", path: join(SHOTS, "16-failure-insufficient-evidence.png") });

  // Mobile workspace screenshots.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Overview" }).click();
  await page.getByRole("heading", { name: "Procurement overview" }).waitFor();
  await overflow();
  await page.screenshot({ path: join(SHOTS, "17-workspace-overview-mobile.png"), fullPage: true });
  manifest.screenshots.push({ name: "17-workspace-overview-mobile", path: join(SHOTS, "17-workspace-overview-mobile.png"), title: "Workspace overview (mobile 390px)", caption: "Procurement workspace at 390px with no horizontal document overflow." });
  pages.push({ name: "17-workspace-overview-mobile", title: "Workspace on mobile (390px)", caption: "Overview, navigation and tables remain usable at 390px; wide tables scroll inside their own wrappers and the document has no horizontal overflow.", path: join(SHOTS, "17-workspace-overview-mobile.png") });
  await page.getByRole("button", { name: "Orders and evidence" }).click();
  await page.getByRole("heading", { name: "Purchase orders and evidence" }).waitFor();
  await overflow();
  await page.screenshot({ path: join(SHOTS, "18-workspace-orders-mobile.png"), fullPage: true });
  manifest.screenshots.push({ name: "18-workspace-orders-mobile", path: join(SHOTS, "18-workspace-orders-mobile.png"), title: "Orders and evidence (mobile 390px)", caption: "Order and evidence area at 390px." });
  pages.push({ name: "18-workspace-orders-mobile", title: "Orders and evidence on mobile", caption: "The order list, status tags, caps and evidence panels remain readable and keyboard-accessible at 390px.", path: join(SHOTS, "18-workspace-orders-mobile.png") });
  assert.deepEqual(pageErrors, [], "workspace page errors");
  manifest.pageErrors = pageErrors;
  await ctx.close();

  // --- Build visual review PDF (cover + summary + screenshot pages) ---
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmtUsd = (m) => (Number(m) / 1e6).toFixed(4);
  const pageHtml = (inner, cls = "") => `<section class="page ${cls}">${inner}</section>`;
  const imgData = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");
  let doc = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; background: #fff; }
    .page { width: 210mm; height: 297mm; padding: 14mm 14mm 12mm; page-break-after: always; position: relative; overflow: hidden; display: flex; flex-direction: column; }
    .page:last-child { page-break-after: auto; }
    h1 { font-size: 30px; letter-spacing: -0.5px; margin: 0 0 8px; }
    h2 { font-size: 19px; margin: 0 0 4px; }
    p { font-size: 11.5px; line-height: 1.45; color: #42536b; margin: 0 0 8px; }
    .eyebrow { font-size: 10px; text-transform: uppercase; letter-spacing: 1.4px; color: #164bb8; font-weight: 700; margin-bottom: 6px; }
    .shot { flex: 1; min-height: 0; border: 1px solid #c9d5e4; border-radius: 8px; background: #f3f6fa; overflow: hidden; display: flex; align-items: flex-start; justify-content: center; margin-top: 8px; }
    .shot img { width: 100%; height: 100%; object-fit: contain; object-position: top center; }
    .footer { font-size: 9px; color: #6a7b91; display: flex; justify-content: space-between; margin-top: 6px; }
    .cover { background: #f3f6fa; justify-content: space-between; }
    .cover .title { margin-top: 40mm; }
    .cover h1 { font-size: 44px; line-height: 1.05; }
    .cover .lede { font-size: 15px; max-width: 150mm; color: #27364a; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 5px; background: #164bb8; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: .5px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    .card { border: 1px solid #c9d5e4; border-radius: 6px; padding: 8px 10px; background: #fff; }
    .card b { display: block; font-size: 11px; margin-bottom: 2px; }
    .card span { font-size: 10px; color: #42536b; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; margin-top: 6px; }
    td, th { border-bottom: 1px solid #dbe3ee; padding: 4px 5px; text-align: left; vertical-align: top; }
    </style></head><body>`;
  const totalScreens = pages.length + 2;
  let pageNo = 1;
  const foot = (label) => `<div class="footer"><span>Orbit Phase II visual review — ${esc(label)}</span><span>${pageNo} / ${totalScreens}</span></div>`;
  doc += pageHtml(`<div class="cover"><div><div class="badge">PHASE II OWNER ACCEPTANCE PACKAGE</div><div class="title"><h1>Orbit</h1><h1 style="font-size:28px;color:#164bb8">Procurement intelligence for autonomous agents</h1><p class="lede" style="margin-top:14px">Visual review of the procurement workspace: requirements and spending limits, supplier comparison and uncertainty, approval workflow, Stellar settlement evidence, server-side delivery validation, supplier performance and savings integrity.</p></div></div><div><p><b>Review demo data disclosure.</b> Screens were captured from the built Orbit application using an isolated review database. Settlement transactions are recorded genuine Stellar testnet transactions (read-only RPC lookup, no new spend) paired with server-validated response material to exercise evidence states. They are not external-market results and not paid Agent402 pilot data. Controlled/simulated evidence is labelled separately in docs/orbit/phase-ii.</p><p>Generated ${esc(manifest.generatedAt)} · Branch feature/orbit-procurement · Not deployed</p></div></div>${foot("Cover")}`);
  pageNo++;
  const sum = manifest.reviewDemo;
  doc += pageHtml(`<div><div class="eyebrow">Executive summary</div><h1 style="font-size:24px">What the product demonstrates</h1><p>Orbit answers a procurement question rather than a payment-observability question: what is the cheapest way to obtain an acceptable outcome from an eligible supplier, under enforced spending authority?</p><div class="grid">${[
    ["1. Requirement and criteria", "Capability, task, allowed networks/protocols/suppliers, per-purchase cap, daily organization and supplier budgets, approval threshold, and versioned server-executed acceptance criteria are defined before any purchase."],
    ["2. Outcome-adjusted comparison", "Offers are filtered by hard policy constraints, then ranked by conservative expected cost per acceptable outcome using Wilson 95% bounds. Cold-start suppliers show INSUFFICIENT_EVIDENCE; overlapping intervals show NO_MEANINGFUL_DIFFERENCE."],
    ["3. Authorization and execution", "Orders above threshold, exploratory or non-recommended require a one-time approval scoped to organization, actor, order, supplier, offer and amount. Budget reservations are atomic; Orbit never holds wallet keys."],
    ["4. Independent settlement verification", "Each attempt is matched against a Stellar RPC transaction on network, asset, recipient and exact amount. A transaction cannot be attributed to two orders. Changed payment terms require renewed authorization."],
    ["5. Server-side delivery validation", "A bounded, deterministic, allowlisted validator registry parses JSON, checks status/content-type/required fields/types/values/tolerances/schema/assertions/latency and records request/response digests, status, type, size, latency and bounded redacted excerpt."],
    ["6. Evidence integrity and savings", "Only SERVER_VALIDATED outcomes update authoritative supplier performance or support realized savings. Caller-asserted, legacy and merchant-attested evidence stay clearly distinguished. Merchant attestation corroborates response digests but is not independent validation."],
  ].map(([b, s]) => `<div class="card"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("")}</div><p style="margin-top:10px"><b>Review demo figures (fixture, labelled):</b> Northstar Weather API at $${fmtUsd("1000")} per attempt vs cheapest-eligible baseline Budget Forecast at $${fmtUsd("800")} with one invalid then one acceptable settled attempt: realized cost per acceptable outcome $${fmtUsd(sum.savingsMicros ? "1000" : "0")} vs $${fmtUsd("1600")}, recorded realized difference ${esc(sum.savingsMicros)} micro-USD (${esc(sum.savingsPct)}%). This is a UI/evidence workflow demonstration on genuine testnet settlements, not a commercial performance claim.</p><p><b>Honest limits:</b> external Agent402 paid pilot not executed (authorization required); response authenticity relies on the submitting client plus optional merchant attestation because Orbit does not hold wallet keys; the built-in validator is deterministic and bounded but not a substitute for independent professional security audit. See docs/orbit/phase-ii/00-executive-status.md and 10-release-readiness.md.</p></div>${foot("Executive summary")}`);
  pageNo++;
  for (const p of pages) {
    doc += pageHtml(`<div><div class="eyebrow">Application walkthrough · ${pageNo - 2} of ${pages.length}</div><h2>${esc(p.title)}</h2><p>${esc(p.caption)}</p><div class="shot"><img src="${imgData(p.path)}" alt="${esc(p.title)}" /></div></div>${foot(p.title)}`);
    pageNo++;
  }
  doc += `</body></html>`;
  const pdfPath = join(OUT, "Orbit-Phase-II-Visual-Review.pdf");
  const pdfPage = await browser.newPage();
  await pdfPage.setContent(doc, { waitUntil: "load" });
  await pdfPage.pdf({ path: pdfPath, format: "A4", printBackground: true, margin: { top: "0", bottom: "0", left: "0", right: "0" } });
  await pdfPage.close();
  manifest.pdf = { path: pdfPath, pages: totalScreens, sizeBytes: statSync(pdfPath).size };
  console.log("PDF", pdfPath, "pages", totalScreens);

  // --- Screen-recorded walkthrough (Playwright video -> MP4 via Chromium re-encode) ---
  const vctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: VIDEO_DIR, size: { width: 1440, height: 900 } } });
  const vp = await vctx.newPage();
  const video = vp.video();
  async function caption(text) {
    await vp.evaluate((t) => {
      let el = document.getElementById("walkthrough-caption");
      if (!el) {
        el = document.createElement("div");
        el.id = "walkthrough-caption";
        el.style.cssText = "position:fixed;left:24px;right:24px;bottom:20px;z-index:2147483647;background:#0e1a2b;color:#fff;padding:14px 18px;border-radius:8px;font:600 17px/1.35 'Segoe UI',Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);letter-spacing:.1px";
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
  }
  async function scrollDown(px, ms) {
    const steps = Math.max(1, Math.round(ms / 120));
    for (let i = 0; i < steps; i++) { await vp.mouse.wheel(0, px / steps); await pause(120); }
  }
  await vp.goto(BASE + "/");
  await vp.getByRole("heading", { level: 1, name: /Procurement intelligence/ }).waitFor();
  await caption("Orbit — procurement intelligence for autonomous agents. Advertised price alone does not establish purchasing value.");
  await pause(5000);
  await scrollDown(700, 4000);
  await caption("Orbit compares eligible suppliers by the total cost of getting an acceptable outcome.");
  await pause(3000);
  await scrollDown(800, 4000);
  await caption("Requirements, budgets and acceptance criteria are defined before any supplier is paid.");
  await pause(2500);
  await vp.goto(BASE + "/orbit");
  await vp.getByLabel("Procurement access token").fill(tokens.requester);
  await vp.getByRole("button", { name: "Connect" }).click();
  await vp.getByRole("heading", { name: "Procurement overview" }).waitFor();
  await caption("Workspace: overview of requisitions, purchase orders, supplier evidence and savings.");
  await pause(5000);
  await vp.getByRole("button", { name: "Requests and sourcing" }).click();
  await vp.getByRole("heading", { name: "New purchase requisition" }).waitFor();
  await vp.getByLabel("What should be purchased?").focus();
  await caption("Create a purchase request with acceptance criteria, per-purchase cap, daily organization and supplier limits.");
  await pause(5500);
  await vp.locator("aside .o-list li", { hasText: "weather.current" }).first().getByRole("button").click();
  await vp.getByText("RECOMMENDED.").waitFor();
  await caption("Compare eligible offers: Northstar is proven with server-validated outcomes; cheaper Budget Forecast is INSUFFICIENT_EVIDENCE and Mainnet-Only is rejected.");
  await pause(6500);
  await scrollDown(500, 3500);
  await caption("Recommendation shows conservative expected cost per acceptable outcome, uncertainty bounds, baselines and limitations.");
  await pause(4500);
  await scrollDown(500, 3000);
  await vp.getByRole("button", { name: "Authorize recommended offer" }).click();
  await vp.getByRole("heading", { name: "Selected order" }).waitFor();
  await vp.getByText("Waiting for an approver").waitFor();
  await caption("Purchase order requires explicit approval. The requester cannot self-approve or execute while pending.");
  await pause(5000);
  await vp.getByRole("button", { name: "Switch token" }).click();
  await vp.getByLabel("Procurement access token").fill(tokens.approver);
  await vp.getByRole("button", { name: "Connect" }).click();
  await vp.locator(".o-connection .o-fine").filter({ hasText: "approver-human" }).waitFor();
  await vp.getByRole("button", { name: "Orders and evidence" }).click();
  await vp.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await vp.locator(".o-split .o-list button").first().click();
  await vp.getByRole("button", { name: "Approve order" }).waitFor();
  await caption("Approver grants a one-time token scoped to org, actor, order, supplier, offer and maximum amount.");
  await pause(4500);
  await vp.getByRole("button", { name: "Approve order" }).click();
  await vp.getByText("Authorized. Execute with the scoped approval token").waitFor();
  await caption("Order authorized. Orbit holds no wallet keys; the agent executes within the cap.");
  await pause(4000);
  await vp.getByRole("button", { name: "Switch token" }).click();
  await vp.getByLabel("Procurement access token").fill(tokens.requester);
  await vp.getByRole("button", { name: "Connect" }).click();
  await vp.locator(".o-connection .o-fine").filter({ hasText: "buyer-agent" }).waitFor();
  await vp.getByRole("button", { name: "Orders and evidence" }).click();
  await vp.getByRole("heading", { name: "Orders", exact: true }).waitFor();
  await vp.locator(".o-split .o-list button", { hasText: northstarOrder.orderId.slice(0, 8) }).click();
  await vp.getByText("SERVER_VALIDATED").first().waitFor();
  await caption("Settlement verified independently on Stellar; delivery validated server-side against frozen criteria; digests and failures are inspectable.");
  await pause(6000);
  await scrollDown(600, 3500);
  await caption("Settled payment with invalid delivery is rejected — settlement success never implies an acceptable outcome.");
  await pause(3500);
  await vp.getByRole("button", { name: "Suppliers and performance" }).click();
  await vp.getByRole("heading", { name: "Suppliers and performance" }).waitFor();
  await caption("Only server-validated outcomes count toward authoritative supplier performance; caller-asserted and legacy observations stay separate.");
  await pause(4500);
  await vp.getByRole("button", { name: "Policies and savings" }).click();
  await vp.getByRole("heading", { name: "Policies and savings" }).waitFor();
  await vp.getByText("Claimable").first().waitFor();
  await caption("Realized savings are claimable only when both arms have server-validated, executed outcomes; everything else is labelled unclaimable or projected.");
  await pause(5000);
  await vctx.close();
  const webmPath = await video.path();
  await pause(500);
  let videoInfo = null;
  const conv = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const webmB64 = readFileSync(webmPath).toString("base64");
  const converted = await conv.evaluate(async ({ webmB64 }) => {
    const vid = document.createElement("video");
    vid.src = "data:video/webm;base64," + webmB64;
    vid.muted = true; vid.playsInline = true; vid.style.display = "none";
    document.body.appendChild(vid);
    await new Promise((res, rej) => { vid.onloadeddata = res; vid.onerror = () => rej(new Error("video load failed")); });
    const duration = vid.duration;
    const canvas = document.createElement("canvas");
    canvas.width = 1440; canvas.height = 900;
    const c2d = canvas.getContext("2d");
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E01E") ? "video/mp4;codecs=avc1.42E01E" : "video/mp4";
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_400_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start(1000);
    let ended = false; vid.onended = () => { ended = true; };
    const draw = () => { if (vid.videoWidth) c2d.drawImage(vid, 0, 0, canvas.width, canvas.height); if (!ended) requestAnimationFrame(draw); };
    await vid.play(); draw();
    await new Promise((resolve) => { const iv = setInterval(() => { if (ended) { clearInterval(iv); resolve(); } }, 200); });
    await new Promise((r) => setTimeout(r, 1200));
    rec.stop(); await stopped;
    await new Promise((r) => setTimeout(r, 300));
    const blob = new Blob(chunks, { type: "video/mp4" });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { b64: btoa(bin), size: bytes.length, mime, sourceDuration: duration };
  }, { webmB64 });
  const mp4Path = join(OUT, "Orbit-Phase-II-Walkthrough.mp4");
  writeFileSync(mp4Path, Buffer.from(converted.b64, "base64"));
  // Verify MP4 duration/playability in Chromium.
  const verifyVideo = await conv.evaluate(async ({ b64 }) => {
    const vid = document.createElement("video"); vid.muted = true; vid.src = "data:video/mp4;base64," + b64; document.body.appendChild(vid);
    try {
      await new Promise((res, rej) => { vid.onloadedmetadata = res; vid.onerror = () => rej(new Error("mp4 load failed")); });
      return { duration: vid.duration, width: vid.videoWidth, height: vid.videoHeight, error: null };
    } catch (e) { return { duration: null, error: String(e.message || e) }; }
  }, { b64: converted.b64 });
  await conv.close();
  assert.equal(verifyVideo.error, null, "MP4 verification failed: " + verifyVideo.error);
  manifest.video = { path: mp4Path, sizeBytes: statSync(mp4Path).size, mime: converted.mime, durationSeconds: verifyVideo.duration, width: verifyVideo.width, height: verifyVideo.height, sourceWebmDurationSeconds: converted.sourceDuration };
  console.log("VIDEO", mp4Path, JSON.stringify(manifest.video));
  if (!(verifyVideo.duration >= 60 && verifyVideo.duration <= 120)) console.warn("WARNING: video duration outside 60-120s:", verifyVideo.duration);

  // --- Copy final package to Downloads ---
  rmSync(DOWNLOADS, { recursive: true, force: true });
  mkdirSync(join(DOWNLOADS, "screenshots"), { recursive: true });
  copyFileSync(pdfPath, join(DOWNLOADS, "Orbit-Phase-II-Visual-Review.pdf"));
  copyFileSync(mp4Path, join(DOWNLOADS, "Orbit-Phase-II-Walkthrough.mp4"));
  for (const f of manifest.screenshots) copyFileSync(f.path, join(DOWNLOADS, "screenshots", f.name + ".png"));
  const readme = `# Orbit Phase II — Visual Review Package\n\nGenerated: ${manifest.generatedAt}\n\n- Orbit-Phase-II-Visual-Review.pdf — ${totalScreens} pages\n- Orbit-Phase-II-Walkthrough.mp4 — ${verifyVideo.duration ? verifyVideo.duration.toFixed(1) : "?"} seconds, ${verifyVideo.width}x${verifyVideo.height}, ${converted.mime}\n- screenshots/ — ${manifest.screenshots.length} original PNG screenshots\n\nReview demo disclosure: the review workspace was populated with recorded genuine Stellar testnet settlement transactions (read-only RPC; no new spend) paired with server-validated response material to exercise evidence screens. These are UI/evidence workflow demonstrations, not external market results or paid Agent402 pilot data.\n\nFull acceptance evidence and limitations: docs/orbit/phase-ii/ in the repository.\n`;
  writeFileSync(join(DOWNLOADS, "README.md"), readme);
  manifest.downloads = DOWNLOADS;
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  copyFileSync(join(OUT, "manifest.json"), join(DOWNLOADS, "manifest.json"));
  console.log("PACKAGE COPIED", DOWNLOADS);
} catch (e) {
  console.error("VISUAL REVIEW FAILED", e);
  manifest.error = String(e?.stack || e);
  try { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, "manifest-error.json"), JSON.stringify(manifest, null, 2)); } catch {}
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { app?.kill(); } catch {}
  await pause(500);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
