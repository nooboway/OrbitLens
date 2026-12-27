// Orbit Phase B — Soroban Procurement Evidence Registry Client (Stellar Testnet).
//
// Provides portable, tamper-evident on-chain commitment registration,
// independent verification (zero Orbit DB dependency), revocation, and
// supersession against the deployed Soroban `OrbitEvidenceRegistry` contract.
//
// IMPORTANT LIMITATIONS:
// On-chain commitments prove commitment existence, attester authorization,
// ledger-anchored timestamping, and revocation/supersession state. They do NOT
// prove truthfulness of off-chain validation, independent human identity, or
// Sybil resistance. No sensitive supplier payloads or buyer org names go on-chain.

import { createHash } from "node:crypto";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "stellar-ledger-sdk";
import { stableStringify } from "./engine.ts";

export const SOROBAN_TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const REGISTRY_SCHEMA_VERSION = 1;

export interface SorobanVerificationStatus {
  exists: boolean;
  active: boolean;
  state: "Active" | "Revoked" | "Superseded" | "NotFound";
  schemaVersion: number;
  attester: string | null;
  ledgerSequence: number;
  ledgerTimestamp: number;
  revision: number;
  supersededBy: string | null;
  contractId: string;
  rpcEndpoint: string;
}

export interface SorobanTxReceipt {
  txHash: string;
  ledger: number;
  feeStroops: string;
  contractId: string;
  explorerUrl: string;
}

export function hexToBytes32(hex: string): Buffer {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error(`Expected 64-char hex BytesN<32>, got length ${clean.length}`);
  }
  return Buffer.from(clean, "hex");
}

/**
 * Compute privacy-preserving scope commitment (SHA-256 of canonical scope + optional salt).
 * Never publishes raw capability descriptions, prices, or buyer organization names on-chain.
 */
export function computeScopeCommitment(params: {
  capabilityId: string;
  validatorId: string;
  criteriaHash: string;
  network: string;
  protocol: string;
  saltHex?: string;
}): string {
  return createHash("sha256")
    .update(
      stableStringify({
        v: REGISTRY_SCHEMA_VERSION,
        capabilityId: params.capabilityId,
        validatorId: params.validatorId,
        criteriaHash: params.criteriaHash,
        network: params.network,
        protocol: params.protocol,
        ...(params.saltHex ? { salt: params.saltHex } : {}),
      }),
    )
    .digest("hex");
}

/** Compute 32-byte settlement commitment from a 64-char Stellar tx hash. */
export function computeSettlementRef(txHash: string): string {
  if (/^[0-9a-f]{64}$/i.test(txHash.trim())) return txHash.trim().toLowerCase();
  return createHash("sha256").update(txHash).digest("hex");
}

async function waitForTx(server: rpc.Server, hash: string, maxPolls = 30): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  for (let i = 0; i < maxPolls; i++) {
    const res = await server.getTransaction(hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return res;
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Soroban transaction failed on-chain: ${hash}`);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error(`Timed out waiting for Soroban transaction: ${hash}`);
}

async function submitAndWait(
  server: rpc.Server,
  signer: Keypair,
  op: xdr.Operation,
): Promise<{ txHash: string; ledger: number; feeStroops: string; result: rpc.Api.GetSuccessfulTransactionResponse }> {
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(op)
    .setTimeout(60)
    .build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);
  const feeStroops = prepared.fee;
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") {
    throw new Error(`Soroban sendTransaction ERROR: ${JSON.stringify(sent.errorResult ?? sent)}`);
  }
  const result = await waitForTx(server, sent.hash);
  return { txHash: sent.hash, ledger: result.ledger, feeStroops, result };
}

/** Upload WASM and deploy a fresh instance of OrbitEvidenceRegistry on Stellar Testnet. */
export async function deployEvidenceRegistry(params: {
  deployerSecret: string;
  wasmBytes: Buffer;
  rpcEndpoint?: string;
}): Promise<{ contractId: string; wasmHash: string; uploadTxHash: string; deployTxHash: string; ledger: number; totalFeeStroops: string }> {
  const server = new rpc.Server(params.rpcEndpoint ?? SOROBAN_TESTNET_RPC);
  const signer = Keypair.fromSecret(params.deployerSecret);

  // 1. Upload WASM
  const uploadOp = Operation.uploadContractWasm({ wasm: params.wasmBytes });
  const uploaded = await submitAndWait(server, signer, uploadOp);
  const wasmHashBuf = scValToNative(uploaded.result.returnValue!) as Buffer;
  const wasmHash = Buffer.from(wasmHashBuf).toString("hex");

  // 2. Create contract instance
  const createOp = Operation.createCustomContract({
    address: Address.fromString(signer.publicKey()),
    wasmHash: Buffer.from(wasmHash, "hex"),
  });
  const created = await submitAndWait(server, signer, createOp);
  const contractId = Address.fromScVal(created.result.returnValue!).toString();

  return {
    contractId,
    wasmHash,
    uploadTxHash: uploaded.txHash,
    deployTxHash: created.txHash,
    ledger: created.ledger,
    totalFeeStroops: (BigInt(uploaded.feeStroops) + BigInt(created.feeStroops)).toString(),
  };
}

/** Register a procurement evidence commitment on Stellar Testnet. */
export async function registerEvidenceCommitment(params: {
  contractId: string;
  attesterSecret: string;
  commitmentHex: string;
  settlementRefHex: string;
  scopeCommitmentHex: string;
  schemaVersion?: number;
  rpcEndpoint?: string;
}): Promise<SorobanTxReceipt> {
  const server = new rpc.Server(params.rpcEndpoint ?? SOROBAN_TESTNET_RPC);
  const signer = Keypair.fromSecret(params.attesterSecret);
  const contract = new Contract(params.contractId);
  const op = contract.call(
    "register",
    Address.fromString(signer.publicKey()).toScVal(),
    nativeToScVal(hexToBytes32(params.commitmentHex), { type: "bytes" }),
    nativeToScVal(params.schemaVersion ?? REGISTRY_SCHEMA_VERSION, { type: "u32" }),
    nativeToScVal(hexToBytes32(params.settlementRefHex), { type: "bytes" }),
    nativeToScVal(hexToBytes32(params.scopeCommitmentHex), { type: "bytes" }),
  );
  const res = await submitAndWait(server, signer, op);
  return {
    txHash: res.txHash,
    ledger: res.ledger,
    feeStroops: res.feeStroops,
    contractId: params.contractId,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${res.txHash}`,
  };
}

/** Revoke an existing commitment on Stellar Testnet (attester-authorized). */
export async function revokeEvidenceCommitment(params: {
  contractId: string;
  attesterSecret: string;
  commitmentHex: string;
  reason: string;
  rpcEndpoint?: string;
}): Promise<SorobanTxReceipt> {
  const server = new rpc.Server(params.rpcEndpoint ?? SOROBAN_TESTNET_RPC);
  const signer = Keypair.fromSecret(params.attesterSecret);
  const contract = new Contract(params.contractId);
  const reasonHash = createHash("sha256").update(params.reason).digest();
  const op = contract.call(
    "revoke",
    Address.fromString(signer.publicKey()).toScVal(),
    nativeToScVal(hexToBytes32(params.commitmentHex), { type: "bytes" }),
    nativeToScVal(reasonHash, { type: "bytes" }),
  );
  const res = await submitAndWait(server, signer, op);
  return {
    txHash: res.txHash,
    ledger: res.ledger,
    feeStroops: res.feeStroops,
    contractId: params.contractId,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${res.txHash}`,
  };
}

/** Atomically supersede an active commitment with a new revision on Stellar Testnet. */
export async function supersedeEvidenceCommitment(params: {
  contractId: string;
  attesterSecret: string;
  oldCommitmentHex: string;
  newCommitmentHex: string;
  settlementRefHex: string;
  scopeCommitmentHex: string;
  schemaVersion?: number;
  rpcEndpoint?: string;
}): Promise<SorobanTxReceipt> {
  const server = new rpc.Server(params.rpcEndpoint ?? SOROBAN_TESTNET_RPC);
  const signer = Keypair.fromSecret(params.attesterSecret);
  const contract = new Contract(params.contractId);
  const op = contract.call(
    "supersede",
    Address.fromString(signer.publicKey()).toScVal(),
    nativeToScVal(hexToBytes32(params.oldCommitmentHex), { type: "bytes" }),
    nativeToScVal(hexToBytes32(params.newCommitmentHex), { type: "bytes" }),
    nativeToScVal(params.schemaVersion ?? REGISTRY_SCHEMA_VERSION, { type: "u32" }),
    nativeToScVal(hexToBytes32(params.settlementRefHex), { type: "bytes" }),
    nativeToScVal(hexToBytes32(params.scopeCommitmentHex), { type: "bytes" }),
  );
  const res = await submitAndWait(server, signer, op);
  return {
    txHash: res.txHash,
    ledger: res.ledger,
    feeStroops: res.feeStroops,
    contractId: params.contractId,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${res.txHash}`,
  };
}

/**
 * Independently verify a commitment via read-only Soroban RPC simulation.
 * Requires NO wallet funds, NO secret key, and NO access to Orbit's database.
 */
export async function verifyEvidenceCommitment(params: {
  contractId: string;
  commitmentHex: string;
  rpcEndpoint?: string;
}): Promise<SorobanVerificationStatus> {
  const rpcEndpoint = params.rpcEndpoint ?? SOROBAN_TESTNET_RPC;
  const server = new rpc.Server(rpcEndpoint);
  const contract = new Contract(params.contractId);
  // Read-only simulation uses a dummy unfunded source account (standard Soroban pattern).
  const dummy = Keypair.random();
  const account = {
    accountId: () => dummy.publicKey(),
    sequenceNumber: () => "0",
    incrementSequenceNumber: () => {},
  };
  const tx = new TransactionBuilder(account as never, {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call("verify", nativeToScVal(hexToBytes32(params.commitmentHex), { type: "bytes" })))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error(`Soroban verification simulation failed: ${JSON.stringify(sim)}`);
  }
  const raw = scValToNative(sim.result.retval) as Record<string, unknown>;
  const exists = Boolean(raw.exists);
  const active = Boolean(raw.active);
  const rawState = Array.isArray(raw.state) ? String(raw.state[0]) : String(raw.state ?? "Revoked");
  const state: SorobanVerificationStatus["state"] = !exists
    ? "NotFound"
    : rawState === "Active"
      ? "Active"
      : rawState === "Superseded"
        ? "Superseded"
        : "Revoked";
  const supersededBuf = raw.superseded_by ? Buffer.from(raw.superseded_by as Uint8Array) : null;
  return {
    exists,
    active,
    state,
    schemaVersion: Number(raw.schema_version ?? 0),
    attester: raw.attester ? String(raw.attester) : null,
    ledgerSequence: Number(raw.ledger_sequence ?? 0),
    ledgerTimestamp: Number(raw.ledger_timestamp ?? 0),
    revision: Number(raw.revision ?? 0),
    supersededBy: supersededBuf ? supersededBuf.toString("hex") : null,
    contractId: params.contractId,
    rpcEndpoint,
  };
}
