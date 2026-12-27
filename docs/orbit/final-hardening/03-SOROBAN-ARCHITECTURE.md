# Phase B — Soroban Procurement Evidence Registry Architecture & Testnet Proof

## 1. Architectural Evaluation: Why Soroban?
An ordinary centralized database (Baseline E) can enforce identical validation, deduplication, and Sybil caps when all participants trust a single Orbit operator. However, it cannot independently provide **cross-organization portable, tamper-evident commitment verification and public revocation/supersession** without relying on Orbit's database remaining honest and online.

Therefore, we implemented a **minimal Soroban commitment registry** (`OrbitEvidenceRegistry`) rather than storing sensitive procurement payloads on-chain.

## 2. Contract Design (`contracts/evidence-registry/src/lib.rs`)
- **Toolchain**: Rust `no_std`, `soroban-sdk v30.1.0` (Protocol 30 "Bell" native), compiled to `target/wasm32v1-none/release/orbit_evidence_registry.wasm` (**12,779 bytes**).
- **On-chain record (`AttestationRecord`)**:
  - `commitment: BytesN<32>` — SHA-256 of canonical `EvidenceRecordV1`
  - `schema_version: u32` (`1`)
  - `attester: Address` — authorized Stellar account (`attester.require_auth()`)
  - `settlement_ref: BytesN<32>` — Stellar settlement transaction hash commitment
  - `scope_commitment: BytesN<32>` — SHA-256 of `{v, capabilityId, validatorId, criteriaHash, network, protocol, optional salt}`
  - `revision: u32` (starts at `1`, increments on `supersede`)
  - `ledger_sequence: u32` & `ledger_timestamp: u64` — immutable ledger anchors
  - `state: AttestationState` (`Active` | `Revoked` | `Superseded`)
  - `reason_hash: Option<BytesN<32>>` & `superseded_by: Option<BytesN<32>>`
- **Entrypoints**: `register`, `get`, `verify`, `revoke`, `supersede`, `total_count`.
- **Unit Tests**: 3/3 Rust unit tests pass (`cargo test` — register/verify/tamper-detection, attester-only revocation, atomic supersession to revision 2).

## 3. Privacy, Linkability & Honest Limitations
- **What stays off-chain**: Raw supplier HTTP responses, request parameters, buyer organization names, and commercial terms never touch the ledger.
- **Privacy & dictionary-attack analysis**: Hashing alone does not guarantee privacy. Because Stellar settlement transaction hashes are already public on-chain, linking `settlement_ref` to a public Stellar transfer reveals the payer/recipient/amount of that settlement. For `scope_commitment`, low-entropy capability names could be guessed via dictionary attack unless salted (`saltHex` supported in `computeScopeCommitment`). Organizations requiring confidentiality should supply a per-scope salt shared only with authorized counterparties.
- **What the contract guarantees**:
  1. Tamper-evident commitment existence at an immutable Stellar ledger sequence and timestamp.
  2. Cryptographic authorization of the `attester` address on `register`, `revoke`, and `supersede`.
  3. Public, independently queryable revocation and supersession state independent of Orbit's Postgres database.
- **What the contract does NOT guarantee**:
  - Truthfulness of arbitrary off-chain supplier responses.
  - Correctness of off-chain validation logic.
  - Independent human or corporate identity.
  - Sybil resistance.
  - Authenticity merely because a hash exists on-chain (verifiers must still evaluate attester trust policy and merchant signatures).

## 4. Operational Assessment (Costs, TTL, Archival & Upgrades)
- **Measured Testnet Deployment Cost**: `261,028` stroops (~0.0261 XLM) for WASM upload + contract instantiation.
- **Per-Commitment Marginal Cost**: ~100,000–120,000 stroops (~0.01 XLM on testnet, or ~\$0.000012–\$0.0012 depending on fee lane and XLM price; modeled conservatively at 12 micro-USD in Benchmark F).
- **Storage TTL & Archival**: Persistent storage entries extend TTL (`RECORD_TTL_THRESHOLD = 17,280` ledgers ~1 day, `RECORD_TTL_BUMP = 518,400` ledgers ~30 days). Expired records archive under Soroban state archival and can be restored via `RestoreFootprint` if historical audit is needed; procurement intelligence itself has a 24h–30d freshness window so 30-day TTL aligns naturally with operational freshness.
- **Upgrade Authority**: Immutable deployment by default (no admin upgrade backdoor in v1), avoiding centralized contract-replacement risk. New schema versions deploy as new contract instances referenced by `contractId`.

## 5. Live Stellar Testnet Proof
Recorded in [hardening-testnet-evidence.json](file:///C:/Users/dev/OrbitLens/docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json):
- **Contract ID**: `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH`
- **Deploy Tx**: `aa5ea4075d0233782f40374d2c3af26d7336dc576996c5f397f8d5891be67e5f` (Ledger `6468036`)
- **Commitments Registered**: 5 genuine server-observed procurement commitments (Ledgers `6468040`–`6468054`).
- **Independent Verification**: `node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json` verified `overallValid: true`, `state: "Active"`, `ledgerSequence: 6468046` with zero DB/API access.
- **Tamper Detection**: Modifying `validationResult` failed off-chain signature check (`EVIDENCE_DIGEST_TAMPERED`) and returned `exists: false` on Soroban.
- **Revocation**: Tx `24d325045f2ed3ad0aff0ee87a0ee16bf88409e9f7ba13d2d164547ab94b478e` (Ledger `6468055`) -> verified `state: "Revoked", active: false`.
- **Supersession**: Tx `f4debb9e4cefc9b63138a62d8f04138a08ebf82ebc9dd4c8d7a88d9aa11659e9` (Ledger `6468056`) -> old commitment `state: "Superseded"`, new commitment `state: "Active", revision: 2`.
- **Product Integration**: Orbit's `/execute-observed` anchors commitments when configured, `/intelligence/verify` and `/demo` query Soroban Testnet RPC directly, and revoked/superseded observations are excluded from `/requisitions/:id/decide`.
