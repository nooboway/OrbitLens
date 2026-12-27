# Phase A — Evidence Authenticity & Authoritative Server-Observed Execution

## 1. Problem Resolved
In the prior `feature/orbit-collective-intelligence` baseline, Orbit validated supplier responses on the server (`SERVER_VALIDATED`), but the response bytes were submitted by the client (`serverObserved: false`). A compromised or malicious buyer client could therefore substitute fabricated response material after a genuine Stellar settlement.

## 2. Authoritative Server-Observed Lifecycle
Implemented in [observer.ts](file:///C:/Users/dev/OrbitLens/app/orbit-lib/observer.ts) and [route.ts](file:///C:/Users/dev/OrbitLens/app/api/procurement/[...path]/route.ts) (`POST /api/procurement/orders/:id/execute-observed`), backed by additive migration [006.sql](file:///C:/Users/dev/OrbitLens/migrations/006.sql):

```
Agent requisition
  -> Supplier discovery & offer eligibility check
  -> Acceptance criteria normalized & frozen
  -> Purchase order authorization (approval token + atomic budget reservation)
  -> Step 1: Orbit server directly fetches supplier endpoint -> HTTP 402 x402/MPP challenge
  -> Server verifies 402 challenge terms against frozen expectedSettlement (asset, recipient, atomic)
  -> Non-custodial buyer signs payment credential locally
  -> Step 2: Orbit server sends paid request directly to supplier endpoint
  -> Server directly observes HTTP status, headers, raw bytes, latency & digest
  -> Independent Stellar settlement verification via Soroban Testnet RPC
  -> Optional Ed25519 merchant attestation header verification (pinned key when declared)
  -> Deterministic frozen server-side acceptance validation
  -> Canonical 16-field EvidenceRecordV1 signed by Orbit observer keypair
  -> Optional Soroban commitment anchoring + shared collective intelligence
```

Because the buyer signs the payment challenge locally and returns only the signed payment header (`payment-signature` for x402 or `Authorization` for MPP), **Orbit achieves direct server observation without ever taking custody of buyer private keys**.

## 3. Canonical 16-Field Evidence Record & Trust Classification
Every server-observed outcome binds all required fields into `CanonicalEvidenceRecord` (`protocolVersion: "orbit-evidence-1.0.0"`):
1. `protocolVersion`
2. `supplierId`
3. `supplierEndpoint`
4. `capabilityId`
5. `canonicalRequestDigest`
6. `frozenCriteriaDigest`
7. `responseDigest`
8. `paymentProtocol` (`x402` | `mpp`)
9. `stellarNetwork`
10. `settlementTxHash`
11. `paymentAmountMicros`, `paymentAsset`, `paymentAtomic`
12. `validationMethod` & `validationVersion`
13. `validationResult` (`acceptable` | `invalid` | `unknown`)
14. `observationTimestamp`
15. `observerIdentity` (Orbit observer Ed25519 key fingerprint)
16. `merchantAttestation` (`x-orbit-merchant-pubkey` + `x-orbit-merchant-signature` Ed25519 verification over `{scheme, route, transaction, responseDigest, status, contentType}`)

### Explicit Trust Classification Hierarchy
Orbit never describes an Orbit server observer signature as independently proving merchant origin (`observerSignatureScope: "orbit_server_observation_only"`). Records are classified into six mutually exclusive classes via `classifyEvidence`:

| Evidence Class | Meaning |
|---|---|
| `MERCHANT_SIGNED` | Independently verified Stellar settlement + server-observed delivery validation + verified Ed25519 merchant signature (pinned key when configured). |
| `SERVER_OBSERVED` | Independently verified Stellar settlement + direct Orbit server HTTP observation & validation (no merchant signature header). |
| `CLIENT_SUBMITTED` | Independently verified Stellar settlement + server-side validation on client-submitted response bytes. Legacy rows remain `CLIENT_SUBMITTED` and are never silently upgraded. |
| `DELIVERY_VALIDATED` | Delivery validated without full settlement/observation chain. |
| `SETTLEMENT_VERIFIED` | Stellar settlement verified without delivery validation. |
| `UNVERIFIED_OR_SIMULATED` | Caller-asserted, unverified, or synthetic simulation records (never admitted to collective intelligence). |

## 4. Security Controls Implemented & Tested
All controls are implemented in `app/orbit-lib/observer.ts` and verified in [orbit-hardening-test.mjs](file:///C:/Users/dev/OrbitLens/orbit-hardening-test.mjs):
- **SSRF protection**: HTTPS-only enforcement (loopback HTTP strictly blocked unless `ORBIT_ALLOW_LOOPBACK_SUPPLIERS=1` for local controlled tests); URL credentials forbidden; blocks RFC1918, cloud metadata (`169.254.169.254`), CGNAT, link-local, loopback, and IPv6 ULA/link-local addresses.
- **DNS rebinding mitigation**: `dns.lookup(host, { all: true })` validates every resolved IP before issuing any request.
- **Redirect blocking**: `redirect: "error"` rejects all HTTP 3xx redirects (`REDIRECT_BLOCKED`).
- **Oversized response protection**: Streaming reader enforces `maxBytes` (capped at `HARD_MAX_RESPONSE_BYTES = 262,144`) and aborts immediately on overflow (`RESPONSE_TOO_LARGE`).
- **Request timeouts**: Bounded `AbortSignal.timeout(15_000)` (`SUPPLIER_TIMEOUT`).
- **Untrusted supplier content & prompt injection**: `inspectUntrustedSupplierContent` strips C0 control characters, flags prompt-injection patterns (`ignore_instructions`, `system_prompt_override`, `chatml_delimiter`, `tool_call_spoof`), and marks every response `{ untrustedSupplierData: true }`.
- **Replay, substitution & manipulation**: Single-use `procurement_challenges`, global unique `settlement_tx_hash` and `evidence_digest`, frozen order `expectedSettlement` verification against 402 challenges, and immutable frozen acceptance criteria snapshots.

## 5. Genuine Testnet Proof
Executed in [scripts/orbit-hardening-e2e-testnet.mjs](file:///C:/Users/dev/OrbitLens/scripts/orbit-hardening-e2e-testnet.mjs) and recorded in [hardening-testnet-evidence.json](file:///C:/Users/dev/OrbitLens/docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json):
- **5 genuine Stellar Testnet purchases** (2 MPP invalid, 3 x402 acceptable; ledgers `6468039`–`6468053`), all executed via `/execute-observed`, all `serverObserved: true`, all `merchantSigned: true` (`MERCHANT_SIGNED`).
- Agent B (`org-beta`) cold-start abstained (`INSUFFICIENT_EVIDENCE`), then retrieved Agent A's (`org-alpha`) server-observed evidence and recommended Northstar Forecast.
- Negative tests in `orbit-hardening-test.mjs` and the testnet E2E proved tampered fields (`EVIDENCE_DIGEST_TAMPERED`) and mismatched pinned merchant keys (`MERCHANT_PUBLIC_KEY_MISMATCH`) are rejected.
