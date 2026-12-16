# Product demo • 87 seconds

Use a fresh browser, 1440 × 960, at https://orbitlens-gamma.vercel.app. Keep tokens, address bar, notifications and private sessions off screen. The companion MP4 has burned-in captions and no audio. Use the following text for optional voiceover. The captions are also in [demo.srt](demo.srt).

## Shot list

| Seconds | Action |
|---|---|
| 0–11 | On / select Settlement and Delivery in the historical replay. |
| 11–19 | Choose Explore a real payment. Open [Payment DNA](https://orbitlens-gamma.vercel.app/payments/2cfd9c64-5482-4107-baad-6d7335532455). Read the two outcomes. |
| 19–37 | Expand Original receipt fields, scroll to Transfer comparison, then expand Transfer event and XDR. Show ledger 6270219 and the clock warning. |
| 37–45 | /explorer shows the denominator of 17. |
| 45–55 | /reconciliation, filter Invalid delivery. |
| 55–71 | /developers, show Node setup and expand Controlled testnet CLI. Do not execute checkout. |
| 71–87 | /about, move to the closing statement. |

## Narration

**0s** The payment succeeded. Did the purchase?

**4s** A machine bought a forecast on Stellar testnet.

**8s** The transfer settled. The response failed the buyer’s checks.

**13s** Open Payment DNA. No login or wallet required.

**18s** The service requested 0.001 XLM through MPP Charge.

**23s** The client’s receipt links this request to a transaction.

**28s** OrbitLens independently matched the amount, asset and recipient.

**33s** Ledger 6270219 confirms the transfer. Only the buyer checked the forecast.

**39s** Explorer separates settlement from delivery across 17 controlled interactions.

**45s** Twelve settled. Four of those responses failed validation.

**51s** Reconciliation groups exceptions so developers can investigate each cause.

**57s** Instrument an existing x402 Exact or MPP Charge buyer with the Node SDK.

**63s** The controlled CLI can also buy from a local service using test XLM.

**69s** The collector stores observations. Payment keys stay with the buyer.

**74s** OrbitLens combines agent payment observability and command-line checkout.

**80s** Non-custodial. Evidence-driven. Protocol-aware. Built on Stellar.

[Transfer references and limitations](EVIDENCE.md)


## Two responses, one failed validation

1. Open [Explorer on the preview](https://orbitlens-ba5byagmu-nooboway.vercel.app/explorer). Switch from historical Testnet to [Mainnet](screenshots/sprint-mainnet.png). Expand a wallet candidate and follow its Horizon link. Explain why a confirmed transfer leaves protocol and delivery unknown.
2. Show the [local x402 replay](screenshots/sprint-x402.png). The ledger match, paired response digest and forecast validation all agree.
3. Compare the [local MPP replay](screenshots/sprint-mpp.png). Both parties reported the same two bytes. The forecast was unusable even though settlement succeeded. Show the matching transaction in EVIDENCE.md.
4. Run `node sprint-accept.mjs` after building for a fresh browser replay without signing. The screenshots use disposable local sources and do not imply a hosted merchant integration.
