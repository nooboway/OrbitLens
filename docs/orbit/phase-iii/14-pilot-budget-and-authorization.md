# 14 — Pilot Budget and Authorization Checkpoint (Mandatory Stop)

**NO PAID EXECUTION AUTHORIZED. This is a request for explicit owner decision, not authorization.** Mainnet to date: **$0**. Paid Agent402: **$0**. Infrastructure: **$0**. Recoverable working capital deployed: **$0**. No wallet funded.

## 1. Qualified external suppliers
- `api.sitecheck-api.workers.dev` POST `/api/extract` — $0.004 USDC direct (0.004 USDC = 40000 atomic USDC SAC, 7 decimals), Stellar mainnet x402 v2 exact, asset USDC SAC `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`, payTo `GBIX2M7HNL2G2VYU5KZ446OSN55ZWHS3WBEUP4JTLS6R34VXIGTDOAFI`, timeout 300s; Agent402 route-execute tier $0.01 not used.
- `api.vextorium.com` POST `/v1/extract-structured-data` — $0.008 USDC direct (80000 atomic), same asset, payTo `GD6AWK4HTMG3FHNTXRFI2GZC2AQQCNQRFBMS5RXWYIJTEX2RR7GOYSAH`, timeout 300s; route-execute $0.05 not used.
- Fresh free revalidation 2026-12-26; prices/payTo match Phase II preflight; subject to change at authorization time.
- Excluded: Orthogonal (no stellar:pubnet accept in direct 402 quote despite Agent402 network=stellar filter); weather sellers non-equivalent sub-capabilities; free/unknown-payable rows.

## 2. Exact workload
W-EXTRACT-TEXT-V1: fixed synthetic short forecast texts (dataset v1, 20 tasks: 4 dev, 8 calibration, 4 evaluation, 4 heldout) requesting numeric fields `temperature` and `humidity`; frozen validator `extraction-fields-v1` v1.1.0 criteriaVersion 1, HTTP 200 JSON, exact/tolerance numeric truth, latency ≤15000 ms, bounded size. Calibration 20 attempts/supplier across 8 calibration tasks; evaluation 4 trials/arm over 4 evaluation tasks; heldout only if pre-approved and budget remains.

## 3. Frozen experimental methodology
`experiment/preregistration.json`, `experiment/dataset-manifest.json`, `06-experimental-methodology.md`, `07-statistical-analysis-plan.md`. Baselines A cheapest, B Agent402 native (expected equals A/sitecheck), C empirical best (shared calibration), D simple failover, E oracle not deployable; Orbit frozen engine minEvidence 20 conservative Wilson + abstention. Calibration expenditure charged to C and Orbit. Primary endpoint all-in cost per acceptable delivered outcome. No deviation after start without logged reason/effect.

## 4. Expected information gained
- Whether both external suppliers actually return server-validated acceptable JSON for the same frozen criteria on Stellar mainnet x402 direct pay; real settlement verification on mainnet; real latency/availability/rate-limit behavior; real calibration outcome distribution and how often Orbit abstains; real Baseline A/B/C/D vs Orbit point estimates; real end-to-end operational friction (wallet, 402 challenge, monitoring).
- What it cannot establish: statistical superiority, market-wide generalizability, long-term savings, rare failure rates, true willingness-to-pay/byer adoption; n=4 eval tasks/arm, effective 4 independent tasks, Baseline B likely identical to A, only one workload/2 suppliers. Synthetic seeding suggests frequent Orbit abstention and no advantage; pilot could cost time/funding and yield mostly abstention.

## 5. Statistical limitations
See `07`: n=4 tasks/arm (12 comparative calls) directional only; cluster dependence; calibration 20 repeats; 52 primary calls insufficient for power to detect 20% CPA difference (roughly ~100–400 independent observations/arm needed depending CV). No significance claims pre-registered. Orbit abstention possible (synthetic 60-replicate mean abstention 31.7% W1 / 90.0% W3 at 20 calibration attempts), so no forced purchases.

## 6. Minimum irreversible expenditure
$0 if declined. If authorized and only minimum calibration+comparative run: expected supplier spend ≈ **$0.30–$0.40**: calibration 20×($0.004+$0.008)=$0.24; comparative 12 calls (A/B sitecheck 8×$0.004=$0.032; Orbit up to 4×$0.008=$0.032; C/D derived from shared data no extra if replay/analysis; if live independent C/D calls added, add up to ~$0.048) ≈ $0.064–$0.112; retry/failure buffer included in range. Network fees negligible (≤0.1 XLM ≈ small; sponsor may cover). **Minimum viable pilot** = calibration + 12 comparative calls, ~$0.30–$0.40 expected; **stronger follow-up** = ≥100 independent tasks/arm (hundreds of calls, likely tens of dollars USDC-equivalent at $0.004–0.008; not proposed/authorized here; separate budget after pilot evidence).

## 7. Maximum irreversible expenditure
Hard proposed cap **$2.00** USDC-equivalent (config `maxTotalMicros=2000000`, `maxPerPurchaseMicros=10000` ($0.01) covering both suppliers' direct prices). Worst-case plan with 1 retry per order and 12 comparative calls at max price: 40 calibration calls $0.24 + up to 18 comparative attempts × $0.008 = $0.144 → ~$0.384; if all 52 primary + 50% retries at max price ~$0.624, still < $2.00. Config plan reports worst-case 336,000 micro-USD ($0.336) for primary 52 calls; retries buffer well within $2. Cap must halt runner; no auto top-up/expansion.

## 8. Recoverable capital requirements
- Working USDC: suggested **$0.50 USDC** funded to dedicated experiment wallet (expected spend ≤$0.40; remaining USDC ~$0.10–$0.20 recoverable/transferable; if more retries/heldout, top up only with new approval).
- XLM network reserve/working balance: Stellar account base reserve 1 XLM + 0.5 XLM per trustline/subentry; with USDC trustline ~1.5 XLM locked (recoverable on trustline removal/account closure), plus small fee buffer; suggested **2 XLM** working balance. XLM/USD market value unknown/volatile; owner funds externally. Not irreversible expenditure while held; reserve is locked working capital.
- Total capital to fund wallet ≈ $0.50 USDC + 2 XLM equivalent (rough order < $1–2 depending XLM price); funding/purchase friction exists (on-ramp/transfer). Do not use production keys/wallets.
- Recoverable at end: unspent USDC + remaining XLM after reserve/trustline closure; actual irreversible spend ~$0.30–$0.40 expected.

## 9. Security controls (implemented/tested)
Read-only mainnet verification module tested; pilot config validation/hashes/caps/asset/network/supplier allowlist; disabled runner default dry-run/no secret reading/no signing code in this build; live execution requires separate authorized implementation before spending; per-purchase and cumulative ceilings; duplicate idempotency; halt on uncertain budget/settlement term changes; evidence preservation; no production endpoint exposes mainnet execution; no secret logging. Residual: live execution path not implemented; no independent security audit; seller terms/rate limits unverified.

## 10. Known risks
Supplier terms/rate limits unknown; only 2 suppliers & 1 workload; Baseline B likely same as A (no routing comparison); potential supplier outage/change; USDC/XLM mainnet funding/key handling risk if owner supplies wallet; model output variability; mainnet RPC public endpoint availability; synthetic evidence suggests Orbit abstains often/doesn't beat simple baselines; small n cannot prove savings; opportunity cost of setup.

## 11. Funding requirements
Dedicated low-balance Stellar mainnet account with USDC trustline/balance (~$0.50 USDC) and ~2 XLM; owner funds externally; wallet not created/funded by agent. No paid infrastructure/credits required. USDC purchase/on-ramp or existing wallet transfer must be done by owner; keys never shared with Orbit server/repo/evidence.

## 12. Is the pilot worth executing?
**Marginal.** It is useful as a small technical/integration validation of Stellar mainnet x402 direct-pay + read-only mainnet verification + real supplier schema/terms, at low expected cost (~$0.30–$0.40). It is **not** justified as a commercial proof or as likely to show positive Orbit economics: synthetic evidence suggests frequent abstention and calibration cost disadvantage; n=4 tasks/arm yields only directional info; Baseline B likely equals A. If owner approves, treat as minimal engineering feasibility pilot with no product/savings claims. If owner declines, accept external economic validation as NOT EXECUTED and proceed with the Phase III repositioning recommendation based on existing evidence.

## Requested owner decision
- [ ] **Authorize** minimum viable pilot with hard cap $2.00 USDC-equivalent, dedicated wallet funding (~$0.50 USDC + 2 XLM), and approve implementing reviewed live runner + direct server-observed evidence capture. (Requires separate explicit written confirmation; silence ≠ approval.)
- [ ] **Decline/defer** mainnet expenditure; mark external pilot NOT EXECUTED and proceed with free validation/repositioning only.
- [ ] Additional constraint/decision: __________________________________.
