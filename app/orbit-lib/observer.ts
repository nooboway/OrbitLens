// Orbit Phase A — Authoritative Server-Observed Procurement Evidence & Security Controls.
//
// Establishes a direct server-observed execution path where Orbit itself sends
// HTTP requests to suppliers, verifies 402 payment challenges against frozen
// order terms, receives raw supplier bytes with strict SSRF/size/timeout/redirect
// bounds, verifies optional Ed25519 merchant signatures, binds all 16 canonical
// evidence fields, and signs the record with an observer keypair.
//
// IMPORTANT TRUST BOUNDARY:
// An observer signature proves that this Orbit server observed the response; it
// does NOT independently prove merchant origin unless `merchantSigned` is true
// with a verified merchant Ed25519 key. Legacy client-submitted evidence is
// explicitly classified as CLIENT_SUBMITTED and never silently upgraded.

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { stableStringify } from "./engine.ts";
import { HARD_MAX_RESPONSE_BYTES } from "./validator.ts";

export const EVIDENCE_PROTOCOL_VERSION = "orbit-evidence-1.0.0";
export const DEFAULT_SUPPLIER_TIMEOUT_MS = 15_000;

export type EvidenceClass =
  | "MERCHANT_SIGNED"
  | "SERVER_OBSERVED"
  | "CLIENT_SUBMITTED"
  | "SETTLEMENT_VERIFIED"
  | "DELIVERY_VALIDATED"
  | "UNVERIFIED_OR_SIMULATED";

export interface TrustFlags {
  merchantSigned: boolean;
  serverObserved: boolean;
  clientSubmitted: boolean;
  settlementVerified: boolean;
  deliveryValidated: boolean;
  simulated: boolean;
}

export interface MerchantAttestationRecord {
  scheme: "ed25519-header-v1";
  publicKeyHex: string;
  signatureBase64: string;
  verified: boolean;
  keyPinned: boolean;
  reason?: string;
}

export interface CanonicalEvidenceRecord {
  protocolVersion: typeof EVIDENCE_PROTOCOL_VERSION;
  supplierId: string;
  supplierEndpoint: string;
  capabilityId: string;
  canonicalRequestDigest: string;
  frozenCriteriaDigest: string;
  responseDigest: string;
  paymentProtocol: string;
  stellarNetwork: string;
  settlementTxHash: string;
  paymentAmountMicros: string;
  paymentAsset: string;
  paymentAtomic: string;
  validationMethod: string;
  validationVersion: string;
  validationResult: "acceptable" | "invalid" | "unknown";
  observationTimestamp: string;
  observerIdentity: string;
  merchantAttestation: MerchantAttestationRecord | null;
  evidenceClass: EvidenceClass;
  trustFlags: TrustFlags;
}

export interface SignedEvidenceEnvelope {
  record: CanonicalEvidenceRecord;
  evidenceDigest: string;
  observerPublicKeyHex: string;
  observerSignatureBase64: string;
  /** Explicit disclosure: observer signature proves Orbit server observation, not independent merchant origin. */
  observerSignatureScope: "orbit_server_observation_only";
}

// ---------------------------------------------------------------------------
// Observer Ed25519 identity (deterministic from env seed or ephemeral dev key)
// ---------------------------------------------------------------------------

const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

let cachedObserverKeys: { privateKey: KeyObject; publicKey: KeyObject; publicKeyHex: string; observerId: string } | null = null;

export function getObserverIdentity(): {
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicKeyHex: string;
  observerId: string;
} {
  if (cachedObserverKeys) return cachedObserverKeys;
  const seedHex = process.env.ORBIT_OBSERVER_SIGNING_SEED;
  let privateKey: KeyObject;
  let publicKey: KeyObject;
  if (seedHex && /^[0-9a-f]{64}$/i.test(seedHex)) {
    const der = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seedHex, "hex")]);
    privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
    publicKey = createPublicKey(privateKey);
  } else {
    const pair = generateKeyPairSync("ed25519");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;
  }
  const spki = publicKey.export({ format: "der", type: "spki" }) as Buffer;
  const rawPub = spki.subarray(spki.length - 32);
  const publicKeyHex = rawPub.toString("hex");
  const observerId = `orbit-observer:${publicKeyHex.slice(0, 16)}`;
  cachedObserverKeys = { privateKey, publicKey, publicKeyHex, observerId };
  return cachedObserverKeys;
}

export function publicKeyFromHex(hex: string): KeyObject {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Ed25519 public key must be 64 hex characters");
  const der = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(hex, "hex")]);
  return createPublicKey({ key: der, format: "der", type: "spki" });
}

export function privateKeyFromSeedHex(seedHex: string): { privateKey: KeyObject; publicKeyHex: string } {
  if (!/^[0-9a-f]{64}$/i.test(seedHex)) throw new Error("Ed25519 seed must be 64 hex characters");
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seedHex, "hex")]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" }) as Buffer;
  return { privateKey, publicKeyHex: spki.subarray(spki.length - 32).toString("hex") };
}

// ---------------------------------------------------------------------------
// Trust classification
// ---------------------------------------------------------------------------

export function classifyEvidence(flags: TrustFlags): EvidenceClass {
  if (flags.simulated) return "UNVERIFIED_OR_SIMULATED";
  if (flags.merchantSigned && flags.settlementVerified && flags.deliveryValidated) return "MERCHANT_SIGNED";
  if (flags.serverObserved && flags.settlementVerified && flags.deliveryValidated) return "SERVER_OBSERVED";
  if (flags.clientSubmitted && flags.settlementVerified && flags.deliveryValidated) return "CLIENT_SUBMITTED";
  if (flags.deliveryValidated) return "DELIVERY_VALIDATED";
  if (flags.settlementVerified) return "SETTLEMENT_VERIFIED";
  return "UNVERIFIED_OR_SIMULATED";
}

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

// ---------------------------------------------------------------------------
// Merchant Ed25519 attestation signing & verification
// ---------------------------------------------------------------------------

export function merchantAttestationPayload(params: {
  route: string;
  transaction: string;
  responseDigest: string;
  status: number;
  contentType: string | null;
}): string {
  return stableStringify({
    scheme: "ed25519-header-v1",
    route: params.route,
    transaction: params.transaction.toLowerCase(),
    responseDigest: params.responseDigest.toLowerCase(),
    status: params.status,
    contentType: (params.contentType ?? "").split(";")[0].trim().toLowerCase(),
  });
}

export function signMerchantAttestation(
  seedHex: string,
  params: { route: string; transaction: string; responseDigest: string; status: number; contentType: string | null },
): { publicKeyHex: string; signatureBase64: string } {
  const { privateKey, publicKeyHex } = privateKeyFromSeedHex(seedHex);
  const payload = Buffer.from(merchantAttestationPayload(params), "utf8");
  const sig = cryptoSign(null, payload, privateKey);
  return { publicKeyHex, signatureBase64: sig.toString("base64") };
}

export function verifyMerchantAttestation(params: {
  route: string;
  transaction: string;
  responseDigest: string;
  status: number;
  contentType: string | null;
  headerPubkey: string | null;
  headerSignature: string | null;
  pinnedPublicKeyHex?: string | null;
}): MerchantAttestationRecord | null {
  if (!params.headerPubkey || !params.headerSignature) return null;
  const pubHex = params.headerPubkey.trim().toLowerCase();
  const sigB64 = params.headerSignature.trim();
  const pinned = params.pinnedPublicKeyHex ? params.pinnedPublicKeyHex.trim().toLowerCase() : null;
  if (!/^[0-9a-f]{64}$/.test(pubHex)) {
    return {
      scheme: "ed25519-header-v1",
      publicKeyHex: pubHex.slice(0, 64),
      signatureBase64: sigB64.slice(0, 128),
      verified: false,
      keyPinned: Boolean(pinned),
      reason: "MALFORMED_MERCHANT_PUBLIC_KEY",
    };
  }
  if (pinned && pinned !== pubHex) {
    return {
      scheme: "ed25519-header-v1",
      publicKeyHex: pubHex,
      signatureBase64: sigB64.slice(0, 128),
      verified: false,
      keyPinned: true,
      reason: "MERCHANT_PUBLIC_KEY_MISMATCH",
    };
  }
  try {
    const key = publicKeyFromHex(pubHex);
    const payload = Buffer.from(merchantAttestationPayload(params), "utf8");
    const sig = Buffer.from(sigB64, "base64");
    const ok = cryptoVerify(null, payload, key, sig);
    return {
      scheme: "ed25519-header-v1",
      publicKeyHex: pubHex,
      signatureBase64: sigB64,
      verified: ok,
      keyPinned: Boolean(pinned),
      ...(ok ? {} : { reason: "INVALID_MERCHANT_SIGNATURE" }),
    };
  } catch {
    return {
      scheme: "ed25519-header-v1",
      publicKeyHex: pubHex,
      signatureBase64: sigB64.slice(0, 128),
      verified: false,
      keyPinned: Boolean(pinned),
      reason: "MERCHANT_SIGNATURE_VERIFY_ERROR",
    };
  }
}

// ---------------------------------------------------------------------------
// Canonical evidence builder & independent verifier
// ---------------------------------------------------------------------------

export function buildSignedEvidenceEnvelope(
  input: Omit<CanonicalEvidenceRecord, "protocolVersion" | "observerIdentity" | "evidenceClass">,
): SignedEvidenceEnvelope {
  const observer = getObserverIdentity();
  const evidenceClass = classifyEvidence(input.trustFlags);
  const record: CanonicalEvidenceRecord = {
    protocolVersion: EVIDENCE_PROTOCOL_VERSION,
    ...input,
    settlementTxHash: input.settlementTxHash.toLowerCase(),
    observerIdentity: observer.observerId,
    evidenceClass,
  };
  const evidenceDigest = sha256Hex(stableStringify(record));
  const sig = cryptoSign(null, Buffer.from(evidenceDigest, "hex"), observer.privateKey);
  return {
    record,
    evidenceDigest,
    observerPublicKeyHex: observer.publicKeyHex,
    observerSignatureBase64: sig.toString("base64"),
    observerSignatureScope: "orbit_server_observation_only",
  };
}

export function verifySignedEvidenceEnvelope(
  envelope: SignedEvidenceEnvelope,
  options?: { expectedObserverPublicKeyHex?: string; expectedPinnedMerchantKeyHex?: string },
): { valid: boolean; errors: string[]; evidenceClass: EvidenceClass } {
  const errors: string[] = [];
  if (!envelope || typeof envelope !== "object" || !envelope.record) {
    return { valid: false, errors: ["MALFORMED_ENVELOPE"], evidenceClass: "UNVERIFIED_OR_SIMULATED" };
  }
  const r = envelope.record;
  if (r.protocolVersion !== EVIDENCE_PROTOCOL_VERSION) errors.push("UNSUPPORTED_PROTOCOL_VERSION");
  const recomputedDigest = sha256Hex(stableStringify(r));
  if (recomputedDigest !== envelope.evidenceDigest) errors.push("EVIDENCE_DIGEST_TAMPERED");
  const expectedClass = classifyEvidence(r.trustFlags);
  if (r.evidenceClass !== expectedClass) errors.push("EVIDENCE_CLASS_MISMATCH");
  if (options?.expectedObserverPublicKeyHex && envelope.observerPublicKeyHex.toLowerCase() !== options.expectedObserverPublicKeyHex.toLowerCase()) {
    errors.push("OBSERVER_KEY_MISMATCH");
  }
  try {
    const pub = publicKeyFromHex(envelope.observerPublicKeyHex);
    const sigOk = cryptoVerify(
      null,
      Buffer.from(envelope.evidenceDigest, "hex"),
      pub,
      Buffer.from(envelope.observerSignatureBase64, "base64"),
    );
    if (!sigOk) errors.push("INVALID_OBSERVER_SIGNATURE");
  } catch {
    errors.push("OBSERVER_SIGNATURE_PARSE_ERROR");
  }
  if (r.trustFlags.merchantSigned) {
    if (!r.merchantAttestation || !r.merchantAttestation.verified) {
      errors.push("MERCHANT_SIGNED_FLAG_WITHOUT_VERIFIED_ATTESTATION");
    } else if (
      options?.expectedPinnedMerchantKeyHex &&
      r.merchantAttestation.publicKeyHex.toLowerCase() !== options.expectedPinnedMerchantKeyHex.toLowerCase()
    ) {
      errors.push("MERCHANT_PINNED_KEY_MISMATCH");
    }
  }
  return { valid: errors.length === 0, errors, evidenceClass: expectedClass };
}

// ---------------------------------------------------------------------------
// SSRF, DNS Rebinding, Redirect, Size & Prompt-Injection Security Controls
// ---------------------------------------------------------------------------

function isPrivateOrReservedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) return isPrivateOrReservedIp(lower.slice(7));
  if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:") || lower.startsWith("ff")) {
    return true;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (!m) return true; // non-IPv4 / unrecognized -> fail closed
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // cloud metadata / link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export async function validateSupplierUrl(
  rawUrl: string,
  options?: { allowLoopback?: boolean; allowedOrigins?: string[] },
): Promise<{ ok: true; url: URL; resolvedIps: string[] } | { ok: false; code: string; reason: string }> {
  const allowLoopback = options?.allowLoopback ?? process.env.ORBIT_ALLOW_LOOPBACK_SUPPLIERS === "1";
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, code: "INVALID_URL", reason: "Supplier URL is malformed" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, code: "URL_CREDENTIALS_FORBIDDEN", reason: "Credentials in supplier URL are forbidden" };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopbackHost = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (parsed.protocol !== "https:") {
    if (!(parsed.protocol === "http:" && allowLoopback && isLoopbackHost)) {
      return { ok: false, code: "INSECURE_SCHEME", reason: "Only HTTPS supplier URLs are permitted (loopback HTTP requires explicit test opt-in)" };
    }
  }
  if (options?.allowedOrigins?.length && !options.allowedOrigins.includes(parsed.origin)) {
    return { ok: false, code: "ORIGIN_NOT_ALLOWLISTED", reason: `Origin ${parsed.origin} is not in allowedOrigins` };
  }
  if (isIP(host)) {
    if (isPrivateOrReservedIp(host) && !(allowLoopback && isLoopbackHost)) {
      return { ok: false, code: "SSRF_PRIVATE_IP", reason: `Blocked private/reserved IP address: ${host}` };
    }
    return { ok: true, url: parsed, resolvedIps: [host] };
  }
  if (isLoopbackHost && allowLoopback) {
    return { ok: true, url: parsed, resolvedIps: ["127.0.0.1"] };
  }
  try {
    const records = await lookup(host, { all: true });
    if (!records.length) return { ok: false, code: "DNS_NO_RECORDS", reason: "DNS returned no addresses" };
    const ips = records.map((r) => r.address);
    for (const ip of ips) {
      if (isPrivateOrReservedIp(ip)) {
        return { ok: false, code: "SSRF_DNS_PRIVATE_IP", reason: `Hostname ${host} resolved to private/reserved IP ${ip}` };
      }
    }
    return { ok: true, url: parsed, resolvedIps: ips };
  } catch {
    return { ok: false, code: "DNS_RESOLUTION_FAILED", reason: `Failed to resolve hostname ${host}` };
  }
}

const PROMPT_INJECTION_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "ignore_instructions", re: /\bignore\s+(all\s+)?(previous|prior|above)\s+instructions\b/i },
  { label: "system_prompt_override", re: /\b(system\s+prompt|you\s+are\s+now\s+a|disregard\s+your\s+rules)\b/i },
  { label: "chatml_delimiter", re: /<\|(?:im_start|im_end|system|endoftext)\|>/i },
  { label: "tool_call_spoof", re: /\b(?:function_call|tool_call)\s*:\s*\{/i },
];

export function inspectUntrustedSupplierContent(text: string): {
  untrustedSupplierData: true;
  promptInjectionDetected: boolean;
  signals: string[];
  sanitizedForDisplay: string;
} {
  const signals: string[] = [];
  for (const p of PROMPT_INJECTION_PATTERNS) {
    if (p.re.test(text)) signals.push(p.label);
  }
  // Strip C0 control chars except \n (10), \r (13), \t (9) for safe logging/display.
  let sanitizedForDisplay = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if ((code >= 0x20 && code !== 0x7f) || code === 9 || code === 10 || code === 13) {
      sanitizedForDisplay += text[i];
    }
  }
  return {
    untrustedSupplierData: true,
    promptInjectionDetected: signals.length > 0,
    signals,
    sanitizedForDisplay,
  };
}

export interface BoundedFetchResult {
  status: number;
  headers: Record<string, string>;
  bodyBytes: Buffer;
  bodyText: string;
  responseDigest: string;
  latencyMs: number;
  requestStartedAt: string;
  responseReceivedAt: string;
  contentType: string | null;
  securityInspection: ReturnType<typeof inspectUntrustedSupplierContent>;
}

export async function safeFetchSupplier(params: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  maxBytes?: number;
  timeoutMs?: number;
  allowLoopback?: boolean;
  allowedOrigins?: string[];
}): Promise<BoundedFetchResult> {
  const check = await validateSupplierUrl(params.url, {
    allowLoopback: params.allowLoopback,
    allowedOrigins: params.allowedOrigins,
  });
  if (!check.ok) {
    const err = new Error(`${check.code}: ${check.reason}`);
    (err as Error & { code?: string }).code = check.code;
    throw err;
  }
  const maxBytes = Math.min(HARD_MAX_RESPONSE_BYTES, Math.max(1024, params.maxBytes ?? HARD_MAX_RESPONSE_BYTES));
  const timeoutMs = Math.min(30_000, Math.max(1000, params.timeoutMs ?? DEFAULT_SUPPLIER_TIMEOUT_MS));
  const startedMs = Date.now();
  const requestStartedAt = new Date(startedMs).toISOString();

  let response: Response;
  try {
    response = await fetch(check.url.href, {
      method: params.method ?? "GET",
      headers: params.headers ?? {},
      redirect: "error", // Block unauthorized redirects
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const causeMsg = String((e as { cause?: { message?: string } })?.cause?.message ?? "");
    const msg = `${String((e as Error)?.message ?? e)} ${causeMsg}`.trim();
    const err = new Error(
      /redirect/i.test(msg)
        ? "REDIRECT_BLOCKED: supplier attempted an unauthorized HTTP redirect"
        : /timeout|abort/i.test(msg)
          ? `SUPPLIER_TIMEOUT: request exceeded ${timeoutMs}ms`
          : `SUPPLIER_UNREACHABLE: ${msg}`,
    );
    (err as Error & { code?: string }).code = /redirect/i.test(msg)
      ? "REDIRECT_BLOCKED"
      : /timeout|abort/i.test(msg)
        ? "SUPPLIER_TIMEOUT"
        : "SUPPLIER_UNREACHABLE";
    throw err;
  }

  // Stream response with strict byte limit to prevent OOM / oversized payload DoS.
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            const err = new Error(`RESPONSE_TOO_LARGE: supplier response exceeded ${maxBytes} bytes`);
            (err as Error & { code?: string }).code = "RESPONSE_TOO_LARGE";
            throw err;
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
  const finishedMs = Date.now();
  const responseReceivedAt = new Date(finishedMs).toISOString();
  const bodyBytes = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  const bodyText = bodyBytes.toString("utf8");
  const headersObj: Record<string, string> = {};
  response.headers.forEach((v, k) => {
    headersObj[k.toLowerCase()] = v;
  });
  return {
    status: response.status,
    headers: headersObj,
    bodyBytes,
    bodyText,
    responseDigest: sha256Hex(bodyBytes),
    latencyMs: Math.max(0, finishedMs - startedMs),
    requestStartedAt,
    responseReceivedAt,
    contentType: response.headers.get("content-type"),
    securityInspection: inspectUntrustedSupplierContent(bodyText),
  };
}
