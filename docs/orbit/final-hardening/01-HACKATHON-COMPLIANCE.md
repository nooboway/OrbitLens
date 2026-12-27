# Orbit — Official Hackathon Compliance Matrix

**Event:** Stellar Hacks: Full Orbit (DoraHacks / Stellar Development Foundation)  
**Verified URLs:**
- `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules`
- `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`  
**Verification Date:** 2026-12-27  
**Reconfirmed Submission Deadline:** **December 29, 2026, 20:00 UTC** (12:00 UTC-8)  
**Time Remaining at Sprint Start:** ~59.5 hours (preserving >= 6 hours buffer for owner review, eligibility resolution, and final deployment)

## 1. Official Judging Criteria (Reconfirmed)

| Criterion | Weight | Official Question | Orbit Alignment & Evidence |
|---|---:|---|---|
| **Working Product** | **30%** | Does the code build, run, and accurately perform what is described in the README? | Full-stack Next.js + Postgres/PGlite procurement API, deterministic decision engine, server-observed x402/MPP execution, Soroban commitment registry on Stellar Testnet, interactive `/demo` requiring zero wallet/credentials, full automated test suite. |
| **Innovation** | **25%** | Is the project a novel implementation on Stellar or a creative spin on an existing concept? | Collective procurement intelligence for autonomous agents: server-observed delivery validation tied to verified Stellar settlement + portable Soroban commitment/revocation registry + Sybil-aware reputation controls. |
| **Market Fit** | **25%** | Is there a defined target audience, and is it something users would realistically adopt? | Target: teams operating autonomous purchasing agents buying machine APIs (weather, extraction, summarization). Honest differentiation vs centralized shared caches and Agent402; controlled testnet + synthetic economic analysis; external commercial validation honestly marked incomplete. |
| **Code Quality** | **20%** | Is the code structured well enough that another developer can trust and build upon it? | TypeScript strict typecheck, Biome lint, clean domain/transport separation (`app/orbit-lib/`), additive SQL migrations (`001.sql`–`006.sql`), Rust Soroban contract with unit tests, comprehensive regression & adversarial tests. |

## 2. Requirement & Eligibility Compliance Matrix

| Requirement | Classification | Rule / Expectation | Orbit Status | Verification / Action Needed |
|---|---|---|---|---|
| **Public open-source repository** | **Mandatory** | Public GitHub/GitLab/Bitbucket repo with full source code and open-source license | **PASS (local)** | MIT license retained (`LICENSE`, `THIRD_PARTY_NOTICES.md`). Push to public remote awaits owner approval. |
| **Clear README** | **Mandatory** | What the project does, who it is for, run instructions, honest notes on unfinished/mocked features | **PASS (updated in Phase I)** | Updated for <2-minute judge comprehension with explicit limitations and reproducibility commands. |
| **Runs on Stellar (Testnet or Mainnet)** | **Mandatory** | Must execute on Stellar Testnet or Mainnet with verifiable contract IDs and/or transaction hashes | **PASS** | Genuine Stellar Testnet x402 & MPP settlements + deployed Soroban Procurement Evidence Registry contract ID and invocation tx hashes. |
| **Reproducible run instructions** | **Mandatory** | Setup instructions, env vars (no secrets), commands/live links for judges to test independently | **PASS** | Zero-wallet `/demo` works locally with `npm ci && npm run build && npm start`; standalone Soroban verifier CLI runs against public Testnet RPC. |
| **Fresh code during hackathon period** | **Mandatory** | Only work completed during Dec 14 – Dec 29, 2026 is scored | **CONDITIONAL** | Orbit procurement + collective intelligence + final hardening built during the hackathon period on top of the existing OrbitLens submission. Written organizer clarification drafted (`14-ORGANIZER-CLARIFICATION.md`). |
| **Existing BUIDL modification / rename** | **Eligibility Gate** | Updating existing OrbitLens BUIDL to Orbit vs creating new BUIDL | **PENDING CLARIFICATION** | Organizer clarification message prepared immediately. **No duplicate submission created; existing BUIDL untouched until owner receives confirmation.** |
| **No theme / stack restriction** | **Optional / Open** | "Full Orbit" has no required theme or required tech stack | **ALIGNED** | Technologies (x402, MPP, Soroban) are used only where they deliver concrete product capability, not for checkbox decoration. |
| **Protocol 30 / ZK / Smart Accounts / RWA** | **Optional** | Mentioned in year-in-review celebration | **INTENTIONALLY EXCLUDED** | Not forced into Orbit because they do not strengthen Orbit's core procurement verification proposition. |
| **No secrets in repo / demo / artifacts** | **Mandatory (Security)** | Env vars documented without secrets | **PASS** | Automated secret scan across code, bundles, docs, and evidence archives. |
| **No mainnet expenditure / unauthorized deploy** | **Owner Boundary** | Zero mainnet spend, zero paid Agent402 spend, zero production deploy without approval | **ENFORCED** | All live runs strictly on Stellar Testnet with disposable Friendbot accounts. |
