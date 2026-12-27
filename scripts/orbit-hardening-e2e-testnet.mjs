// Orbit Final Hardening — Genuine Controlled Stellar Testnet E2E Experiment:
// - Phase A: Authoritative server-observed x402 + MPP purchases (non-custodial two-step)
//            with Ed25519 merchant attestation (MERCHANT_SIGNED + serverObserved: true)
// - Phase B: Real Soroban OrbitEvidenceRegistry deployment on Stellar Testnet,
//            commitment registration, independent verification, tamper detection,
//            revocation, and supersession
// - Phase C/E: Multi-agent cross-org learning with distinct testnet keypairs
//              (team-operated controlled experiment; zero mainnet spend).

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { Mppx, stellar as mppStellar } from "@stellar/mpp/charge/client";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { createEd25519Signer } from "@x402/stellar";
import * as x402Wire from "@x402/core/http";
import {
  computeScopeCommitment,
  computeSettlementRef,
  deployEvidenceRegistry,
  revokeEvidenceCommitment,
  supersedeEvidenceCommitment,
  verifyEvidenceCommitment,
} from "../app/orbit-lib/soroban-registry.ts";
import { privateKeyFromSeedHex, verifySignedEvidenceEnvelope } from "../app/orbit-lib/observer.ts";

const PG_PORT = 55481;
const APP_PORT = 3329;
const MERCHANT_PORT = 4321;
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PG_PORT}/postgres`;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const ASSET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const WASM_PATH = "contracts/evidence-registry/target/wasm32v1-none/release/orbit_evidence_registry.wasm";
const OUT_DIR = "docs/orbit/final-hardening/evidence";
const OUT_FILE = `${OUT_DIR}/hardening-testnet-evidence.json`;
const BUNDLE_FILE = `${OUT_DIR}/sample-evidence-bundle.json`;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "orbit-hardening-e2e-"));
const db = new PGlite(join(dir, "pg"));
await db.waitReady;
const socket = new PGLiteSocketServer({ db, host: "127.0.0.1", port: PG_PORT, maxConnections: 12 });
await socket.start();

const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DEMO_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];

const run = (args, extra = {}) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: { ...env, DATABASE_URL: DB_URL, ...extra },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("exit", (code) => resolve({ code, out }));
  });

async function fundTestnet(kp) {
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`, { signal: AbortSignal.timeout(45000) });
      if (res.ok) return;
    } catch {}
    await pause(1500);
  }
  throw new Error(`Friendbot failed for ${kp.publicKey()}`);
}

let app;
let merchant;
let appLog = "";

const evidence = {
  mode: "controlled_testnet_hardened",
  startedAt: new Date().toISOString(),
  network: "stellar:testnet",
  expenditure: "disposable Friendbot testnet XLM only; $0 mainnet funds",
  disclosure:
    "Team-operated controlled testnet experiment with logically separated Stellar keypairs (Agent A, Agent B, Merchant, Registry Attester). Demonstrates authentic server-observed x402 & MPP purchases, merchant Ed25519 signatures, and live Soroban commitment registry operations. Not external commercial market validation.",
  soroban: {},
  cases: [],
  checks: [],
};

const pass = (name, detail) => {
  evidence.checks.push({ name, ok: true, detail });
  console.log("PASS", name, detail ? JSON.stringify(detail).slice(0, 220) : "");
};

try {
  // 1. Migrate & provision two logically distinct organizations
  if ((await run(["migrate.mjs"])).code !== 0) throw new Error("migrate failed");
  const tokens = {
    aReq: randomBytes(32).toString("hex"),
    aApp: randomBytes(32).toString("hex"),
    bReq: randomBytes(32).toString("hex"),
    bApp: randomBytes(32).toString("hex"),
  };
  for (const [org, name, role, token] of [
    ["org-alpha", "agent-alpha", "requester", tokens.aReq],
    ["org-alpha", "approver-alpha", "approver", tokens.aApp],
    ["org-beta", "agent-beta", "requester", tokens.bReq],
    ["org-beta", "approver-beta", "approver", tokens.bApp],
  ]) {
    const r = await run(["scripts/orbit-provision.mjs"], {
      ORBIT_PROCUREMENT_ORG: org,
      ORBIT_PROCUREMENT_ACTOR: name,
      ORBIT_PROCUREMENT_ROLE: role,
      ORBIT_PROCUREMENT_TOKEN: token,
    });
    if (r.code !== 0) throw new Error("provision failed: " + r.out);
  }

  // 2. Fund distinct disposable testnet keypairs (Agent A, Agent B, Merchant, Sponsor, Registry Attester)
  const payerA = Keypair.random();
  const payerB = Keypair.random();
  const recipient = Keypair.random();
  const sponsor = Keypair.random();
  const attester = Keypair.random();
  await Promise.all([fundTestnet(payerA), fundTestnet(payerB), fundTestnet(recipient), fundTestnet(sponsor), fundTestnet(attester)]);
  evidence.accounts = {
    payerA: payerA.publicKey(),
    payerB: payerB.publicKey(),
    merchantRecipient: recipient.publicKey(),
    registryAttester: attester.publicKey(),
    note: "Disposable Stellar Testnet accounts; secret keys used in-process only and never written to disk.",
  };
  pass("distinct disposable testnet accounts funded", { payerA: payerA.publicKey(), payerB: payerB.publicKey(), attester: attester.publicKey() });

  // 3. Deploy real Soroban OrbitEvidenceRegistry contract to Stellar Testnet
  const wasmBytes = readFileSync(WASM_PATH);
  const deployed = await deployEvidenceRegistry({
    deployerSecret: attester.secret(),
    wasmBytes,
  });
  evidence.soroban = {
    contractId: deployed.contractId,
    wasmHash: deployed.wasmHash,
    wasmBytes: wasmBytes.byteLength,
    uploadTxHash: deployed.uploadTxHash,
    deployTxHash: deployed.deployTxHash,
    deployLedger: deployed.ledger,
    deployFeeStroops: deployed.totalFeeStroops,
    contractExplorerUrl: `https://stellar.expert/explorer/testnet/contract/${deployed.contractId}`,
    deployExplorerUrl: `https://stellar.expert/explorer/testnet/tx/${deployed.deployTxHash}`,
  };
  pass("Soroban OrbitEvidenceRegistry deployed to Stellar Testnet", { contractId: deployed.contractId, ledger: deployed.ledger });

  // 4. Generate merchant Ed25519 signing seed & pin its public key in offers
  const merchantSeed = randomBytes(32).toString("hex");
  const { publicKeyHex: merchantPubHex } = privateKeyFromSeedHex(merchantSeed);
  const observerSeed = randomBytes(32).toString("hex");

  const meta = (atomic) => ({
    expectedSettlement: { asset: ASSET, recipient: recipient.publicKey(), atomic },
    merchantPublicKey: merchantPubHex,
    label: "controlled team testnet merchant (Ed25519 signed)",
  });
  const offersFile = join(dir, "offers.json");
  writeFileSync(
    offersFile,
    JSON.stringify([
      {
        id: "offer-budget-cheap",
        supplierId: "budget-forecast",
        supplierName: "Budget Forecast (controlled low-cost, invalid-route demo)",
        origin: `http://127.0.0.1:${MERCHANT_PORT}`,
        capabilityId: "weather.current",
        acceptanceValidatorId: "weather-json-v1",
        method: "GET",
        route: "/mpp/invalid",
        priceMicros: "2000",
        feesMicros: "0",
        network: "stellar:testnet",
        protocol: "mpp",
        asset: ASSET,
        recipient: recipient.publicKey(),
        source: "controlled-testnet",
        metadata: meta("20000"),
      },
      {
        id: "offer-northstar-reliable",
        supplierId: "northstar-forecast",
        supplierName: "Northstar Forecast (controlled reliable)",
        origin: `http://127.0.0.1:${MERCHANT_PORT}`,
        capabilityId: "weather.current",
        acceptanceValidatorId: "weather-json-v1",
        method: "GET",
        route: "/x402/forecast",
        priceMicros: "3000",
        feesMicros: "0",
        network: "stellar:testnet",
        protocol: "x402",
        asset: ASSET,
        recipient: recipient.publicKey(),
        source: "controlled-testnet",
        metadata: meta("30000"),
      },
    ]),
  );
  if ((await run(["scripts/orbit-seed-offers.mjs", offersFile])).code !== 0) throw new Error("seed offers failed");

  // 5. Start controlled merchant (with Ed25519 attestation signing) & Orbit Next.js server
  merchant = spawn(process.execPath, ["examples/merchant.mjs"], {
    env: {
      ...env,
      DEMO_SPONSOR: sponsor.secret(),
      DEMO_RECIPIENT: recipient.publicKey(),
      DEMO_PORT: String(MERCHANT_PORT),
      DEMO_X402_AMOUNT: "30000",
      DEMO_MPP_AMOUNT: "0.002",
      DEMO_MERCHANT_SIGNING_SEED: merchantSeed,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await Promise.race([once(merchant.stdout, "data"), pause(8000)]);

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], {
    env: {
      ...env,
      DATABASE_URL: DB_URL,
      ORBIT_ALLOW_LOOPBACK_SUPPLIERS: "1",
      ORBIT_OBSERVER_SIGNING_SEED: observerSeed,
      ORBIT_REGISTRY_CONTRACT_ID: deployed.contractId,
      ORBIT_REGISTRY_ATTESTER_SECRET: attester.secret(),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  app.stdout.on("data", (d) => (appLog += d));
  app.stderr.on("data", (d) => (appLog += d));
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`${BASE}/api/v1/health`)).ok) break;
    } catch {}
    await pause(300);
  }
  pass("Orbit app and signed testnet merchant started");

  const api = async (method, path, token, body) => {
    const res = await fetch(`${BASE}/api/procurement${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text };
  };

  // Helper: sign a server-observed challenge locally (non-custodial!)
  async function signChallengeLocally(protocol, challengeHeader, challengeTerms, supplierUrl, payerKp) {
    if (protocol === "mpp") {
      const syntheticRes = new Response(null, { status: 402, headers: { "www-authenticate": challengeHeader } });
      const client = Mppx.create({
        polyfill: false,
        methods: [mppStellar.charge({ secretKey: payerKp.secret() })],
      });
      return await client.createCredential(syntheticRes);
    }
    const client = new ExactStellarScheme(createEd25519Signer(payerKp.secret(), "stellar:testnet"));
    const accepted = challengeTerms.accepts[0];
    const signed = await client.createPaymentPayload(2, accepted);
    return x402Wire.encodePaymentSignatureHeader({
      ...signed,
      accepted,
      resource: {
        url: supplierUrl,
        description: challengeTerms.resource?.description ?? "Forecast",
        mimeType: challengeTerms.resource?.mimeType ?? "application/json",
      },
    });
  }

  const criteria = {
    validatorId: "weather-json-v1",
    criteriaVersion: 1,
    http: { statuses: [200], contentTypes: ["application/json"] },
    json: {
      requiredFields: ["temperature", "unit"],
      fieldTypes: { temperature: "number", unit: "string" },
      numericRanges: { temperature: { min: -100, max: 150 } },
    },
    assertions: [{ path: "unit", op: "in", value: ["C", "F"] }],
    latency: { maxMs: 20000 },
  };
  const policy = {
    minEvidence: 2,
    allowedNetworks: ["stellar:testnet"],
    allowedProtocols: ["x402", "mpp"],
    approvalThresholdUsd: "1",
    maxAttempts: 2,
    allowExploration: true,
    explorationCapUsd: "0.01",
    dailyBudgetUsd: "1",
  };

  async function executeObservedPurchase({ buyerOrg, agent, reqTok, appTok, payerKp, offerId, expectedAcceptance, label }) {
    const req = await api("POST", "/requisitions", reqTok, {
      capabilityId: "weather.current",
      taskSpec: { text: "Get current weather conditions for Austin, Texas", controlledTestnet: true },
      acceptanceCriteria: criteria,
      budgetUsd: "0.01",
      maxAttempts: 2,
      policy,
    });
    if (req.status !== 201) throw new Error("requisition failed: " + req.text);
    const reqId = req.json.requisition.id;
    const dec = await api("POST", `/requisitions/${reqId}/decide`, reqTok, { discoverAgent402: false, useSharedEvidence: true });
    if (dec.status !== 200) throw new Error("decide failed: " + dec.text);
    const ord = await api("POST", `/requisitions/${reqId}/orders`, reqTok, { offerId });
    if (ord.status !== 201) throw new Error("order failed: " + ord.text);
    const orderId = ord.json.order.id;
    let approvalToken;
    if (ord.json.order.status === "pending_approval") {
      const ap = await api("POST", `/orders/${orderId}/approve`, appTok, {});
      if (ap.status !== 200) throw new Error("approve failed: " + ap.text);
      approvalToken = ap.json.approvalToken;
    }

    // Step 1: Server directly fetches 402 challenge from supplier
    const ch = await api("POST", `/orders/${orderId}/execute-observed`, reqTok, approvalToken ? { approvalToken } : {});
    if (ch.status !== 201 || ch.json.phase !== "challenge_observed") throw new Error("observed challenge failed: " + ch.text);

    // Buyer signs payment locally (non-custodial)
    const paymentHeader = await signChallengeLocally(
      ch.json.protocol,
      ch.json.challengeHeader,
      ch.json.challengeTerms,
      ch.json.supplierUrl,
      payerKp,
    );

    // Step 2: Server sends paid request directly to supplier, observes raw bytes, verifies Stellar settlement & merchant sig, anchors on Soroban
    const res = await api("POST", `/orders/${orderId}/execute-observed`, reqTok, {
      challengeId: ch.json.challengeId,
      paymentHeader,
      shareToNetwork: true,
      anchorOnSoroban: true,
    });
    if (res.status !== 201 || res.json.phase !== "settled_and_observed") throw new Error("observed settle failed: " + res.text);
    if (res.json.acceptance !== expectedAcceptance) throw new Error(`unexpected acceptance ${res.json.acceptance}`);
    if (res.json.serverObserved !== true || res.json.merchantSigned !== true) throw new Error("expected serverObserved & merchantSigned");
    if (res.json.evidenceClass !== "MERCHANT_SIGNED") throw new Error("expected MERCHANT_SIGNED evidenceClass");
    if (!res.json.soroban?.txHash) throw new Error("expected Soroban commitment anchoring receipt");

    const record = {
      label,
      buyerOrg,
      agent,
      payer: payerKp.publicKey(),
      supplierId: offerId === "offer-budget-cheap" ? "budget-forecast" : "northstar-forecast",
      protocol: ch.json.protocol,
      settlementTxHash: res.json.settlement.transaction,
      settlementLedger: res.json.settlement.ledger,
      settlementExplorerUrl: `https://stellar.expert/explorer/testnet/tx/${res.json.settlement.transaction}`,
      acceptance: res.json.acceptance,
      evidenceClass: res.json.evidenceClass,
      serverObserved: res.json.serverObserved,
      merchantSigned: res.json.merchantSigned,
      evidenceDigest: res.json.canonicalEvidence.evidenceDigest,
      sorobanTxHash: res.json.soroban.txHash,
      sorobanLedger: res.json.soroban.ledger,
      sorobanExplorerUrl: res.json.soroban.explorerUrl,
      sharedObservationId: res.json.sharedObservation?.id ?? null,
    };
    evidence.cases.push(record);
    pass(label, { tx: record.settlementTxHash.slice(0, 14), sorobanTx: record.sorobanTxHash.slice(0, 14), class: record.evidenceClass });
    return { record, fullResponse: res.json };
  }

  // 6. Execute genuine server-observed MPP (invalid) and x402 (acceptable) purchases by Agent A
  const c1 = await executeObservedPurchase({
    buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, payerKp: payerA,
    offerId: "offer-budget-cheap", expectedAcceptance: "invalid",
    label: "Agent A · Budget Forecast · Server-Observed MPP · Invalid · Soroban Anchored",
  });
  await executeObservedPurchase({
    buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, payerKp: payerA,
    offerId: "offer-budget-cheap", expectedAcceptance: "invalid",
    label: "Agent A · Budget Forecast · Second Server-Observed MPP · Invalid · Soroban Anchored",
  });
  const c3 = await executeObservedPurchase({
    buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, payerKp: payerA,
    offerId: "offer-northstar-reliable", expectedAcceptance: "acceptable",
    label: "Agent A · Northstar Forecast · Server-Observed x402 · Acceptable · Soroban Anchored",
  });
  await executeObservedPurchase({
    buyerOrg: "org-alpha", agent: "agent-alpha", reqTok: tokens.aReq, appTok: tokens.aApp, payerKp: payerA,
    offerId: "offer-northstar-reliable", expectedAcceptance: "acceptable",
    label: "Agent A · Northstar Forecast · Second Server-Observed x402 · Acceptable · Soroban Anchored",
  });

  // 7. Agent B cold start without shared evidence -> INSUFFICIENT_EVIDENCE; with shared evidence -> recommends Northstar
  const reqNo = await api("POST", "/requisitions", tokens.bReq, {
    capabilityId: "weather.current", taskSpec: { text: "Austin weather" }, acceptanceCriteria: criteria,
    budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false },
  });
  const decNo = await api("POST", `/requisitions/${reqNo.json.requisition.id}/decide`, tokens.bReq, { discoverAgent402: false, useSharedEvidence: false });
  if (decNo.json.decision.status !== "INSUFFICIENT_EVIDENCE") throw new Error("expected cold-start abstention");
  pass("Agent B cold start without shared evidence abstains", { status: decNo.json.decision.status });

  const reqYes = await api("POST", "/requisitions", tokens.bReq, {
    capabilityId: "weather.current", taskSpec: { text: "Austin weather" }, acceptanceCriteria: criteria,
    budgetUsd: "0.01", maxAttempts: 2, policy: { ...policy, allowExploration: false },
  });
  const decYes = await api("POST", `/requisitions/${reqYes.json.requisition.id}/decide`, tokens.bReq, { discoverAgent402: false, useSharedEvidence: true });
  if (decYes.json.decision.recommendedOfferId !== "offer-northstar-reliable") throw new Error("expected Agent B to recommend Northstar");
  pass("Agent B uses Agent A server-observed evidence to recommend Northstar", {
    matched: decYes.json.sharedIntelligence.observationsMatched,
    reputationState: decYes.json.sharedIntelligence.reputationBySupplier?.["northstar-forecast"]?.state,
  });

  // 8. Agent B executes its own server-observed x402 purchase with distinct payerB
  const c5 = await executeObservedPurchase({
    buyerOrg: "org-beta", agent: "agent-beta", reqTok: tokens.bReq, appTok: tokens.bApp, payerKp: payerB,
    offerId: "offer-northstar-reliable", expectedAcceptance: "acceptable",
    label: "Agent B · Northstar Forecast · Server-Observed x402 · Acceptable · Soroban Anchored",
  });

  // 9. Independent Soroban verification (separate client, zero DB/API) + tamper detection
  const validVerify = await verifyEvidenceCommitment({ contractId: deployed.contractId, commitmentHex: c3.record.evidenceDigest });
  if (!validVerify.exists || !validVerify.active || validVerify.state !== "Active") throw new Error("expected active on-chain commitment");
  pass("Independent Soroban verification confirmed Active commitment on Testnet", { ledger: validVerify.ledgerSequence, attester: validVerify.attester });

  const tamperedEnvelope = structuredClone(c3.fullResponse.canonicalEvidence);
  tamperedEnvelope.record.validationResult = "invalid";
  const offChainTamper = verifySignedEvidenceEnvelope(tamperedEnvelope);
  const tamperedDigest = createHash("sha256").update(JSON.stringify(tamperedEnvelope.record)).digest("hex");
  const onChainTamper = await verifyEvidenceCommitment({ contractId: deployed.contractId, commitmentHex: tamperedDigest });
  if (offChainTamper.valid !== false || onChainTamper.exists !== false) throw new Error("expected tamper detection");
  pass("Tampered evidence rejected off-chain and not found on Soroban", { offChainErrors: offChainTamper.errors, onChainExists: onChainTamper.exists });

  // 10. Revocation & Supersession on Stellar Testnet
  const revTx = await revokeEvidenceCommitment({
    contractId: deployed.contractId,
    attesterSecret: attester.secret(),
    commitmentHex: c1.record.evidenceDigest,
    reason: "demonstration_revocation_audit",
  });
  const afterRev = await verifyEvidenceCommitment({ contractId: deployed.contractId, commitmentHex: c1.record.evidenceDigest });
  if (!afterRev.exists || afterRev.active !== false || afterRev.state !== "Revoked") throw new Error("expected Revoked on-chain state");
  pass("Soroban revocation verified on Stellar Testnet", { txHash: revTx.txHash, state: afterRev.state });

  const newCommit = createHash("sha256").update(`supersede:${c5.record.evidenceDigest}`).digest("hex");
  const supTx = await supersedeEvidenceCommitment({
    contractId: deployed.contractId,
    attesterSecret: attester.secret(),
    oldCommitmentHex: c5.record.evidenceDigest,
    newCommitmentHex: newCommit,
    settlementRefHex: computeSettlementRef(c5.record.settlementTxHash),
    scopeCommitmentHex: computeScopeCommitment({
      capabilityId: "weather.current", validatorId: "weather-json-v1", criteriaHash: c5.fullResponse.canonicalEvidence.record.frozenCriteriaDigest,
      network: "stellar:testnet", protocol: "x402",
    }),
  });
  const afterSupOld = await verifyEvidenceCommitment({ contractId: deployed.contractId, commitmentHex: c5.record.evidenceDigest });
  const afterSupNew = await verifyEvidenceCommitment({ contractId: deployed.contractId, commitmentHex: newCommit });
  if (afterSupOld.state !== "Superseded" || afterSupOld.supersededBy !== newCommit || !afterSupNew.active || afterSupNew.revision !== 2) {
    throw new Error("expected Superseded -> Active revision 2");
  }
  pass("Soroban supersession verified on Stellar Testnet", { txHash: supTx.txHash, oldState: afterSupOld.state, newRevision: afterSupNew.revision });

  // Export standalone verifiable evidence bundle for c3 (Active on-chain!)
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    BUNDLE_FILE,
    JSON.stringify(
      {
        description: "Standalone verifiable Orbit procurement evidence bundle (Active on Stellar Testnet Soroban Registry). Run: node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json",
        soroban: {
          contractId: deployed.contractId,
          txHash: c3.record.sorobanTxHash,
          ledger: c3.record.sorobanLedger,
          explorerUrl: c3.record.sorobanExplorerUrl,
        },
        envelope: c3.fullResponse.canonicalEvidence,
      },
      null,
      2,
    ),
  );

  evidence.soroban.verificationDemo = {
    activeCommitment: c3.record.evidenceDigest,
    activeVerification: validVerify,
    tamperedDetection: { offChainErrors: offChainTamper.errors, onChainExists: onChainTamper.exists },
    revocation: { commitment: c1.record.evidenceDigest, txHash: revTx.txHash, ledger: revTx.ledger, explorerUrl: revTx.explorerUrl, verifiedState: afterRev.state },
    supersession: { oldCommitment: c5.record.evidenceDigest, newCommitment: newCommit, txHash: supTx.txHash, ledger: supTx.ledger, explorerUrl: supTx.explorerUrl, oldState: afterSupOld.state, newRevision: afterSupNew.revision },
  };
  evidence.summary = {
    purchases: evidence.cases.length,
    serverObservedCount: evidence.cases.filter((c) => c.serverObserved).length,
    merchantSignedCount: evidence.cases.filter((c) => c.merchantSigned).length,
    sorobanAnchoredCount: evidence.cases.filter((c) => c.sorobanTxHash).length,
    protocols: [...new Set(evidence.cases.map((c) => c.protocol))],
    contractId: deployed.contractId,
    ledgerRange: [
      Math.min(...evidence.cases.map((c) => c.settlementLedger)),
      Math.max(...evidence.cases.map((c) => c.sorobanLedger), supTx.ledger),
    ],
  };
  evidence.finishedAt = new Date().toISOString();
  writeFileSync(OUT_FILE, JSON.stringify(evidence, null, 2));
  console.log("ORBIT HARDENING TESTNET E2E PASSED", JSON.stringify(evidence.summary));
} catch (e) {
  evidence.error = String(e?.stack || e);
  evidence.finishedAt = new Date().toISOString();
  try {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(OUT_FILE, JSON.stringify(evidence, null, 2));
  } catch {}
  console.error("ORBIT HARDENING TESTNET E2E FAILED", e);
  console.error(appLog.slice(-1500));
  process.exitCode = 1;
} finally {
  try { app?.kill(); } catch {}
  try { merchant?.kill(); } catch {}
  await pause(500);
  try { await socket.stop(); } catch {}
  try { await db.close(); } catch {}
}
