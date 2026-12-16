# OrbitLens

**The payment succeeded. Did the purchase?**

OrbitLens follows x402 and MPP purchases on Stellar from request to receipt. Payment DNA compares independently matched transfers with client-reported delivery, so developers can find payments that settled but returned unusable results.

## Project description

Imagine a weather agent paying for a forecast. The ledger confirms the payment, but the API returns a response the agent cannot use. Where should the developer look first?

Open [a real example](https://orbitlens-gamma.vercel.app/playground/2cfd9c64-5482-4107-baad-6d7335532455). The MPP buyer reported a request, a challenge for 0.001 test XLM and a receipt. OrbitLens independently found the expected Stellar transfer in ledger 6270219. The client reported that its forecast validation failed. This was an intentional test. It shows why transaction success and purchase success must be evaluated separately.

## Innovation

Payment DNA brings three questions into one investigation. Financial integrity compares the expected asset, amount and recipient against a specific transfer. Protocol integrity evaluates the available observations linking payment and request. Delivery integrity records what the buyer could validate. A receipt does not prove that relationship cryptographically, and the ledger cannot establish response quality. Missing evidence stays visible.

## Stellar integration and architecture

The independent buyer uses x402 Exact or MPP Charge on Stellar testnet. The Node SDK reports selected events to a Next.js collector. PostgreSQL persists source-specific observations, assessments and transfer allocations. The verifier reads Stellar RPC contract events, decodes XDR and checks the transfer independently. The Explorer shows outcomes and Reconciliation groups cases worth investigating. The CLI supports controlled checkout with disposable testnet accounts. OrbitLens never takes custody of funds.

## Why it matters

Combining the Agent Payments Dashboard and Checkout for the CLI ideas gives a developer a path from running a purchase to explaining its outcome. An agent team could investigate retries, an API provider could reproduce a disputed response and a payment operator could separate missing evidence from an actual mismatch. A hosted investigation workspace could serve those teams as machine commerce grows.

## Working evidence

[Live application](https://orbitlens-gamma.vercel.app) / [About](https://orbitlens-gamma.vercel.app/about) / [Developer guide](https://orbitlens-gamma.vercel.app/developers) / [Repository](https://github.com/nooboway/OrbitLens)

[MPP transfer](https://stellar.expert/explorer/testnet/tx/763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc) and [hosted x402 transfer](https://stellar.expert/explorer/testnet/tx/39d87c64139b5ebacd9675d6da80cec200bb830f042536b2f25c3a4a87c2a27d).

The public explorer contains 17 historical interactions. Across five controlled datasets, 18 of 23 interactions matched unique settlements totaling 0.038 test XLM. Nine had validated responses, seven had invalid responses and two had unknown delivery. Five stopped after the challenge. These are test cases. External mainnet indexing is limited and excluded.

Suggested descriptive tags if supported: Agentic Payments, Developer Tooling, Payment Infrastructure, Analytics. No competition track is claimed. Development used AI assistance for engineering, testing and documentation.


## Compare paired reports

[Valid x402 forecast](https://orbitlens-gamma.vercel.app/payments/370d8adc-36c9-45b3-a212-7541755d2e20) · [Invalid MPP forecast](https://orbitlens-gamma.vercel.app/payments/d2881845-0a7a-47f7-a901-7b9e11929895)

OrbitLens now compares buyer and merchant response fingerprints alongside independent Stellar settlement checks. In a controlled testnet MPP purchase, both parties reported the same response, yet the client rejected it as an invalid forecast. A separate public mainnet view distinguishes provider totals from independently inspected wallet credits. See [evidence and scope](EVIDENCE.md#separate-sprint-records).
