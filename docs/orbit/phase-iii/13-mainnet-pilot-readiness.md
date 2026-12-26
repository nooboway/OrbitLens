# 13 — Mainnet Pilot Readiness (No Execution)

Status: **prepared, disabled, not authorized, not executed.** Mainnet expenditure $0; paid API $0; wallet not funded; live runner refused by design. This document lists what is ready, what is missing, and what must be true before any paid request.

## Ready components

1. **Read-only mainnet verification** (`app/orbit-lib/mainnet-verification.ts`): retrieves public mainnet transactions from `https://mainnet.sorobanrpc.com`, decodes SAC transfer events, validates network/tx hash/status/asset/recipient/amount (optional bounds), rejects invalid hash/non-HTTPS; tested against public tx `a61d1e6c1fe98cfd53ecef2a80ac9c01c81159674f4790d987215d3e98d3da1d` (SUCCESS ledger 66181579, USDC SAC `CCW67…` 20,000 atomic = 0.002 USDC to SiteCheck payTo `GBIX2M…`), read-only, not an Orbit purchase. Evidence: `evidence/mainnet-readonly-reference-tx.json`.
2. **Pure pilot controls** (`app/orbit-lib/pilot-controls.ts`): validated config schema; approves only USDC SAC mainnet + `stellar:pubnet`, ≥2 HTTPS suppliers, valid recipients, prices ≤ per-purchase cap, non-expired config, owner authorization reference; plan computation; per-purchase/cumulative/duplicate/uncertain-state/settlement-term checks. Tests 7/7.
3. **Disabled runner** (`scripts/orbit-mainnet-pilot.mjs`): defaults dry-run; computes plan from config without reading secrets or making paid requests; `--verify-tx` performs read-only verification; `--execute` always exits 2 refusing live execution even if env flag set, with reasons including `LIVE_MAINNET_EXECUTION_DISABLED_PENDING_SEPARATE_OWNER_AUTHORIZATION_AND_RELEASE`. Evidence: `evidence/mainnet-pilot-dry-run.json` (plan 52 calls, expected 288,000 micros, worst-case 336,000 micros, within $2 cap; config not approved), `evidence/mainnet-pilot-refusal.json`.
4. **Frozen experimental artifacts**: dataset v1 hash, manifest, preregistration JSON, candidate pilot config, statistical analysis plan, break-even model.
5. **Fresh supplier validation** (free): SiteCheck and Vextorium available with 402 Stellar mainnet USDC quotes at previous prices; OpenAPI schemas captured; Orthogonal excluded (no Stellar accept).

## Not ready / required before paid execution

1. **Owner authorization**: explicit written approval at checkpoint with exact budget, suppliers, asset, network, caps, stop conditions. Prior proposed $2 is not authorization.
2. **Dedicated wallet**: owner supplies dedicated low-balance Stellar mainnet wallet (not production keys) with XLM reserve and USDC funds; wallet readiness currently **NOT READY**. No mainnet wallet exists in repo/config. The runner in this build intentionally contains no secret reading/signing code.
3. **Live execution implementation**: a separate authorized implementation must add direct server-observed HTTP request/response capture with x402 v2 exact Stellar mainnet payment signing via `@x402/stellar` (or equivalent), 402 challenge term validation against approved supplier/asset/recipient/amount/network, budget ledger persistence, duplicate idempotency across restarts, wallet balance checks via read-only Horizon, settlement verification using `mainnet-verification.ts` with retries, response validation using frozen criteria, and recovery/evidence preservation. This must be reviewed before enablement; it is not implemented in Phase III to honor the no-expenditure boundary.
4. **Seller terms review**: SiteCheck and Vextorium terms/privacy/acceptable use not reviewed in depth; owner or counsel should check automated benchmark use and rate limits before paid calls.
5. **Mainnet RPC limits/endpoint**: `mainnet.sorobanrpc.com` is public; rate limits/availability not guaranteed; read-only verification retries must handle outages (halt/records). No paid RPC subscription.
6. **Adequacy decision**: given synthetic evidence (`08`/`09`) showing frequent abstention at 20 calibration attempts and small savings per call, the owner must judge whether this exploratory pilot is worth $0.30–$0.40 irreversible spend and wallet setup friction. Expected information gain is limited (directional only, n=4 eval tasks/arm, Baseline B likely equals A); the pilot is best framed as a **technical end-to-end external integration and feasibility check**, not proof of economic advantage.

## Readiness verdict

**CONDITIONAL: framework/controls/read-only verification/frozen design are ready; live paid execution is intentionally not implemented/enabled and requires explicit owner authorization checkpoint + wallet + reviewed execution code.** If owner declines, independent external economic validation remains NOT EXECUTED and all conclusions rely on controlled testnet + synthetic + public read-only evidence as documented.
