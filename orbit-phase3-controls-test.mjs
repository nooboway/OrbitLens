// Phase III controls tests: rate limiter, disabled mainnet pilot controls,
// read-only Stellar mainnet settlement verification against a public tx.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { FixedWindowRateLimiter, rateLimitRulesFor } from "./app/orbit-lib/rate-limit.ts";
import { validatePilotConfig, planPilot, totals, reserveExpenditure, settleExpenditure, assertSettlementTerms } from "./app/orbit-lib/pilot-controls.ts";
import { retrieveMainnet, verifyMainnetTransfer, isValidTxHash, assertAllowedMainnetAsset, USDC_SAC_MAINNET } from "./app/orbit-lib/mainnet-verification.ts";

const example = JSON.parse(readFileSync("docs/orbit/phase-iii/experiment/mainnet-pilot-config.example.json", "utf8"));
const approved = () => ({ ...structuredClone(example), approved: true, ownerAuthorization: "OWNER-AUTH-REFERENCE-2026-12-26", expiresAt: "2027-01-15T00:00:00.000Z" });

test("fixed-window rate limiter enforces per-key limits, retry-after and bounded keys", () => {
  const rl = new FixedWindowRateLimiter(3);
  const rules = [{ key: "a", rule: { limit: 2, windowMs: 60_000 } }];
  assert.equal(rl.check(rules, 1000).allowed, true);
  assert.equal(rl.check(rules, 2000).allowed, true);
  const limited = rl.check(rules, 3000);
  assert.equal(limited.allowed, false);
  assert.ok(limited.retryAfterSeconds >= 1 && limited.retryAfterSeconds <= 58);
  assert.equal(rl.check(rules, 61001).allowed, true, "new window after expiry");
  // Pruning keeps map bounded.
  const small = new FixedWindowRateLimiter(2);
  for (let i = 0; i < 10; i++) small.check([{ key: "k" + i, rule: { limit: 1, windowMs: 1000 } }], 100 + i);
  assert.ok(small.size() <= 2);
  // Route rules include sensitive/execute buckets.
  const actor = { id: "actor1", org_id: "org1" };
  const exec = rateLimitRulesFor(actor, "POST", "orders", "execute").map((r) => r.key);
  assert.ok(exec.includes("actor:actor1:execute") && exec.includes("actor:actor1:sensitive"));
  assert.ok(!rateLimitRulesFor(actor, "GET", "whoami", undefined).some((r) => r.key.includes("sensitive")));
});

test("pilot config validation rejects unapproved, expired, wrong asset/network and over-cap suppliers", () => {
  assert.ok(validatePilotConfig(example, "2026-12-26T00:00:00.000Z").includes("CONFIG_NOT_APPROVED"));
  const ok = approved();
  assert.deepEqual(validatePilotConfig(ok, "2026-12-26T00:00:00.000Z"), []);
  const expired = { ...ok, expiresAt: "2026-01-01T00:00:00.000Z" };
  assert.ok(validatePilotConfig(expired, "2026-12-26T00:00:00.000Z").includes("CONFIG_EXPIRED_OR_INVALID"));
  const wrongAsset = { ...ok, suppliers: ok.suppliers.map((s) => ({ ...s, asset: "COTHER" })) };
  assert.ok(validatePilotConfig(wrongAsset, "2026-12-26T00:00:00.000Z").some((e) => e.startsWith("SUPPLIER_UNSUPPORTED_ASSET")));
  const wrongNet = { ...ok, suppliers: ok.suppliers.map((s) => ({ ...s, network: "stellar:testnet" })) };
  assert.ok(validatePilotConfig(wrongNet, "2026-12-26T00:00:00.000Z").some((e) => e.startsWith("SUPPLIER_WRONG_NETWORK")));
  const overCap = { ...ok, maxPerPurchaseMicros: "3000" };
  assert.ok(validatePilotConfig(overCap, "2026-12-26T00:00:00.000Z").some((e) => e.startsWith("SUPPLIER_PRICE_EXCEEDS_PER_PURCHASE")));
  assert.ok(!validatePilotConfig({ ...ok, suppliers: ok.suppliers.slice(0, 1) }, "2026-12-26T00:00:00.000Z").includes("AT_LEAST_TWO_SUPPLIERS_REQUIRED") === false);
});

test("pilot plan computes calls/costs including calibration and enforces ceilings", () => {
  const plan = planPilot(approved());
  assert.equal(plan.calibrationCalls, 40);
  assert.equal(plan.comparativeCalls, 12);
  assert.equal(plan.primaryCalls, 52);
  assert.equal(plan.expectedMicros, "288000"); // 20*(4000+8000) + 12*4000
  assert.equal(plan.worstCaseMicros, "336000"); // 240000 + 12*8000
  assert.equal(plan.withinCeiling, true);
  const tight = planPilot({ ...approved(), maxTotalMicros: "300000" });
  assert.equal(tight.withinCeiling, false);
});

test("expenditure reservations enforce per-purchase and cumulative ceilings, idempotency and outstanding-state halt", () => {
  const config = approved();
  let state = { pilotId: config.pilotId, entries: [] };
  state = reserveExpenditure(state, config, { key: "k1", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "4000" });
  assert.equal(totals(state).committedMicros, 4000n);
  assert.throws(() => reserveExpenditure(state, config, { key: "k2", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "4000" }), /BUDGET_STATE_UNCERTAIN/);
  assert.throws(() => reserveExpenditure(state, config, { key: "k1", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "4000" }), /DUPLICATE|UNCERTAIN/);
  state = settleExpenditure(state, "k1", { state: "settled", txHash: "a".repeat(64) });
  assert.equal(totals(state).spentMicros, 4000n);
  assert.throws(() => settleExpenditure(state, "k1", { state: "settled", txHash: "b".repeat(64) }), /ENTRY_NOT_RESERVED/);
  assert.throws(() => reserveExpenditure(state, config, { key: "k2", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "10001" }), /PER_PURCHASE_CEILING/);
  assert.throws(() => reserveExpenditure(state, config, { key: "k3", supplierId: "unknown", quotedMicros: "4000" }), /SUPPLIER_NOT_APPROVED/);
  const low = { ...config, maxTotalMicros: "6000" };
  assert.throws(() => reserveExpenditure(state, low, { key: "k4", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "4000" }), /CUMULATIVE_CEILING/);
  let s2 = reserveExpenditure(state, config, { key: "k5", supplierId: "api.sitecheck-api.workers.dev", quotedMicros: "4000" });
  assert.throws(() => settleExpenditure(s2, "k5", { state: "settled", actualMicros: "5000", txHash: "c".repeat(64) }), /ACTUAL_EXCEEDS_RESERVED/);
  s2 = settleExpenditure(s2, "k5", { state: "released" });
  assert.equal(totals(s2).committedMicros, 4000n);
});

test("changed supplier settlement challenge terms are rejected", () => {
  const approvedTerms = { asset: USDC_SAC_MAINNET, recipient: example.suppliers[0].recipient, atomic: "40000", network: "stellar:pubnet" };
  assert.deepEqual(assertSettlementTerms(approvedTerms, approvedTerms), []);
  assert.deepEqual(assertSettlementTerms(approvedTerms, { ...approvedTerms, recipient: example.suppliers[1].recipient }), ["CHALLENGE_RECIPIENT_CHANGED"]);
  assert.deepEqual(assertSettlementTerms(approvedTerms, { ...approvedTerms, atomic: "80000" }), ["CHALLENGE_AMOUNT_CHANGED"]);
  assert.deepEqual(assertSettlementTerms(approvedTerms, { ...approvedTerms, network: "stellar:testnet" }), ["CHALLENGE_NETWORK_CHANGED"]);
});

test("disabled mainnet runner: dry-run works and execute refuses without enablement/approval", () => {
  const dry = spawnSync(process.execPath, ["scripts/orbit-mainnet-pilot.mjs", "--dry-run", "--verify-tx", "a61d1e6c1fe98cfd53ecef2a80ac9c01c81159674f4790d987215d3e98d3da1d"], { encoding: "utf8", env: { ...process.env, ORBIT_MAINNET_PILOT_ENABLE: "" } });
  assert.equal(dry.status, 0, dry.stderr || dry.stdout);
  const report = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/mainnet-pilot-dry-run.json", "utf8"));
  assert.equal(report.mode, "dry-run");
  assert.equal(report.referenceVerification.matched, true);
  assert.equal(report.configValid, false, "unapproved example config is reported invalid");
  const execute = spawnSync(process.execPath, ["scripts/orbit-mainnet-pilot.mjs", "--execute", "--out", "docs/orbit/phase-iii/evidence/mainnet-pilot-refusal.json"], { encoding: "utf8", env: { ...process.env, ORBIT_MAINNET_PILOT_ENABLE: "" } });
  assert.equal(execute.status, 2);
  const refusal = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/mainnet-pilot-refusal.json", "utf8"));
  assert.equal(refusal.executionRefused, true);
  assert.ok(refusal.refusalReasons.includes("ORBIT_MAINNET_PILOT_ENABLE_NOT_YES"));
  assert.ok(refusal.refusalReasons.includes("LIVE_MAINNET_EXECUTION_DISABLED_PENDING_SEPARATE_OWNER_AUTHORIZATION_AND_RELEASE"));
});

test("read-only mainnet verification confirms public Stellar mainnet transaction transfer and rejects mismatches", async () => {
  const tx = "a61d1e6c1fe98cfd53ecef2a80ac9c01c81159674f4790d987215d3e98d3da1d";
  assert.equal(isValidTxHash(tx), true);
  assert.equal(isValidTxHash("not-a-hash"), false);
  assert.equal(assertAllowedMainnetAsset(USDC_SAC_MAINNET), true);
  assert.equal(assertAllowedMainnetAsset("COTHER"), false);
  const evidence = await retrieveMainnet(tx);
  assert.ok(evidence, "public mainnet tx should be retrievable from mainnet RPC");
  assert.equal(evidence.network, "stellar:pubnet");
  assert.equal(evidence.status, "SUCCESS");
  assert.equal(evidence.ledger, 66181579);
  const transfer = evidence.transfers[0];
  assert.ok(evidence.transfers.length >= 1);
  assert.equal(transfer.asset, USDC_SAC_MAINNET);
  assert.equal(transfer.recipient, "GBIX2M7HNL2G2VYU5KZ446OSN55ZWHS3WBEUP4JTLS6R34VXIGTDOAFI");
  assert.equal(transfer.atomic, "20000");
  const ok = verifyMainnetTransfer(evidence, { asset: USDC_SAC_MAINNET, recipient: transfer.recipient, atomic: transfer.atomic }, tx);
  assert.equal(ok.matched, true, ok.reasons.join(","));
  assert.equal(ok.transfer.atomic, "20000");
  const wrongAmount = verifyMainnetTransfer(evidence, { asset: USDC_SAC_MAINNET, recipient: transfer.recipient, atomic: "999999" }, tx);
  assert.equal(wrongAmount.matched, false);
  assert.ok(wrongAmount.reasons.includes("NO_MATCHING_TRANSFER"));
  const upper = verifyMainnetTransfer(evidence, { asset: USDC_SAC_MAINNET, recipient: transfer.recipient, atomic: transfer.atomic, maxAtomic: "10000" }, tx);
  assert.ok(upper.reasons.includes("AMOUNT_ABOVE_MIN") || upper.reasons.includes("AMOUNT_ABOVE_MAX"));
  await assert.rejects(() => retrieveMainnet("bad"), /Invalid transaction hash/);
  mkdirSync("docs/orbit/phase-iii/evidence", { recursive: true });
  writeFileSync("docs/orbit/phase-iii/evidence/mainnet-readonly-reference-tx.json", JSON.stringify({ retrievedAt: new Date().toISOString(), tx, evidence, verified: ok, note: "Public Stellar mainnet transaction retrieved read-only from mainnet RPC; NOT an Orbit pilot purchase." }, null, 2));
});
