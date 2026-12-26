# 05 — Supplier Equivalence Assessment

Goal: determine whether qualified suppliers can satisfy one **canonical workload spec and identical acceptance criteria**, not merely both advertise "extraction". Evidence: `evidence/supplier-registry.json`, `evidence/workload-specifications.json`, public OpenAPI docs fetched 2026-12-26.

## Canonical workload W-EXTRACT-TEXT-V1

- Input: fixed short forecast-style text repeated per task template (synthetic benchmark dataset v1, ground truth numeric): e.g. "Austin, Texas forecast: temperature 19 degrees Celsius, humidity 48 percent, sunny with light wind."
- Requested fields: `temperature` (number), `humidity` (number).
- Supplier-specific request encodings:
  - SiteCheck: `POST /api/extract` body `{text, schema:{type:"object", properties:{temperature:{type:"number"}, humidity:{type:"number"}}, required:["temperature","humidity"]}}`.
  - Vextorium: `POST /v1/extract-structured-data` body `{text, fields:["temperature","humidity"]}`.
- Frozen acceptance criteria (candidate, pilot not authorized): validator `extraction-fields-v1` v1.1.0, criteriaVersion 1; HTTP 200; content-type application/json; valid JSON object; requested numeric fields resolved either top-level or under `data`; `temperature` numeric expected ground truth ±0 tolerance (or per-task frozen expected ranges for non-integer dataset variants); `humidity` numeric expected ±0; latency ≤ 15,000 ms; content length 2..131,072 bytes; simulated=false, server-validation required.

## Equivalence findings

| Dimension | SiteCheck | Vextorium | Equivalent? |
|---|---|---|---|
| Task semantics | Extract fields from given text (or URL) | Extract fields from given text | **Yes for text extraction** (not URL/JS rendering) |
| Request shape | `text` + JSON schema | `text` + `fields` array | Adapter per supplier, same information supplied; schema expressiveness differs (SiteCheck supports types/schema; Vextorium field names only) |
| Response shape | Declared top-level object with exactly fields | Declared `{data:{fields...},found_fields,model}` | Not identical, normalized deterministically by `extraction-fields-v1`; wrapper/model metadata extra fields allowed |
| Model/backend | Llama 3.3 70B (per OpenAPI) | "local AI" (per OpenAPI) | Backend differs; quality/latency may differ intrinsically |
| Input limits | 12,000 chars stated | not stated in OpenAPI excerpt | SiteCheck limit lower; our short texts well within |
| Pricing | 0.004 USDC/call direct | 0.008 USDC/call direct | 2x price difference; both x402 exact Stellar USDC SAC |
| Retry/failure semantics | Unparseable model answer retried once then not charged | Not stated | Different failure charging; pilot must record actual settlement per call; invalid settled deliveries counted as spend |
| Response determinism | Model-backed, non-deterministic | Model-backed, non-deterministic | Same task repeated calls may vary; technical repeats not independent |
| Terms/rate limits | Not fully reviewed; rate limits unknown | Not fully reviewed; rate limits unknown | Unverified; blocking risk for pilot |

**Verdict: PARTIALLY EQUIVALENT — sufficient for a narrow exploratory text-extraction comparison only.** They accept the same fixed text task and can be judged by the same numeric acceptance criteria, so they are **candidates** for the external pilot. They are not identical products: different models, request/response shapes, limits and unknown terms/rate limits. Results cannot generalize to other extraction types (URL crawling, JS rendering, schemas, long documents) or other workloads. Weather sellers were excluded as non-equivalent sub-capabilities; Orthogonal excluded for no Stellar mainnet quote. If either candidate fails to produce server-validated acceptable JSON on paid calibration (requires authorization), the pilot must stop with fewer than 2 qualified suppliers rather than substitute incorrectly.

## Residual equivalence risks

1. Unknown rate limits could throttle repeated requests; if 429/timeout without settlement, record as no-spend transport failure; if settled but invalid/unknown, include in cost.
2. Unverified seller terms may prohibit automated benchmark use or require attribution; owner should review before paid use.
3. Only two suppliers and one workload; baseline B (Agent402 native) likely chooses SiteCheck (same as Baseline A) → no independent routing comparison.
4. Model hallucination/numeric error may create invalid deliveries; that is exactly the quality signal Orbit measures, but small n (4 tasks/arm) cannot estimate failure rates precisely.
