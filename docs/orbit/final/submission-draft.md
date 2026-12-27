# Orbit — Submission Draft (NOT PUBLISHED)

**Product:** Orbit — collective procurement intelligence for autonomous agents.
**Tagline:** What one agent learns, every agent benefits from.

## Short description

Autonomous agents buy the same APIs, weather feeds, extraction and summarization services over and over — and each agent pays to learn whether a supplier actually delivers acceptable results. Orbit turns verified purchases into collective procurement intelligence. When Agent A pays a supplier on Stellar (x402/MPP), Orbit independently verifies settlement and runs acceptance criteria frozen before payment against the delivered response. Only authoritative, server-validated, settlement-linked observations can enter the shared intelligence layer — metadata, digests and verdicts only, never private response bodies or customer data. Agent B starts cold, retrieves applicable evidence scoped by capability, validator, acceptance criteria hash, network/protocol and freshness, sees provenance and limitations, and gets a recommendation explained by the observations that informed it. Duplicate settlement transactions, caller-asserted claims, stale observations and out-of-scope workloads are rejected or excluded and reported.

## Live judge experience (local)

`npm ci && npm run build && npm start` → `/` headline "Why should a thousand AI agents pay to learn the same thing?" → **Run experiment** → `/demo`. No account, wallet, API key or payment is required. The interactive experiment runs the real Orbit decision engine in deterministic synthetic mode (workload, 1–100 agents, honest/untrusted/stale scenarios, duplicate/stale/cold-start/no-benefit actions) and separately displays genuine controlled Stellar testnet evidence. Simulation and controlled testnet are visually distinguishable; no savings percentages are hardcoded.

## Original contribution

- Collective purchasing evidence layer (migration 005 + `/api/procurement/intelligence*` + decision integration): opt-in cross-organization sharing of verified purchase outcomes with global settlement/digest uniqueness, capability+validator+criteria-hash scoping, freshness exclusion, pseudonymous contributors and explicit provenance/trust boundaries.
- Interactive judge experiment + demo API using the actual engine, plus integrity actions exercising implemented logic.
- Extends existing original Orbit engine, deterministic validators, policy/approval/budget controls, Stellar settlement verification, Agent402 discovery adapter and OrbitLens evidence foundation. No Agent402 server/client code, ERC-8004 code, Brace assets or other third-party source copied; no new npm dependencies. ERC-8004/Agent402/OpenRouter are cited research context only.

## Closest competing implementations

Agent402 (router/health/leaderboard/signed receipts/local MCP spend caps), OpenRouter provider routing (centralized production traffic telemetry), ERC-8004 draft trust registries (generic feedback/validation, payments orthogonal, Sybil attacks possible). Orbit differs narrowly: buyer-defined frozen server-side acceptance validation tied to independently verified Stellar settlement, opt-in integrity-checked cross-agent reuse, and transparent cold-start/abstention/savings discipline. A trusted centralized shared cache performs the same when contributors are honest; Orbit's verification overhead only pays off for integrity under untrusted/stale/malicious contributions.

## Genuine Stellar evidence (controlled testnet)

Five genuine testnet txs, ledgers 6452634–6452650 (full hashes/explorer links in `docs/orbit/final/evidence/collective-testnet-evidence.json`): Agent A buys Budget Forecast twice via MPP (settled, invalid delivery — shared as invalid), Northstar Forecast twice via x402 (accepted — shared); Agent B cold-start abstains without shared evidence, then with shared evidence recommends Northstar and buys via x402 (accepted — shared 5th observation). Controlled team merchant; both supplier labels and buyer identities share team testnet wallet/operator; not external market validation. Response bytes are client-submitted then server-validated (labelled serverObserved:false).

## Experiment results (deterministic synthetic — NOT external)

100 agents honest weather: independent calibration total cost $14.222680 vs shared cache $6.106060 vs Orbit collective $6.122300 (E 56.95% lower than independent; D/E identical decisions, E 0.27% more expensive than D due verification). Untrusted 25 agents: naive shared cache CPA $0.003910 / 28.4% acceptable; Orbit rejects fabricated claims → $0.001688 / 95.2%. Stale 25 agents: naive cache $0.015810 vs Orbit abstains (no fresh evidence; undefined cost, 1000 abstained task decisions). Extraction no-benefit 100 agents: cheapest $0.000824 < Orbit $0.000847 (no benefit). Full grid/partial overlap in `final-economic-evaluation.json`.

## Trust, security, limits

Authenticated operator-provisioned contributors; **not Sybil-resistant**; pseudonyms not independent-actor proof; evidence digest proves integrity/attribution within service, not truth of supplier origin; shared evidence requires authoritative SERVER_VALIDATED non-simulated outcomes with verified settlement; global unique settlement tx prevents replay; stale excluded; caller-asserted refused; cross-org isolation; demo public APIs rate-limited per IP (process-local), bounded input, no secrets/wallet/DB write; no mainnet spend; no paid infra; pre-existing npm advisories (toml/mppx) remain documented; internal review only, not independent audit.

## Eligibility

Official rules rechecked: deadline 2026-12-29 20:00 UTC; public repo full source + README + Stellar testnet evidence + run instructions; original/authorized work; no theme restriction. Existing OrbitLens BUIDL edit/replace vs separate Orbit submission remains unresolved — organizer message prepared in Phase III docs, not sent; existing submission untouched. Owner must resolve before any submission modification.

## Third-party attribution

OrbitLens MIT retained; new code under repository MIT license; no new dependencies; README/THIRD_PARTY_NOTICES updated; Agent402/ERC-8004 referenced as external sources only; controlled testnet uses existing OrbitLens example merchant/client; no Agent402 trademarks/assets.

## Deployment/rollback

No deployment performed. Local demo: `npm run build && npm start`; no DB needed for `/demo` read-only experiment/evidence (workspace needs `DATABASE_URL` + provisioning). Rollback: revert branch/deployment to Phase III or production baseline `7c1ce0e`; migrations 005 additive optional; leave shared table dormant if reverting. Do not replace production homepage/submission without owner approval.
