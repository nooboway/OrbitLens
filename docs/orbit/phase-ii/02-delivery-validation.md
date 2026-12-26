# 02 — Server-Side Delivery Validation

Implementation: `app/orbit-lib/validator.ts` (pure, deterministic, no network/FS/eval), `app/api/procurement/[...path]/route.ts`, migration `004.sql`, UI provenance display. Tests: `orbit-validator-test.mjs` (11/11), `orbit-phase2-api-test.mjs` (14 checks), testnet e2e (11 genuine txs server-validated).

## Model and trust boundary

Orbit holds no wallet keys. An authorized external agent pays the supplier and receives the response; it then submits settlement hash plus bounded response material to `POST /orders/:id/attempts`. The API:

1. Independently retrieves the settlement transaction from Stellar testnet RPC (`verify.ts`) and matches network, asset, recipient and exact atomic amount against the offer snapshot frozen at order creation.
2. Recomputes the **request binding digest** server-side from `{orderId, attemptId, attemptNo, orgId, supplierId, offerId, capabilityId, method, route, network, protocol, criteriaValidatorId}`; if material carries `requestDigest` it must match (`REQUEST_BINDING_MISMATCH` otherwise).
3. Runs the **order's frozen acceptance criteria snapshot** through the registry; the caller cannot change criteria fields (unknown request-body fields are ignored; a test posts a weakened `acceptanceCriteria` object with response missing a frozen field and gets `REQUIRED_FIELD_MISSING`).
4. Computes the response digest from submitted bytes and checks any supplied `responseDigest`; records bounded evidence.
5. Only when settlement verification passed and validator executed is provenance `SERVER_VALIDATED`. Non-simulated `SERVER_VALIDATED` outcomes are `authoritative=true`.

**Residual authenticity limitation (explicit):** because the client submits the response bytes after paying, server-side validation proves the bytes satisfy the frozen criteria and are bound to this attempt/order/supplier metadata, but cannot by itself prove the supplier actually sent those bytes. Optional merchant corroboration (below) compares the response digest, byte count, transaction, resource path and protocol with the merchant's independently reported observation stored by the OrbitLens collector; matching raises confidence but is still not independent validation (merchant can be the same team or collude). No trusted execution environment or supplier signatures are implemented. This is a documented residual risk, not silently treated as solved.

## Validator registry and criteria (versioned, allowlisted)

`criteriaVersion = 1`. Registered validators (unknown ids rejected with 400 at requisition creation; `/validators` exposes the registry):

| Validator | Version | Media | Max response | Defaults |
|---|---|---|---|---|
| `weather-json-v1` | weather-json-v1.1.0 | JSON | 65,536 B | required `temperature` number, `unit` string; range temperature −100..150; unit in C/F; content-type `application/json` |
| `extract-v1` | extract-v1.1.0 | JSON | 131,072 B | valid JSON (schema/fields supplied by criteria) |
| `summary-v1` | summary-v1.1.0 | JSON | 131,072 B | required `summary` string, min length 1 |
| `generic-json-v1` | generic-json-v1.1.0 | JSON | 131,072 B | valid JSON |
| `text-v1` | text-v1.1.0 | text/any | 131,072 B | status/content-length/latency/assertions |

Normalization supports combinations of:

- HTTP status allowlist (default 2xx).
- Content-type allowlist (exact base type, `type/*`, `*/*`, `+json` suffix; parameters like `; charset=utf-8` stripped; default `application/json` for JSON validators).
- JSON parsing (strict `JSON.parse` in try/catch, bounded size).
- JSON Schema subset (recursive, depth ≤ 12, ≤ 500 nodes, ≤ 12 keyword allowlist: type, required, properties, items, additionalProperties, minimum, maximum, minLength, maxLength, enum, const; no regex/pattern, no refs, no remote fetch, no code).
- Required fields (dot paths; arrays by numeric index), field types (integer/number/string/boolean/object/array), expected values, numeric ranges with optional expected ± tolerance.
- Declarative assertions: `exists`, `equals`, `not_equals`, `gte`, `lte`, `in`, `contains`, `length_gte`, `length_lte` (≤ 50, value required where applicable).
- Min/max content length and bounded evidence excerpt (≤ 2,048 chars).
- Latency requirement (`latency.maxMs` ≤ 3,600,000): derived from `requestStartedAt`/`responseReceivedAt` if both valid (reject negative or > 24 h), otherwise `latencyMs` if supplied; missing latency fails when a bound is required.
- Hard cap 262,144 bytes; validator-specific lower cap enforced before decoding; invalid base64 / NUL bytes rejected; oversized returns `RESPONSE_TOO_LARGE` without parsing or retaining body.

No arbitrary user-supplied executable code, expressions, regex or network calls exist.

## Evidence captured per attempt

Outcome columns (migration 004): `validation_provenance`, `authoritative`, `validator_id`, `validator_version`, `criteria_version`, `request_digest`, `response_digest`, `response_status`, `response_content_type`, `response_size`, `latency_ms`, `validation` JSONB (result, failures, checks, bounded redacted excerpt, caller delivery supplemental), `merchant_attested`, `merchant_evidence`, `settlement_tx_hash` (global unique). Attempt rows also record `evidence_provenance`, `response_digest`, `budget_day`, `supplier_budget_reserved`. Order/attempt identifiers, supplier identity, endpoint, task/criteria snapshots and settlement ledger/transfer remain in order/attempt/evidence records.

Retention/redaction: full raw response bytes are never stored; only digest, size, status, content type, latency, validation result and a ≤ 2,048-char excerpt are persisted. `redactExcerpt` strips private-key blocks, Bearer tokens, Stellar secret seeds, sensitive JSON keys (token/secret/password/api_key/authorization/seed/mnemonic) and emails before storage. Evidence is retained with the order (no automatic purge job in Phase II; operator retention policy documented in `08-operational-sustainability.md`).

## Verdict provenance

`validation_provenance` and separate `authoritative` boolean:

- `SERVER_VALIDATED`: validator executed server-side on bounded material for this attempt. Authoritative only if `simulated !== true` and settlement matched.
- `CALLER_ASSERTED`: legacy request shape without `material`; delivery.result/checks accepted only as supplemental. Order state may still show accepted/rejected/unknown, but `authoritative=false`, performance goes only to legacy counters, savings never claimable.
- `MERCHANT_ATTESTED`: represented as `merchant_attested=true` plus `merchant_evidence` (matched/checked/not found) on an outcome; provenance remains SERVER_VALIDATED or CALLER_ASSERTED. Merchant statements never count as independent validation and never upgrade a caller-asserted outcome to authoritative.
- `UNVERIFIED`: attempt before outcome, failed settlement mismatch, or missing evidence.

Historical Phase I outcomes/counters are not relabelled: migration default for existing outcomes is `CALLER_ASSERTED, authoritative=false`; existing performance `n_acceptable/n_invalid/n_unknown/n_settlement_failed` remain legacy/non-authoritative, and new authoritative counters are `n_validated_*`. Engine ranking reads only `n_validated_*`. A Phase I deployment therefore starts with zero authoritative evidence until new server-validated purchases occur, while all history stays visible.

## Merchant corroboration (P1)

`merchantAttestationFor` queries `orbit.responses` for `(trace, merchant, buyer)` only when offer metadata declares both `merchantSource` and `buyerSource` (otherwise `checked:false` without claiming attestation). It compares merchant-reported response proof `sha256` and byte count with computed response digest/size, transaction hash, resource path (exact route or route with query), and protocol. All must match for `attested:true`. Result stored in `merchant_evidence` and `merchant_attested`; schema supports counts separately (`n_merchant_attested`). Genuine testnet run: all 11 outcomes matched their merchant observation (`merchantAttested=true`, merchant supplier 9, budget supplier 2).

## 12 required acceptance tests mapping

| # | Requirement | Test / evidence |
|---|---|---|
| 1 | Correct response passes | validator test 1; API check 4; testnet x402/MPP forecasts server-validated acceptable |
| 2 | Malformed JSON fails | validator test 2; testnet/API invalid response tests |
| 3 | Missing required field fails | validator test 3; API check 8 (frozen unit field missing) |
| 4 | Incorrect expected value fails | validator test 4 (expected value + numeric tolerance boundary) |
| 5 | Incorrect content type fails | validator test 5 (missing/wrong fails; charset passes) |
| 6 | Excessive latency fails | validator test 6 (slow, missing, negative timestamps); testnet criteria enforces maxMs |
| 7 | Response substitution rejected | validator test 7 (request binding digest, digest mismatch); API check 10 |
| 8 | Duplicate validation idempotent | API check 5 (replay returns 200 idempotent, authoritative count stays 1) |
| 9 | Caller-asserted success cannot inflate authoritative stats | API check 7 (provenance CALLER_ASSERTED, authoritative false, validated count unchanged, legacy count separated, decision still cold-start) |
| 10 | Changed acceptance criteria rejected | API check 8 (weakened `acceptanceCriteria` in request body ignored; frozen criteria used; fails); criteria are immutable snapshot on order and requisition has no update endpoint |
| 11 | Oversized/malicious responses handled safely | validator test 10 (70 KB response, bad base64, NUL bytes, missing body, wrong status); API check 9 (oversized outcome invalid, excerpt null, no raw body stored) |
| 12 | Settlement-confirmed but delivery-invalid | API check 8 and testnet MPP invalid (genuine settle, invalid verdict, order rejected, spend counted, invalid authoritative count) |

Additional: refund over-attempt and unverifiable confirmed refund rejected (API check 8); tx reuse across orders rejected (check 6); changed settlement terms rejected (check 3).
