# Phase I — Submission Draft & 60–90 Second Pitch (NOT PUBLISHED)

**Status:** Draft prepared for owner review. Existing DoraHacks `OrbitLens` BUIDL has **NOT** been modified pending written organizer clarification.

---

## 1. 60–90 Second Pitch Script

1. **The problem (10s):**  
   Autonomous agents are starting to pay for APIs on their own—weather feeds, structured extraction, summarization. Today, a thousand agents buy from the same endpoints and every single one pays to discover which cheap suppliers return broken data.
2. **Why existing payment infrastructure does not completely solve it (12s):**  
   Protocols like x402 and MPP settle payments on Stellar in seconds, and routers show provider-reported health—but a settled payment does not prove the delivered output met the buyer's acceptance criteria.
3. **Orbit's collective intelligence mechanism (15s):**  
   Orbit turns verified purchases into collective procurement intelligence. Before paying, the buyer freezes deterministic acceptance criteria. Orbit observes the supplier response directly without taking wallet custody, verifies Stellar settlement, checks Ed25519 merchant signatures, and anchors a minimal commitment on Soroban.
4. **Actual purchasing demonstration (18s):**  
   On Stellar Testnet, Agent A buys from a cheap unreliable MPP supplier (twice invalid) and a reliable x402 supplier (twice acceptable). All five server-observed, merchant-signed purchases are anchored in our Soroban contract `CDOOJJ...SOH`. When Agent B starts cold, it abstains without shared evidence—then reuses Agent A's verified observations to choose the reliable supplier on its first try.
5. **Verified economic and operational result (12s):**  
   In our deterministic 100-agent benchmark, Orbit cuts cost per acceptable outcome by 87.6% compared to independent calibration, breaking even at just 2 agents. We also compare fairly against a hardened centralized cache—it's ~0.78% cheaper inside one company, while Orbit wins when separate organizations need portable, independently verifiable evidence.
6. **The role of Stellar (10s):**  
   Stellar makes micro-payments economical via x402 and MPP, and Protocol 30 Soroban gives any organization zero-database verification and public revocation of procurement commitments.
7. **Future potential (8s):**  
   As autonomous agent commerce scales, Orbit provides the shared, verifiable procurement memory so one agent learns and every agent benefits.

---

## 2. DoraHacks BUIDL Submission Description

**Project Name:** Orbit  
**Tagline:** Collective procurement intelligence for autonomous agents. One agent learns. Every agent benefits.

### Overview
Autonomous purchasing agents repeatedly pay to calibrate the same machine-payable APIs because on-chain payment settlement does not guarantee acceptable delivery. **Orbit** connects non-custodial, server-observed Stellar payment execution (x402 & MPP), frozen buyer-side acceptance validation, Sybil-hardened collective intelligence, and a Protocol 30 **Soroban Procurement Evidence Registry** (`OrbitEvidenceRegistry`) so verified purchasing outcomes can be safely reused across organizations.

### What Makes Orbit Different
- **Server-Observed, Non-Custodial Evidence (`POST /api/procurement/orders/:id/execute-observed`)**: Orbit fetches the 402 challenge, verifies terms against frozen order expectations, lets the buyer sign locally, then sends the paid request directly to the supplier—eliminating client-submitted response substitution without taking wallet custody. Binds 16 canonical fields, verifies optional Ed25519 merchant signatures, and preserves legacy `CLIENT_SUBMITTED` trust labels honestly.
- **Meaningful Soroban Integration (`contracts/evidence-registry`)**: Deployed on Stellar Testnet at `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH` (ledger `6468036`). Anchors minimal off-chain commitments (never raw supplier payloads), supports attester-authorized `revoke` and `supersede`, and enables independent zero-database verification via CLI (`scripts/orbit-verify-soroban.mjs`) or one-click directly in `/demo`.
- **Sybil & Reputation Hardening**: Correlated-payer clustering, supplier self-purchase exclusion (`payer === recipient`), per-contributor caps, time decay, conflict detection, and explicit 5-state evidence quality classification.
- **Fair Competitive Benchmark (Baselines A–F)**: Includes a **Hardened Centralized Cache (E)** with identical validation controls; honestly discloses that E is ~0.78% cheaper inside a single trusted organization while Orbit (F) provides cross-org portability and independent verification.

### Genuine Stellar Testnet Evidence
- **Soroban Contract:** `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH` (Deploy tx `aa5ea4075d0233782f40374d2c3af26d7336dc576996c5f397f8d5891be67e5f`, ledger `6468036`)
- **5 Server-Observed, Merchant-Signed Purchases (MPP + x402, ledgers `6468039`–`6468053`)** + **Live Revocation** (`24d32504...`, ledger `6468055`) + **Live Supersession** (`f4debb9e...`, ledger `6468056`) recorded in `docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json`.

### Try It in 30 Seconds (Zero Wallet Required)
```bash
npm ci && npm run build && npm start
# Open http://localhost:3000 -> Click "Run experiment" -> /demo
# Verify a live Soroban commitment independently with zero DB:
node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json
```

### Material Limitations (Honest Disclosure)
- Controlled Stellar Testnet experiments use team-operated test accounts (\$0 mainnet spend); external paid commercial supplier validation has not been executed.
- Economic comparisons (A–F) are deterministic simulations powered by the real Orbit decision engine, not external market data.
- Defense-in-depth reputation controls bound manipulation but do not provide complete Sybil immunity across unrelated funded wallets.
