# Orbit — Final Security Remediation & Economic Unit Audit

**Branch:** `feature/orbit-final-experience`  
**Date:** 2026-12-27  
**Assessment Type:** Internal targeted remediation & regression verification (not an independent third-party security audit).

## 1. Connection-Level DNS Rebinding Remediation (`app/orbit-lib/observer.ts`)
Previously, `safeFetchSupplier` called `dns.lookup` separately from `fetch()`, leaving a theoretical TOCTOU DNS-rebinding window between validation and socket connection.

### Implemented Fix
- Replaced `fetch()` in `safeFetchSupplier` with direct `node:https` / `node:http` requests using a **custom connection-level `lookup` callback** that pins the exact validated IP address (`pinnedAddress`, `pinnedFamily: 4 | 6`).
- DNS resolution happens **once** during `validateSupplierUrl`; every returned IPv4 and IPv6 record is validated against private/reserved/metadata/CGNAT/loopback/ULA/link-local ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `127.0.0.0/8`, `0.0.0.0/8`, `224.0.0.0/4`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:...`).
- The TLS socket connects strictly to `pinnedAddress` while passing `servername: parsed.hostname` and `rejectUnauthorized: true` for proper TLS SNI and certificate verification.
- Redirects (`3xx`) are rejected fail-closed (`REDIRECT_BLOCKED`), response bytes are bounded at the stream layer (`RESPONSE_TOO_LARGE`), and timeouts abort sockets cleanly (`SUPPLIER_TIMEOUT`).
- **Regression Test Verified**: `orbit-hardening-test.mjs` injects a DNS-rebinding resolver that flips from a valid IP to `169.254.169.254` on a second call and proves `lookupCalls === 1`, `pinnedAddress === "127.0.0.1"`, and private IPv4/IPv6 targets fail closed.

## 2. Evidence, Attester & Shared Pool Integrity
- **Merchant Key Pinning**: `verifyMerchantAttestation` enforces exact match against `offer.metadata.merchantPublicKey` when configured (`MERCHANT_PUBLIC_KEY_MISMATCH`), preventing buyers from substituting arbitrary Ed25519 keys.
- **Canonical Binding**: `EvidenceRecordV1` binds 16 fields including `settlementTxHash`, `responseDigest`, `canonicalRequestDigest`, and `frozenCriteriaDigest`. Any field tamper fails both off-chain Ed25519 verification (`EVIDENCE_DIGEST_TAMPERED`) and on-chain Soroban lookup (`exists: false`).
- **Revocation & Supersession**: Revoked (`revoked_at IS NOT NULL`) and superseded (`superseded_by IS NOT NULL`) rows are excluded from `/api/procurement/requisitions/:id/decide` SQL queries and return `active: false` from Soroban contract `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH`.
- **Secret Hygiene**: Zero Stellar secret keys (`S[A-Z2-7]{55}`), DB URLs, or private seeds appear in browser bundles, docs, or evidence archives.

## 3. Economic Unit Audit & Reconciliation
All UI views, benchmark outputs, and submission documents were audited to eliminate unit conflation:
- **Native Stellar Testnet XLM**: `20,000 stroops = 0.002 XLM` (MPP controlled runs) and `30,000 stroops = 0.003 XLM` (x402 controlled runs). These are **native testnet XLM amounts**, **NOT** automatically `\$0.002 USD` or `\$0.003 USD`.
- **Actual Testnet Contract Fees**: Soroban `OrbitEvidenceRegistry` upload + deploy fee = `261,028 stroops = 0.0261028 XLM` (disposable Friendbot XLM, \$0 real spend).
- **Synthetic Benchmark USD**: Baselines A–F use integer micro-USD (`1 USD = 1,000,000 micros`) for synthetic API prices (e.g., Atlas `\$0.001`, Northstar `\$0.0015`) and modeled Soroban overhead (`12 micro-USD/observation` assuming ~0.0001 XLM @ \$0.12/XLM reference rate).
- **Denominator Reconciliation**: All savings percentages (e.g., **87.60%** lower cost per acceptable outcome for Orbit F `\$0.001706` vs Independent C `\$0.013756` at 100 agents, Weather honest) use exact integer micro-USD cost per acceptable outcome from `runCollectiveDemo`, verified by `orbit-experience-test.mjs`.

## 4. Residual Trust Assumptions
- Pre-existing transitive npm advisories (`toml <=5.0.0` via `@stellar/stellar-sdk@15.1.0`, `mppx <=0.8.1` EVM gas advisory) are not reachable in Orbit's Stellar JSON-RPC code paths; tracked for upstream SDK updates.
- Rate limiting (`FixedWindowRateLimiter`) is process-local; multi-instance production deployments should use shared Redis/KV.
- Reputation controls bound single-operator and correlated-payer manipulation but do not provide complete Sybil immunity across unrelated funded wallets.
