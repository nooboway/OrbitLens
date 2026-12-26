# 10 — Delivery Authenticity and Trust Model

This addresses the Phase II residual: server-side validation runs on **client-submitted response material**, which is stronger than caller-asserted verdicts but is not cryptographic proof that the paid supplier emitted those bytes.

## Threat model

| Threat | Current control | Guarantee class | Residual |
|---|---|---|---|
| Fabricated caller-submitted response that passes criteria | Server executes validator on bounded material; only `SERVER_VALIDATED`+non-simulated outcomes are authoritative; caller cannot assert authoritative success | **Server-observed validation of submitted material** + **asserted origin** | Caller can still fabricate bytes that satisfy schema; server has not directly observed supplier HTTP response. Optional merchant attestation required to corroborate origin |
| Caller-asserted verdict without material | Provenance `CALLER_ASSERTED`, authoritative=false, legacy counters only; savings endpoint requires SERVER_VALIDATED | Asserted + server classification | Historical/legacy observations remain visible but non-authoritative; tests confirm no upgrade |
| Response substitution between orders/suppliers | Expected request binding digest computed server-side from order/attempt/org/supplier/offer/route/criteria; material requestDigest mismatch rejected; approval binds supplier/offer; outcome bound to attempt | Server-observed binding + cryptographic SHA-256 digest | A caller could copy bytes from another supplier into a new order's material with correct new request digest; response bytes are not supplier-signed. Criteria match + optional merchant attestation mitigate; not provenance proof |
| Replay of previously valid response | Request digest includes order+attempt+criteria; duplicate attempt replay idempotent (no double count); global settlement tx uniqueness; outcome unique per attempt | Server-observed + DB unique constraints | Same supplier returning identical deterministic response for two legitimate orders is allowed (and could be replayed by a malicious caller between orders); no response-body uniqueness across orders because identical legitimate responses occur. Merchant attestation/digest match helps only when available |
| Incorrect request-response / settlement-response association | Attempt binding digest, settlement transfer exact match, tx hash identity, network check | Server-observed (RPC) + cryptographic digest | Response bytes not bound cryptographically to supplier's server by payment proof; x402 receipt proves payment/transaction, not body content unless supplier signs body/receipt (Agent402 signed receipt exists for its hosted direct calls; Orbit does not consume such receipts) |
| Supplier identity substitution | Offer registry/order snapshot supplierId+origin+route+recipient; discovery normalization host; execute uses snapshot; approval binds supplier | Server-observed config + asserted registry metadata | Origin/seller identity is operator/Agent402 metadata, not independently verified corporate identity; two hosts may share operator/payTo or be impersonated; no TLS pinning/registry attestation |
| Manipulated merchant attestation | Optional corroboration requires collector-stored merchant observation matching response digest+bytes+tx+resource+protocol; requires offer metadata buyer/merchant sources; stored separately `merchant_attested`; never upgrades caller-asserted | **Externally attested (merchant)**, not independent validation | Merchant can collude or be same team; merchant report stored by legacy collector auth; if collector/merchant compromised attestation false-positive possible; without attestation checked=false |
| Stale validation evidence | Acceptance criteria snapshot frozen at order; validator version stored; decisions use only authoritative outcomes; discovery timestamps/stale warnings shown | Server-observed metadata | Evidence validity itself has no expiry; a supplier can change behavior after old outcomes; rolling/decay not implemented (Wilson over all-time counts); blocked/recommended history can become stale over time |
| Duplicate outcome attribution | Unique attempt_id outcome, tx uniqueness, replay returns existing, performance counters update once per outcome | Server-observed transactions + DB constraints | No double-count path found; test API checks 5/6 |
| Merchant signs response cryptographically (strong authenticity) | Not supported by Orbit today (only digest equality with merchant report) | Missing capability | Would require supplier-signed receipts (e.g., Ed25519 over request/response digest, settlement) verified against published key and bound to endpoint/order |

## Evidence classification in Orbit

| Provenance | Meaning | Authoritative? |
|---|---|---|
| `CALLER_ASSERTED` | Legacy request shape without response material; checks/validatorId supplied by caller | No (legacy counters only) |
| `SERVER_VALIDATED` | Server executed allowlisted validator on bounded material bound by server-computed request digest + settlement verification; `authoritative=true` only if non-simulated | Yes |
| `MERCHANT_ATTESTED` | Orthogonal `merchant_attested=true` flag when collector merchant observation matches digest/bytes/tx/resource/protocol; applies to server-validated or caller-asserted outcome but does not upgrade caller-asserted authority | Separate field; never independent validation |
| `UNVERIFIED` | Attempt in progress / settlement mismatch / no outcome | No |
| Simulated | `simulated=true` on outcome; excluded from performance and savings (claimable false) | No |

Cryptographic vs server-observed vs asserted:
- Cryptographic primitives: SHA-256 digests (request binding, response body, merchant proof), hashed bearer tokens/approval tokens, Stellar tx hash/ledger/contract event data (chain-verified by RPC retrieval).
- Server-observed: RPC settlement retrieval/matching, validator execution on submitted material, DB uniqueness/atomic budgets, approval scope checks.
- Externally attested: optional collector-stored merchant response observation (digest/bytes/tx/resource/protocol).
- Merely asserted: origin/existence of client-submitted response bytes (unless merchant attestation matches); supplier identity metadata; seller terms; legacy delivery claims.

## Recommended architecture for independent paid pilot (if authorized)

Prefer **direct server-observed request/response collection** by the pilot runner: the runner (holding the dedicated wallet) sends the paid HTTP request and directly observes status/headers/body/latency, so evidence binds supplier endpoint, request digest, response digest, payment challenge terms, settlement tx, validator version, criteria digest, observation timestamp in one process without trusting an external caller. Even direct HTTPS observation is **not transferable cryptographic proof of origin** without supplier signatures/TEE/notary—it is stronger operational evidence. It should be labelled `PILOT_SERVER_OBSERVED` or mapped conservatively in provenance; do not silently relabel existing `SERVER_VALIDATED` client-submitted evidence.

## Security regression tests (existing + Phase III)

- Fabricated caller evidence cannot become authoritative: API check 7 (CALLER_ASSERTED, authoritative=false, validated counters unchanged, ranking still insufficient); Phase III check with trace? existing.
- Replayed responses/outcomes cannot duplicate authoritative outcomes: API check 5 (idempotent replay, count stays 1); check 6 (same tx across orders rejected 409).
- Valid response cannot be attributed to unrelated order: API check 10 (binding mismatch REQUEST_BINDING_MISMATCH -> invalid); check 3 changed terms rejected.
- Settlement evidence cannot be reused: API check 6; migration unique indexes.
- Invalid/missing attestations cannot upgrade provenance: `merchantAttestationFor` requires material responseDigest + source metadata + matching proof; caller-asserted (no response digest) yields attested=false; e2e only marks true when digest/bytes/tx/resource/protocol all matched (11/11 controlled).
- Criteria frozen: API check 8 (weakened criteria override ignored; missing frozen field invalid).
- Unknown delivery remains unknown: code path when material absent and delivery.result unknown; Phase I tests / state rendering; no automatic upgrade.

## Residual trust risk statement

Orbit currently offers **server-validated evidence bound to settlement and frozen criteria, with optional merchant corroboration**—not independent cryptographic proof of supplier response origin. For consequential spend or external savings claims, Orbit should either (a) collect responses directly in a controlled runner/gateway, and/or (b) verify supplier-signed receipts (Ed25519/agent402-style signed response digest) and bind them to settlement and acceptance criteria. Both are future work; neither is claimed today.
