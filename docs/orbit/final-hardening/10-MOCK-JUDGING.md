# Phase H — Adversarial Mock Judging & Conservative Assessment

This review attempts to disqualify Orbit's own proposition using skeptical judge scrutiny and the official **Stellar Hacks: Full Orbit** judging weights (**Working Product 30%**, **Innovation 25%**, **Market Fit 25%**, **Code Quality 20%**).

## 1. Fifteen Skeptical Judge Questions

1. **Why does Orbit need to exist?**  
   Because autonomous agents buying machine APIs (weather, extraction, summarization) face a repeated-calibration problem: a settled HTTP 402 payment does not guarantee usable output, and every independent agent currently pays to rediscover which suppliers fail.
2. **Who would use it today?**  
   Engineering teams operating fleets of autonomous purchasing agents across x402/MPP endpoints who want policy-gated procurement and shared outcome intelligence without blindly trusting supplier self-reported metrics. Today this is an early-stage emerging market (honest weakness: commercial volume is still nascent).
3. **Why would developers adopt it instead of building a shared cache?**  
   *Honest answer:* Inside a single company that trusts its own database, **they shouldn't**—our own Benchmark E (Hardened Centralized Cache) proves a single-operator cache is slightly cheaper (~0.5%–1.5% lower overhead) with identical decisions. Developers adopt Orbit (Benchmark F) when **multiple independent organizations** want to share procurement intelligence without trusting one company's mutable database, requiring portable, tamper-evident commitments and public revocation on Soroban.
4. **What does Orbit contribute beyond Agent402?**  
   Agent402 provides seller discovery, routing, provider health, and signed direct-call receipts. Orbit adds **buyer-defined frozen acceptance criteria** validated server-side, **cross-organization sharing of buyer delivery verdicts**, Sybil/concentration defense-in-depth, and **portable Soroban commitment/revocation anchoring**.
5. **Why is Stellar essential?**  
   Stellar provides low-fee sub-5-second settlement for x402 and MPP machine payments (making micro-purchases like \$0.002–\$0.003 economical) AND hosts the Soroban `OrbitEvidenceRegistry` contract for cheap (~0.01–0.026 XLM) tamper-evident commitment and revocation anchoring.
6. **Does Soroban provide a meaningful product capability?**  
   Yes—narrowly and honestly scoped. It gives separate organizations independent, zero-DB verification of commitment existence, attester authorization, ledger timestamping, and revocation/supersession state, directly wired into `/execute-observed`, `/intelligence/verify`, `/demo`, and `scripts/orbit-verify-soroban.mjs`.
7. **Who decides whether a supplier response is correct?**  
   The buyer defines deterministic, declarative acceptance criteria (`validatorId` + JSON schema/ranges/assertions/latency) frozen *before* payment; Orbit executes the allowlisted server-side validator directly on server-observed bytes.
8. **Can suppliers manipulate their own reputation?**  
   Partially bounded, **not eliminated**. Self-purchases (`payer === recipient`) are blocked, shared-payer Sybils are clustered, per-contributor volume is capped at 5, and conflicting reports trigger `CONFLICTING_EVIDENCE`. A well-funded adversary using unrelated wallets can still attempt manipulation—disclosed honestly.
9. **What happens when Orbit cannot establish confidence?**  
   Orbit abstains (`INSUFFICIENT_EVIDENCE`, `STALE_EVIDENCE`, `NO_MEANINGFUL_DIFFERENCE`, or `CONFLICTING_EVIDENCE` requiring explicit approval). Fallback exploration is disabled by default and requires explicit cap + human/policy approver token.
10. **Does the economics remain favorable after including all costs?**  
    Relative to **independent per-agent calibration (Baseline C)**, yes—break-even occurs at **2 participating agents** in the weather workload, with large total-cost reductions at 10–100 agents even after verification, coordination, and Soroban registry fees. Relative to **cheapest-already-reliable (Extraction)** or **Hardened Central Cache (E)**, Orbit has **no raw cost advantage**—reported openly.
11. **Can independent organizations verify evidence?**  
    Yes: `node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json` verifies both the Ed25519 envelope and the live Stellar Testnet Soroban contract with zero access to Orbit's DB or API.
12. **Does the product work for a first-time visitor?**  
    Yes: `/` -> **Run experiment** -> `/demo` works locally with zero wallet, zero DB, and zero credentials, including live Soroban Testnet RPC verification.
13. **Can a judge reproduce the claimed result?**  
    Yes: every benchmark (`orbit-hardening-economics.mjs`), unit/adversarial test (`orbit-hardening-test.mjs`), Soroban Rust test (`cargo test`), CLI verifier (`orbit-verify-soroban.mjs`), and live Testnet E2E (`orbit-hardening-e2e-testnet.mjs`) is scripted and deterministic.
14. **What important assumptions remain unproven?**  
    External paid commercial supplier failure rates, real-world multi-company adoption willingness, and human usability testing with >= 3 external participants.
15. **Which claims would a skeptical judge successfully challenge?**  
    - *"Commercial market demand is proven"* -> We explicitly do **not** claim this.
    - *"Completely Sybil-proof"* -> We explicitly disclaim this.
    - *"Cheaper than a centralized cache"* -> We explicitly prove Baseline E is slightly cheaper and position Orbit on portability/verifiability instead.

## 2. Conservative Weighted Judging Assessment

| Criterion | Weight | Claimed Capability & Evidence | Remaining Weaknesses | Est. Strength | Confidence |
|---|---:|---|---|---|---|
| **Working Product** | **30%** | Full Next.js app, server-observed x402/MPP, live Soroban contract (`CDOOJJ...SOH`), 5 real testnet txs + revoke/supersede, zero-wallet `/demo`, full test suites passing. | Production live URL not yet redeployed on this branch (awaiting owner approval); human usability test pending. | **26 / 30** | High |
| **Innovation** | **25%** | Novel synthesis of buyer-frozen server-observed validation + collective procurement intelligence + Protocol 30 Soroban portable commitment/revocation registry + honest E-vs-F differentiation. | Narrow wedge vs centralized cache when single-operator trust is acceptable; not fully Sybil-immune. | **21 / 25** | High |
| **Market Fit** | **25%** | Clear target audience (autonomous agent teams), honest negative cases preserved, controlled testnet + break-even economics. | No external paid commercial pilot yet (requires owner spend authorization); autonomous x402 market still early. | **17 / 25** | Medium |
| **Code Quality** | **20%** | Clean TS strict typecheck, 0 Biome lint errors, additive SQL migrations `001`–`006`, Rust `no_std` Soroban v30 contract with unit tests, comprehensive adversarial tests. | Pre-existing transitive `toml`/`mppx` npm advisories (not reachable); process-local rate limiter. | **18 / 20** | High |
| **Conservative Total** | **100%** | Strong technical credibility, unusually high intellectual honesty, verifiable live Stellar/Soroban execution. | Eligibility clarification pending; external commercial validation & human usability study remain open. | **82 / 100** | Medium-High |
