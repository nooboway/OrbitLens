# 04 — External Supplier Discovery (Free Revalidation)

Revalidated 2026-12-26 by `scripts/orbit-phase3-suppliers.mjs` using only free public Agent402 discovery, unauthenticated HTTP 402 quote reads and public OpenAPI docs. No payment, wallet signing, mainnet transaction or Agent402 paid call occurred. Evidence: `evidence/supplier-registry.json`, `evidence/workload-specifications.json`.

## Fresh discovery result

Agent402 `POST /api/route` with query "Extract structured numeric fields temperature and humidity from a short weather forecast text", `top:10`, `include:"external"`, `network:"stellar"` returned **HTTP 200, 10 rows**. Rows were provider listings only; direct 402 checks determined real Stellar support:

| Supplier | Endpoint | HTTP 402 quote on 2026-12-26 | Stellar mainnet accept | Current advertised price (direct) | ExecuteVia tier | Status |
|---|---|---|---|---|---|---|
| SiteCheck API (`api.sitecheck-api.workers.dev`) | `POST /api/extract` | 402 | **yes**: `stellar:pubnet`, x402 v2 exact, USDC SAC `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`, amount `40000` atomic = **0.004 USDC**, payTo `GBIX2M7HNL2G2VYU5KZ446OSN55ZWHS3WBEUP4JTLS6R34VXIGTDOAFI`, timeout 300s | $0.004 | $0.01 | **Qualified candidate** |
| Vextorium (`api.vextorium.com`) | `POST /v1/extract-structured-data` | 402 | **yes**: same network/asset, amount `80000` = **0.008 USDC**, payTo `GD6AWK4HTMG3FHNTXRFI2GZC2AQQCNQRFBMS5RXWYIJTEX2RR7GOYSAH`, timeout 300s | $0.008 | $0.05 | **Qualified candidate** |
| Orthogonal (`mono.orthogonal.com`) | `POST /mpp/context-dev/web/extract` | 402 | **no stellar:pubnet accept** (despite network=stellar listing) | $0.03 listed | none | **Excluded** |
| Free/unknown-payable listings (e.g., forest-gas-station, agent-utilities) | — | not executable Stellar offers | — | $0 / payable unknown | — | Excluded, not qualified |

Direct OpenAPI inspection (public docs fetched read-only):
- SiteCheck `/api/extract`: "Extract structured fields from a web page or text"; accepts `url` or `text` + schema of up to 20 field names; returns "a JSON object with exactly those fields, null where text does not state one"; text capped at 12,000 characters; Llama 3.3 70B backend; unparseable model answer retried once then not charged.
- Vextorium `/v1/extract-structured-data`: accepts `text` and `fields` array; returns `{data: {requested fields}, found_fields, model}`; local AI backend; 200 JSON schema captured in registry.

## Supplier qualification fields

Full captured fields per supplier (identity, category, endpoint, request/response schema, price, asset, network, protocol, recipient, settlement requirements, authentication, rate limits, restrictions, terms, free evaluation mechanisms, availability evidence, independence evidence, discovery timestamp) are in `evidence/supplier-registry.json`. Key disclosures:

- Authentication: none required beyond wallet payment; no API key.
- Rate limits: not published in OpenAPI excerpts fetched; unknown; must be treated as risk in pilot.
- Terms: not reviewed in depth; seller terms/privacy pages must be checked before paid use. Operator independence: distinct hostnames and Stellar payTo addresses, but corporate/operator independence is **not verified** (could share upstream models/payment operator). SiteCheck and several weather sellers had shared payTo addresses in earlier preflight, showing payTo distinctness does not prove company independence.
- Free evaluation mechanisms: free OpenAPI docs and unpaid 402 quotes only; no free paid-call tier observed; we did not bypass payment.
- Payment/settlement: x402 v2 exact on Stellar mainnet with USDC SAC; no subscription/API-key path; single-call direct-pay price confirmed. Agent402 route-execute markup avoided by direct pay.

## Workload feasibility

Only **one** externally feasible workload with two Stellar-mainnet-priced suppliers was confirmed: fixed-text numeric field extraction (`W-EXTRACT-TEXT-V1`). Weather held as backup because Stellar-filtered sellers cover different sub-capabilities (current conditions, METAR/TAF, marine tide); summarization not qualified (Agent402 503/config discovery gaps). This single-workload limitation is material and limits generalizability.

## Limitations / discrepancies vs earlier phases

Prices and payTo addresses match Phase II preflight, but this is a fresh observation and can change without notice. Source metadata from Agent402 (scores/health) is provider data, not verified quality. Orthogonal again appeared under `network=stellar` filter without Stellar accept, reinforcing that listings alone are insufficient. No further suppliers were contacted; no paid checks performed.
