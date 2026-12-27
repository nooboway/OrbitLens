# Orbit — Final Submission Draft & 60–85 Second Pitch (NOT PUBLISHED)

**Important Eligibility Dependency:** Existing `OrbitLens` BUIDL on DoraHacks has **NOT** been modified. Send the organizer clarification message in [14-ORGANIZER-CLARIFICATION.md](file:///C:/Users/dev/OrbitLens/docs/orbit/final-hardening/14-ORGANIZER-CLARIFICATION.md) before updating the submission.

---

## 1. 60–85 Second Pitch Narrative (Centered on the Interactive Procurement Network)

- **0–5s (Repeated learning problem):** Open directly on Orbit's homepage — *"One agent learns. Every agent benefits."* Autonomous agents buying machine APIs on Stellar repeatedly pay to rediscover which cheap suppliers return broken data.
- **5–20s (Independent agents calibrating):** Click **Launch experiment** into `/demo`. On the left canvas, watch Independent Agents 1–5 each pay to probe Atlas Weather (cheap, 70% failure rate) and Northstar Weather separately — burning repeated calibration spend.
- **20–35s (Orbit agents sharing verified outcomes):** On the right canvas, Agent 1's server-observed, Stellar-settled outcome enters Orbit's Verified Memory; Agents 2–5 verify and reuse that observation, routing directly to Northstar without redundant calibration.
- **35–50s (Economic & operational comparison):** Reveal the completed result (87.6% lower synthetic cost per acceptable outcome vs independent agents at 100 agents; break-even at 2 agents) and open **Advanced comparison (A–F)** to show our honest benchmark against **Hardened Centralized Cache (E)** (~0.78% cheaper inside one company, whereas Orbit adds cross-org portability and independent verification) plus one-click Sybil/stale/no-benefit stress tests.
- **50–70s (Genuine Stellar verification & tamper rejection):** Scroll to **Genuine Stellar Testnet and Soroban verification**, select one of the 5 real server-observed, Ed25519 merchant-signed purchases (MPP `20,000 stroops = 0.002 XLM` / x402 `30,000 stroops = 0.003 XLM`), and click **Verify selected commitment on Soroban** -> live Testnet RPC returns `VERIFIED ACTIVE` from `CDOOJJ...SOH`. Click **Test altered commitment** -> immediately rejected (`exists: false`).
- **70–85s (Why portable procurement intelligence matters):** Stellar x402/MPP makes micro-payments fast and economical, and Soroban turns verified purchasing outcomes into portable, revocable shared memory across organizations.

---

## 2. DoraHacks BUIDL Description

**Name:** Orbit  
**Tagline:** One agent learns. Every agent benefits. Collective procurement intelligence for autonomous agents on Stellar.

### What Orbit Does
Orbit gives autonomous purchasing agents a shared memory of verified API purchases on Stellar (x402 and MPP). Before paying, a buyer freezes deterministic acceptance criteria. Orbit observes the supplier response directly without taking wallet custody, verifies Stellar settlement on RPC, verifies optional Ed25519 merchant signatures, applies Sybil and freshness controls, and anchors minimal commitments in a Protocol 30 **Soroban Procurement Evidence Registry** (`CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH`).

### Try It in 30 Seconds (No Wallet or Credentials Required)
```bash
npm ci && npm run build && npm start
# Open http://localhost:3000 -> Click "Launch experiment" -> /demo
# Independent zero-DB Soroban CLI verification:
node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json
```

### Genuine Stellar Testnet Evidence (Native XLM Amounts, $0 Mainnet Spend)
- **Soroban Contract (Protocol 30, `soroban-sdk v30.1.0`):** `CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH` (deploy ledger `6468036`, deploy fee `261,028 stroops = 0.0261028 XLM`).
- **5 Server-Observed, Ed25519 Merchant-Signed Purchases:** 2 MPP invalid (`20,000 stroops = 0.002 XLM` each) + 3 x402 acceptable (`30,000 stroops = 0.003 XLM` each), ledgers `6468039`–`6468053`.
- **On-Chain Lifecycle Proof:** Active verification (`114eee...`, ledger `6468046`), live revocation (`24d325...`, ledger `6468055`), and live supersession (`f4debb...`, ledger `6468056`, revision 2).

### Honest Boundaries & Limitations
- Deterministic synthetic benchmark results (Baselines A–F, denominated in micro-USD) are powered by the real Orbit decision engine, not external commercial market data.
- Inside a single trusted company, a hardened centralized cache (Baseline E) achieves the same decisions at ~0.78% lower cost; Orbit (F) is justified when separate organizations require portable, independently verifiable commitments and public revocation.
- Controlled Testnet runs use team-operated disposable accounts; external paid supplier validation and human usability studies remain unexecuted.
