# Evidence flow

```mermaid
flowchart LR
  B[Standalone buyer] <-->|HTTP 402, signed retry, resource| M[Controlled merchant]
  M -->|Official payment SDK| S[Stellar testnet]
  B -->|Bearer-authenticated observations| C[Loopback collector]
  C -->|Receipt hash| R[Stellar RPC verifier]
  R -->|Independent transaction lookup| S
  R -->|Transfer XDR and decoded terms| D[(SQLite)]
  C -->|Validated trace events| D
  D --> A[Three integrity assessments]
  A --> E[Explorer and historical archive]
```

The buyer validates an exact network, contract, recipient and amount before signing. The merchant runs the relevant official protocol implementation. Each payment interaction receives a fresh trace UUID. A receipt hash links a client claim to an independently retrieved transaction. The verifier extracts transfer events and preserves the original transfer-event XDR. Local application timestamps and ledger close time have distinct provenance.

A unique source and event ID makes identical retries idempotent. Conflicting retries receive HTTP 409. Individual events may arrive out of order. The assessment is derived from the stored facts on read, so late evidence is included. Distinct operation and event coordinates within one transaction can support separate traces when each matches exactly one transfer and no other claim overlaps it. Repeated identical candidates and competing claims remain ambiguous. An unpriced claim conservatively overlaps every transfer. Split transfers are never summed. The API accepts allowlisted observations and never takes arbitrary RPC URLs. Each bearer credential maps to one persisted source.

Historical export selects the controlled HTTP client traces from the local store. Raw signatures, wallet keys and authorization headers are excluded from the evidence schema. The static judge interface runs without the collector. See the [submission walkthrough](submission.md) for the complete offline review path.
