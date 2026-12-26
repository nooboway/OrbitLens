# 05 — Stellar Execution and Evidence Bridge

Orbit does not hold wallet keys and does not sign payments. The authorized agent/client signs with its own Stellar account, executes the paid request (x402 Exact or MPP Charge), and submits the resulting transaction hash plus delivery evidence to the procurement API, which verifies settlement independently against Stellar RPC using the existing `verify.ts` `retrieve()` function.

## End-to-end sequence

1. **Requisition** → policy, budget, acceptance criteria, task spec stored.
2. **Decision** → eligible offers, baselines, chosen offer, frozen snapshot.
3. **Order** → `pending_approval` if threshold/exploration/non-recommended, else `authorized`; authorized cap = min(budget, attemptCost × maxAttempts).
4. **Approval** (if required) → approver/admin calls `/approve`; gets one-time token valid 10 minutes, scoped to order, offer and max amount; only digest stored.
5. **Execute authorization** → requester calls `/execute` with approval token; server verifies state, approval, cap, attempt count, reserves attempt cost atomically against daily budget, creates attempt (`executing`).
6. **Payment** → external agent runs existing repo flow (`examples/client.mjs <x402|mpp> <forecast|invalid|...>`), merchant (`examples/merchant.mjs`) or real external seller returns 402 challenge, client signs/settles, collector records buyer/merchant telemetry.
7. **Evidence submission** → `POST /orders/:id/attempts` with `{ attemptId, txHash, traceId, delivery: { result, checks }, refund?, expectedSettlement? }`.
8. **Independent settlement verification** → `retrieve(txHash)` from `verify.ts` (Stellar RPC). The API requires:
   - returned transaction hash equals submitted hash (case-insensitive),
   - at least one transfer with exact `asset`, `recipient` and `atomic` string match to the offer's `metadata.expectedSettlement` (or request's `expectedSettlement`).
   Mismatch records `SETTLEMENT_MISMATCH`, fails the order and releases the reservation. RPC not yet indexed returns 202 and leaves the attempt `executing` for retry (no fabricated outcome). If the offer has no expected settlement terms, the API refuses with 422 rather than accepting an unverifiable payment.
9. **Outcome** → after verified settlement, delivery is classified: `acceptable` only if `delivery.result === "validated"`, `checks.passed === true`, and `checks.validatorId` equals the order's acceptance criteria validator; `unknown` if delivery result is unknown/missing; otherwise `invalid`. Order becomes `accepted` / `delivery_unknown` / `rejected`. Reservation is converted to spent.
10. **Performance + savings** → supplier capability counters increment in the same DB transaction; duplicate outcome submission for the same attempt/tx is idempotent (200, no double count). Savings row is created with baseline unobserved (`claimable=false`, projected estimate recorded). Later `POST /orders/:id/savings` with finalized verified baseline order ids computes realized savings.

## What was actually executed (genuine Stellar testnet, no mainnet)

Harness: `scripts/orbit-e2e-testnet.mjs` (`npm run test:orbit:testnet`). Isolated temporary PGlite PostgreSQL-compatible DB + built Next server + existing `examples/merchant.mjs`/`examples/client.mjs` + disposable friendbot-funded accounts. No secret keys or tokens are saved to evidence. Result: **ORBIT TESTNET LIFECYCLE PASSED**, saved at `docs/orbit/evidence/testnet-lifecycle.json`.

- Accounts (disposable, testnet): payer `GCPXTSIZR3RKWJUIMM7KXRSI3OJEA3ZW7W4BOUWVNN7N23EUG62NM4TH`; merchant recipient `GBDKCHOKJHZM7HGKLQKDDP7CRXHGNUPFHVNEZAJTTIAMPQYTGP6EZN76`. Both were funded by friendbot only.
- 11 genuine testnet transactions, all `SUCCESS` with independently retrieved ledgers 6448174–6448202 (representative transactions below):

| Step | Protocol | Delivery | Tx hash | Ledger |
|---|---|---|---|---|
| x402 forecast | x402 | validated → acceptable | `293179e5152764eb14ded3cafdced1cc37b8e1caccfa04d9fbbd9c09a2c314ec` | 6448174 |
| MPP forecast | mpp | validated → acceptable | `686835ceafde3d9b26ceb386c636aa6e6095bdd64cf735e850afa141e67b36f9` | 6448176 |
| MPP invalid | mpp | invalid → rejected | `9299400fee9bbb7e51849c555f0e2baf6d8d1deba1e051b948c344c19575026a` | 6448178 |
| 5 calibration x402 runs | x402 | validated | e.g. `8ba138d7cc664ad22ec059c0fc6b5471383a55362567c1ed7c7ad34131c8d969` | 6448181–6448196 |
| Comparative Orbit arm | mpp | validated → acceptable | `dc3b19741c4aab3472a4227083fbadf2df578186880dea54dcf276bcad58ed66` | 6448198 |
| Comparative baseline invalid | mpp | invalid | `5f91f96d2ff6906faa33890fb6454e65bda8960e3eec3d18de41a9d7c19d658a` | 6448200 |
| Comparative baseline accepted | mpp | validated | `cf6557b172063565789a0effd36fbe6e30da58919df59a087eb37adfddc5101c` | 6448202 |

All 11 are listed in `testnet-lifecycle.json` with order ids and explorer links (`https://stellar.expert/explorer/testnet/tx/<hash>`).

## Accounting conventions and caveats

- Controlled testnet offers price services in micro-USD while actual settlement is testnet XLM/Stellar asset units. The harness deliberately uses the illustrative mapping **1 testnet XLM = $1** (x402 amount `30000` atomic = $0.003; MPP `20000` = $0.002). This is testnet-only bookkeeping, not a market FX claim.
- Both controlled supplier labels (`controlled-testnet-merchant`, `controlled-testnet-budget`) share the same team testnet merchant wallet and recipient. They are **not** independent external sellers. This is disclosed in evidence labels and every report.
- Untested paths that exist in code but were not exercised with genuine mainnet terms: settlement mismatch via a changed 402 recipient/asset/amount (the API's mismatch branch is implemented; API test covers unverifiable/fake hashes returning 202), refund confirmation, unknown-delivery order, and multiple attempts on one order (terminal orders stop after one finalized attempt; maxAttempts currently constrains authorization/attempt numbering rather than enabling cross-order automatic retries).
- `verify.ts` retrieval can lag indexing; the e2e harness retries up to 12 times on 202. Old testnet txs may be pruned from RPC in the future; evidence JSON retains the hashes and provenance.
