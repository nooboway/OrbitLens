# Payment DNA · 100 seconds

The companion video is a captioned, silent walkthrough of the public release candidate. The two archived testnet purchases use separate buyer and merchant credentials under one operator. No new payment is made during viewing.

## Two responses, one failed validation

Start at the homepage, then compare the [x402 forecast](https://orbitlens-gamma.vercel.app/payments/370d8adc-36c9-45b3-a212-7541755d2e20) with the [MPP forecast](https://orbitlens-gamma.vercel.app/payments/d2881845-0a7a-47f7-a901-7b9e11929895). Inspect the transfer comparison and expand the merchant observation. [Evidence](EVIDENCE.md) includes transaction links and scope. [Captions](demo.srt) are timed for optional narration.

**0s** An agent buys a forecast. Stellar confirms payment. Did the agent get usable data?

**10s** Compare two real testnet checkouts. Both buyers and merchants recorded response fingerprints.

**20s** The x402 buyer paid 0.0023 test XLM. Its forecast passed validation.

**30s** Stellar RPC confirms the transfer amount, asset and recipient independently.

**40s** The buyer and merchant reported the same response digest. This is participant evidence.

**50s** Now compare MPP Charge. The transfer settled, but the forecast failed validation.

**60s** Both sides reported the same two bytes. Matching fingerprints cannot prove usefulness.

**70s** Follow the receipt to ledger 6284887. Settlement and delivery answer different questions.

**80s** The Stellar CLI starts checkout. Developer instrumentation connects it to reconciliation.

**90s** Stellar enables machines to pay. OrbitLens helps developers understand what happened when they did.
