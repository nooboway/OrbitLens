# Orbit — Operational Procurement Demo & Stellar Lifecycle Verification

**Branch:** `feature/orbit-final-acceptance`  
**Date:** 2026-12-27

## 1. Public Operational Procurement Workspace (`/orbit`)
Judges can now test the **complete operational procurement lifecycle** without manually obtaining bearer tokens or funding wallets:
- Click **Try procurement workspace** on `/` or `/orbit`.
- Launches a short-lived (**15-minute TTL**), session-isolated sandbox (`POST /api/demo/workspace`) backed by the **exact real Orbit domain modules** (`evaluateOffers`, `normalizeCriteria`, `validateResponse`, `evaluateSupplierReputation`, `verifyEvidenceCommitment`).
- **Demonstrated stages**:
  1. Create requisition with frozen `weather-json-v1` acceptance criteria and policy caps.
  2. Compare offers & decide: toggle *Cold start (no shared evidence)* -> `INSUFFICIENT_EVIDENCE` vs *With Orbit shared evidence* -> `RECOMMENDED: Northstar Forecast`.
  3. Create purchase order -> test requester self-approval (blocked `403` Separation of Duties) -> authorize as separate approver with single-use scoped token.
  4. Run server-side deterministic delivery validation (`validateResponse`) against the controlled supplier payload, clearly badged **`RECORDED_TESTNET_EVIDENCE_REPLAY`** (never misrepresenting recorded evidence as new live spend).
  5. Click **Verify commitment live on Soroban Testnet** -> queries `https://soroban-testnet.stellar.org` in real time.
  6. Click **Test cross-org Agent B reuse** -> verifies peer `org-beta` transitions from `INSUFFICIENT_EVIDENCE` to `RECOMMENDED: Northstar Forecast`.

## 2. Independent Live Stellar Testnet & Soroban Verification
Executed via `node scripts/orbit-independent-soroban-audit.mjs` (raw output in `evidence/independent-soroban-audit.json`):
- **Contract:** `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH` (Protocol 30, `soroban-sdk v30.1.0`)
- **Active Commitment (`114eee89...`):** `exists: true`, `active: true`, `state: "Active"`, `ledgerSequence: 6468046`, attester `GB5GMT7M...ZAK7` confirmed.
- **Altered Commitment (`ffff...`):** `exists: false`, `active: false` (tamper rejected).
- **Revoked Commitment (`f0871172...`):** `exists: true`, `active: false`, `state: "Revoked"`.
- **Superseded Commitment (`2120b7ec...` -> `03cc90aa...`):** Old `state: "Superseded"`, New `state: "Active", revision: 2`.
- **Genuine Controlled Testnet Settlements (x402 + MPP):** 5 server-observed, Ed25519 merchant-signed purchases (MPP `20,000 stroops = 0.002 native XLM`; x402 `30,000 stroops = 0.003 native XLM`; ledgers `6468039`–`6468053`; `$0` mainnet spend).
