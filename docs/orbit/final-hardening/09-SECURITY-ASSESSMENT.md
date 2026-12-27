# Phase G — Security Assessment & Finding Register

**Assessment Scope:** Internal adversarial review and automated regression testing of `feature/orbit-final-hardening`.  
**Important Disclosure:** This is an internal security assessment, **not** an independent third-party security audit.

## 1. Security Finding Register

| ID | Severity | Component | Finding & Evidence | Remediation / Mitigation | Residual Risk |
|---|---|---|---|---|---|
| **SEC-01** | **High** (Resolved) | `app/orbit-lib/observer.ts`, `/execute-observed` | Client-submitted response substitution could allow a compromised buyer client to submit fabricated supplier bytes after a valid Stellar payment. | Implemented two-step non-custodial server-observed execution (`POST /orders/:id/execute-observed`), direct server-to-supplier HTTP fetch, Ed25519 merchant attestation verification, and 16-field signed canonical evidence records. Legacy `CLIENT_SUBMITTED` records preserved without upgrading trust class. | Legacy `/attempts` path remains available for backwards compatibility and is explicitly labelled `CLIENT_SUBMITTED`. |
| **SEC-02** | **High** (Resolved) | `app/orbit-lib/observer.ts` | Server-side supplier fetching introduces SSRF, DNS rebinding, redirect-to-metadata, OOM oversized payload, and prompt-injection risks. | Implemented `validateSupplierUrl` (HTTPS-only, private/RFC1918/metadata/CGNAT/loopback IP & DNS blocking), `redirect: "error"`, streaming byte limit (`HARD_MAX_RESPONSE_BYTES`), 15s timeout, and `inspectUntrustedSupplierContent` prompt-injection flagging & control-char stripping. Verified by `orbit-hardening-test.mjs`. | DNS rebinding between `dns.lookup` and `fetch` in a sub-millisecond TTL window is mitigated by TLS SNI/certificate verification on HTTPS, though not pinned at the raw TCP socket layer. |
| **SEC-03** | **Medium** (Mitigated) | `app/orbit-lib/reputation.ts` | Sybil inflation, supplier self-purchases, and competitor negative bombing against collective intelligence. | Implemented correlated-payer clustering, `payer === recipient` self-purchase exclusion, per-contributor cap (`5`), time decay, conflict detection (`CONFLICTING_EVIDENCE`), and 50% concentration penalty (`CONCENTRATED_EVIDENCE`). Verified by adversarial tests. | Separately funded Stellar accounts controlled by one entity cannot be proven identical on-chain. Not fully Sybil-immune. |
| **SEC-04** | **High** (Transitive Dependency) | `toml <=5.0.0` via `@stellar/stellar-sdk@15.1.0` | `npm audit --omit=dev` reports 3 high advisories in `toml` (prototype pollution, DoS via malformed TOML). | **Reachability analysis:** Orbit never calls `StellarToml.Resolver` or parses untrusted `.toml` files anywhere in runtime code; all Stellar verification uses `stellar-ledger-sdk` (`@stellar/stellar-sdk@17.5.0`) JSON-RPC directly. Upgrading `@stellar/stellar-sdk@15.1.0` requires breaking upstream `@x402/stellar` / `@stellar/mpp` peer constraints. | **Low practical reachability** in current code paths; monitor upstream `@stellar/mpp` and `@x402/stellar` for SDK v17 compatibility. |
| **SEC-05** | **Medium** (Transitive Dependency) | `mppx <=0.8.1` via `@stellar/mpp` | `npm audit --omit=dev` reports 1 moderate advisory (EVM gas draining with access list / padding). | **Reachability analysis:** Advisory applies to EVM gas estimation in `mppx`; Orbit uses `@stellar/mpp` strictly on Stellar Testnet (`stellar:testnet`), never EVM chains. No upstream patch available yet. | **Not reachable** on Stellar payment rails; track upstream `mppx` releases. |
| **SEC-06** | **Low** | `app/orbit-lib/rate-limit.ts` | Public `/api/demo/*` and `/api/procurement/*` rate limits are process-local (`FixedWindowRateLimiter`). | Bounded key table (2000–5000 keys) prevents memory exhaustion; adequate for hackathon demo and single-instance deployment. | Multi-instance serverless deployments should back rate limits with Redis/KV before commercial scale. |

## 2. Secret & Credential Hygiene Scan
Verified across newly introduced commits, `docs/orbit/final-hardening/`, `.next/` browser bundles, screenshots, and evidence JSON files:
- Zero Stellar secret keys (`S[A-Z2-7]{55}`), zero `DATABASE_URL` strings, zero Bearer tokens, and zero Ed25519 private seeds committed or leaked into client bundles or evidence archives.
- Disposable Testnet keypairs in `scripts/orbit-hardening-e2e-testnet.mjs` are generated in-memory and discarded on process exit; only public keys (`G...`) and contract IDs (`C...`) appear in saved artifacts.

## 3. Failure-State Verification Summary
- **Database unavailable (`DATABASE_URL` unset)**: `/api/procurement/*` fails closed with `503`; `/api/v1/health` and `/demo` remain functional (`orbit-degraded-test.mjs` PASS).
- **Supplier discovery unavailable**: Degrades cleanly to local offers with explicit warnings (`orbit-degraded-test.mjs` PASS).
- **Invalid/tampered merchant signature or digest**: Rejected (`MERCHANT_PUBLIC_KEY_MISMATCH`, `EVIDENCE_DIGEST_TAMPERED`).
- **Revoked / superseded Soroban commitment**: Verified on-chain (`active: false`, `state: "Revoked"` / `"Superseded"`) and excluded from decision engine.
- **Duplicate tx, budget exhausted, expired approval, stale history**: All tested and rejected (`orbit-api-test.mjs`, `orbit-phase2-api-test.mjs`, `orbit-collective-api-test.mjs`, `orbit-hardening-test.mjs`).
