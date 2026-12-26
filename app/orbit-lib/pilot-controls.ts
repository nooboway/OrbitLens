// Pure controls for the disabled mainnet pilot runner. No signing or network
// code lives here; these functions enforce approved configuration, expenditure
// ceilings, idempotency and settlement-term matching before any future paid
// execution could be enabled.
import { USDC_SAC_MAINNET, MAINNET_NETWORK } from "./mainnet-verification.ts";

export interface PilotSupplier {
  supplierId: string;
  endpoint: string;
  method: "GET" | "POST";
  priceMicros: string;
  asset: string;
  recipient: string;
  network: string;
}
export interface PilotConfig {
  pilotId: string;
  version: number;
  approved: boolean;
  ownerAuthorization: string;
  workloadId: string;
  maxPerPurchaseMicros: string;
  maxTotalMicros: string;
  calibrationAttemptsPerSupplier: number;
  comparativeTrialsPerArm: number;
  arms: string[];
  suppliers: PilotSupplier[];
  allowedAssets: string[];
  allowedNetworks: string[];
  expiresAt: string;
  createdAt: string;
}
export interface ExpenditureEntry {
  key: string;
  supplierId: string;
  quotedMicros: string;
  actualMicros?: string;
  state: "reserved" | "settled" | "released" | "failed";
  txHash?: string;
  createdAt: string;
}
export interface ExpenditureState {
  pilotId: string;
  entries: ExpenditureEntry[];
}

const MICROS = /^(0|[1-9][0-9]*)$/;
const isMicros = (v: unknown): v is string => typeof v === "string" && MICROS.test(v);

export function validatePilotConfig(config: unknown, nowIso = new Date().toISOString()): string[] {
  const errors: string[] = [];
  if (!config || typeof config !== "object" || Array.isArray(config)) return ["CONFIG_NOT_OBJECT"];
  const c = config as Record<string, unknown>;
  if (typeof c.pilotId !== "string" || !c.pilotId) errors.push("MISSING_PILOT_ID");
  if (typeof c.ownerAuthorization !== "string" || c.ownerAuthorization.trim().length < 8) errors.push("OWNER_AUTHORIZATION_REFERENCE_REQUIRED");
  if (c.approved !== true) errors.push("CONFIG_NOT_APPROVED");
  if (!isMicros(c.maxPerPurchaseMicros) || BigInt(c.maxPerPurchaseMicros) <= 0n) errors.push("INVALID_MAX_PER_PURCHASE");
  if (!isMicros(c.maxTotalMicros) || BigInt(c.maxTotalMicros) <= 0n) errors.push("INVALID_MAX_TOTAL");
  if (isMicros(c.maxPerPurchaseMicros) && isMicros(c.maxTotalMicros) && BigInt(c.maxPerPurchaseMicros) > BigInt(c.maxTotalMicros)) errors.push("PER_PURCHASE_EXCEEDS_TOTAL");
  if (typeof c.expiresAt !== "string" || !Number.isFinite(Date.parse(c.expiresAt)) || Date.parse(c.expiresAt) <= Date.parse(nowIso)) errors.push("CONFIG_EXPIRED_OR_INVALID");
  if (!Array.isArray(c.allowedAssets) || c.allowedAssets.length === 0) errors.push("ALLOWED_ASSETS_REQUIRED");
  if (!Array.isArray(c.allowedNetworks) || c.allowedNetworks.length === 0) errors.push("ALLOWED_NETWORKS_REQUIRED");
  const assets = Array.isArray(c.allowedAssets) ? c.allowedAssets : [];
  const networks = Array.isArray(c.allowedNetworks) ? c.allowedNetworks : [];
  if (!assets.includes(USDC_SAC_MAINNET)) errors.push("USDC_MAINNET_NOT_ALLOWED");
  if (!networks.includes(MAINNET_NETWORK)) errors.push("MAINNET_NETWORK_NOT_ALLOWED");
  if (!Array.isArray(c.suppliers) || c.suppliers.length < 2) errors.push("AT_LEAST_TWO_SUPPLIERS_REQUIRED");
  for (const s of Array.isArray(c.suppliers) ? c.suppliers : []) {
    const sup = s as Record<string, unknown>;
    if (typeof sup.supplierId !== "string" || !sup.supplierId) errors.push("SUPPLIER_ID_REQUIRED");
    if (typeof sup.endpoint !== "string" || !/^https:\/\//.test(sup.endpoint)) errors.push(`SUPPLIER_ENDPOINT_HTTPS_REQUIRED:${String(sup.supplierId)}`);
    if (!isMicros(sup.priceMicros) || BigInt(sup.priceMicros) <= 0n) errors.push(`SUPPLIER_INVALID_PRICE:${String(sup.supplierId)}`);
    else if (isMicros(c.maxPerPurchaseMicros) && BigInt(sup.priceMicros) > BigInt(c.maxPerPurchaseMicros)) errors.push(`SUPPLIER_PRICE_EXCEEDS_PER_PURCHASE:${String(sup.supplierId)}`);
    if (sup.network !== MAINNET_NETWORK) errors.push(`SUPPLIER_WRONG_NETWORK:${String(sup.supplierId)}`);
    if (sup.asset !== USDC_SAC_MAINNET) errors.push(`SUPPLIER_UNSUPPORTED_ASSET:${String(sup.supplierId)}`);
    if (typeof sup.recipient !== "string" || !/^G[A-Z2-7]{55}$/.test(sup.recipient)) errors.push(`SUPPLIER_INVALID_RECIPIENT:${String(sup.supplierId)}`);
    if (sup.method !== "GET" && sup.method !== "POST") errors.push(`SUPPLIER_METHOD_UNSUPPORTED:${String(sup.supplierId)}`);
  }
  return errors;
}

export function planPilot(config: PilotConfig): {
  calibrationCalls: number; comparativeCalls: number; primaryCalls: number; worstCaseCallsWithRetries: number;
  expectedMicros: string; worstCaseMicros: string; withinCeiling: boolean; perSupplier: Array<{ supplierId: string; calibrationCalls: number; worstCaseComparativeCalls: number; worstCaseMicros: string }>;
} {
  const suppliers = config.suppliers;
  const calibrationPerSupplier = Math.max(0, Math.trunc(config.calibrationAttemptsPerSupplier));
  const comparativeTrials = Math.max(0, Math.trunc(config.comparativeTrialsPerArm));
  const arms = Math.max(1, config.arms.length);
  const cheapest = [...suppliers].sort((a, b) => BigInt(a.priceMicros) < BigInt(b.priceMicros) ? -1 : 1)[0];
  const maxPrice = suppliers.reduce((m, s) => BigInt(s.priceMicros) > m ? BigInt(s.priceMicros) : m, 0n);
  const calibrationCalls = suppliers.length * calibrationPerSupplier;
  const perSupplier = suppliers.map((s) => {
    const calibration = calibrationPerSupplier;
    // Worst-case comparative allocation assumes every trial/arm could use the priciest eligible supplier.
    const worstComparative = comparativeTrials * arms;
    const worst = (BigInt(calibration) + BigInt(worstComparative)) * BigInt(maxPrice);
    return { supplierId: s.supplierId, calibrationCalls: calibration, worstCaseComparativeCalls: worstComparative, worstCaseMicros: worst.toString() };
  });
  const expectedCalibration = suppliers.reduce((sum, s) => sum + BigInt(s.priceMicros) * BigInt(calibrationPerSupplier), 0n);
  // Primary estimate: comparative trials split across arms at cheapest price except one arm worst-case at max price is too pessimistic; use maxPrice for all comparative as ceiling.
  const expectedComparative = BigInt(comparativeTrials * arms) * (cheapest ? BigInt(cheapest.priceMicros) : 0n);
  const expected = expectedCalibration + expectedComparative;
  const worstCase = expectedCalibration + BigInt(comparativeTrials * arms) * maxPrice;
  const primaryCalls = calibrationCalls + comparativeTrials * arms;
  const worstCaseCallsWithRetries = primaryCalls + Math.ceil(primaryCalls * 0.5);
  return {
    calibrationCalls, comparativeCalls: comparativeTrials * arms, primaryCalls, worstCaseCallsWithRetries,
    expectedMicros: expected.toString(), worstCaseMicros: worstCase.toString(),
    withinCeiling: worstCase <= BigInt(config.maxTotalMicros),
    perSupplier,
  };
}

export function totals(state: ExpenditureState): { reservedMicros: bigint; spentMicros: bigint; committedMicros: bigint } {
  let reserved = 0n, spent = 0n;
  for (const e of state.entries) {
    if (e.state === "reserved") reserved += BigInt(e.quotedMicros);
    else if (e.state === "settled" || e.state === "failed") spent += BigInt(e.actualMicros ?? e.quotedMicros);
  }
  return { reservedMicros: reserved, spentMicros: spent, committedMicros: reserved + spent };
}

export function reserveExpenditure(state: ExpenditureState, config: PilotConfig, entry: { key: string; supplierId: string; quotedMicros: string; nowIso?: string }): ExpenditureState {
  if (!isMicros(entry.quotedMicros) || BigInt(entry.quotedMicros) <= 0n) throw new Error("Invalid quoted amount");
  if (BigInt(entry.quotedMicros) > BigInt(config.maxPerPurchaseMicros)) throw new Error("PER_PURCHASE_CEILING_EXCEEDED");
  const supplier = config.suppliers.find((s) => s.supplierId === entry.supplierId);
  if (!supplier) throw new Error("SUPPLIER_NOT_APPROVED");
  if (BigInt(entry.quotedMicros) > BigInt(supplier.priceMicros) * 11n / 10n) throw new Error("QUOTE_EXCEEDS_APPROVED_SUPPLIER_PRICE");
  if (state.entries.some((e) => e.key === entry.key && e.state !== "released")) throw new Error("DUPLICATE_PURCHASE_KEY");
  const t = totals(state);
  if (t.committedMicros + BigInt(entry.quotedMicros) > BigInt(config.maxTotalMicros)) throw new Error("CUMULATIVE_CEILING_EXCEEDED");
  // Preserve uncertainty: if any entry is in an ambiguous state, halt new reservations.
  if (state.entries.some((e) => e.state === "reserved")) throw new Error("BUDGET_STATE_UNCERTAIN_OUTSTANDING_RESERVATION");
  return { ...state, entries: [...state.entries, { key: entry.key, supplierId: entry.supplierId, quotedMicros: entry.quotedMicros, state: "reserved", createdAt: entry.nowIso ?? new Date().toISOString() }] };
}

export function settleExpenditure(state: ExpenditureState, key: string, outcome: { state: "settled" | "released" | "failed"; actualMicros?: string; txHash?: string }): ExpenditureState {
  const idx = state.entries.findIndex((e) => e.key === key);
  if (idx < 0) throw new Error("UNKNOWN_PURCHASE_KEY");
  const e = state.entries[idx];
  if (e.state !== "reserved") throw new Error("ENTRY_NOT_RESERVED");
  if (outcome.actualMicros !== undefined && (!isMicros(outcome.actualMicros) || BigInt(outcome.actualMicros) > BigInt(e.quotedMicros))) throw new Error("ACTUAL_EXCEEDS_RESERVED");
  if (outcome.state === "settled" && !outcome.txHash) throw new Error("SETTLEMENT_TX_REQUIRED");
  const next = [...state.entries];
  next[idx] = { ...e, state: outcome.state, actualMicros: outcome.state === "released" ? "0" : outcome.actualMicros ?? e.quotedMicros, txHash: outcome.txHash ?? e.txHash };
  return { ...state, entries: next };
}

export function assertSettlementTerms(approved: { asset: string; recipient: string; atomic: string; network: string }, challenge: { asset?: string; recipient?: string; atomic?: string; network?: string }): string[] {
  const errors: string[] = [];
  if (challenge.network !== approved.network) errors.push("CHALLENGE_NETWORK_CHANGED");
  if (challenge.asset !== approved.asset) errors.push("CHALLENGE_ASSET_CHANGED");
  if (challenge.recipient !== approved.recipient) errors.push("CHALLENGE_RECIPIENT_CHANGED");
  if (challenge.atomic !== approved.atomic) errors.push("CHALLENGE_AMOUNT_CHANGED");
  return errors;
}
