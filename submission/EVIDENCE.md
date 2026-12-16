# Check the purchases

23 controlled interactions include 18 unique matches for 380,000 stroops. Nine validated, seven invalid, two unknown and five challenge-only. Mainnet observations are excluded.

[Valid x402 forecast](https://orbitlens-gamma.vercel.app/payments/370d8adc-36c9-45b3-a212-7541755d2e20) · [Invalid MPP forecast](https://orbitlens-gamma.vercel.app/payments/d2881845-0a7a-47f7-a901-7b9e11929895)

The examples use native test XLM. Each receipt is reported by the buyer. Delivery is also a client observation. The ledger independently establishes the transfer.

## x402 / validated / historical

0.001 test XLM, matched on Stellar testnet ledger 6270225.

[c3e8b3a97a99c4d943c72c480588fa0e36419eb6ec3f81c07dfe2a1173e6a7ac](https://stellar.expert/explorer/testnet/tx/c3e8b3a97a99c4d943c72c480588fa0e36419eb6ec3f81c07dfe2a1173e6a7ac)

[Open Payment DNA](https://orbitlens-gamma.vercel.app/playground/1e53f1d2-7b00-401e-9c4e-16dca62c236a)

## x402 / invalid / historical

0.001 test XLM, matched on Stellar testnet ledger 6270230.

[ff2eba47c75cdff42bcc140d93da8c609db0336e1ed78188223f02b1444fb6ee](https://stellar.expert/explorer/testnet/tx/ff2eba47c75cdff42bcc140d93da8c609db0336e1ed78188223f02b1444fb6ee)

[Open Payment DNA](https://orbitlens-gamma.vercel.app/playground/6b1d61e9-5a5c-4f30-ae20-bca183672a7f)

## mpp / validated / historical

0.001 test XLM, matched on Stellar testnet ledger 6270216.

[ca8294804b74c5280e4bf4103f82f08204ed33f0b6f54ffe6adf9c3161fef84e](https://stellar.expert/explorer/testnet/tx/ca8294804b74c5280e4bf4103f82f08204ed33f0b6f54ffe6adf9c3161fef84e)

[Open Payment DNA](https://orbitlens-gamma.vercel.app/playground/fb552139-a63c-4ce1-a82b-e9f135e0317d)

## mpp / invalid / historical

0.001 test XLM, matched on Stellar testnet ledger 6270219.

[763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc](https://stellar.expert/explorer/testnet/tx/763e030f08e6d32181356392a24a2741205cc5fd30cc343d702500d02b75bebc)

[Open Payment DNA](https://orbitlens-gamma.vercel.app/playground/2cfd9c64-5482-4107-baad-6d7335532455)

## x402 / validated / hosted

0.003 test XLM, matched on Stellar testnet ledger 6280266.

[39d87c64139b5ebacd9675d6da80cec200bb830f042536b2f25c3a4a87c2a27d](https://stellar.expert/explorer/testnet/tx/39d87c64139b5ebacd9675d6da80cec200bb830f042536b2f25c3a4a87c2a27d)

[Sanitized hosted investigation](../docs/hosted-evidence.json) for trace 4b74fd74-7652-47eb-99ea-9617aeebde65. The [private route](https://orbitlens-gamma.vercel.app/payments/4b74fd74-7652-47eb-99ea-9617aeebde65) requires the matching source. No credentials are needed for the file.

See [all five datasets](../docs/evidence-manifest.json). For hosted rows, the manifest protocol field contains the correlation assessment. The rail is recorded in events[0].protocol.


## Separate sprint records

[Controlled testnet capture](../docs/sprint-testnet.json) contains two new traces outside the historical and connected totals. x402 paid 23,000 stroops on ledger 6284884 ([transaction](https://stellar.expert/explorer/testnet/tx/01d8214237914522c53502f0d04a6b437698af6982ee000299d702c70771aebf)). MPP paid 17,000 on 6284887 ([transaction](https://stellar.expert/explorer/testnet/tx/0c4857b8fde81c3586c63862f0b314fa6b1dfab346efcf46982db98cef065ccb)). Both were independently matched. The configured merchants used different ports and paths and shared a test recipient. Both digest pairs agreed. Only x402 returned a valid forecast.

[Mainnet snapshot](../public/network.json) joins [Agent402 revenue](https://agent402.tools/api/revenue) and [daily data](https://agent402.tools/api/revenue/daily) with Horizon transaction success and wallet credit effects. Two live syncs retained the same seven hashes and cursor. One internal reference matched the recipient, USDC issuer and nominal amount. One older canary carries provider-reported x402 attribution. Five other transactions remain candidates. The provider's $0.017 external aggregate cannot be inferred from this sample. No attributable external Stellar MPP transaction was established.

The first sync samples six recent payment operations plus explicit references. Subsequent runs advance a paging token, retain at most 60 hashes and flag possible truncation at 200 effects. The local snapshot is replaced only after successful reads. Commit and rebuild to publish. An interrupted process may leave a lock file. Check for an active writer before clearing it. This is a partial wallet view. Unrelated transfers, older payments, other wallets and off-chain delivery are outside its coverage.
