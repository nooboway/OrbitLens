# 01 — Supplier Discovery and Feasibility

Status: Stage 1 completed 2026-12-25/26 (UTC) on branch `feature/orbit-procurement` from `7c1ce0e`.
Evidence: `docs/orbit/evidence/agent402/` (raw live probes) and Phase 0 `evidence/`.

## Selected primary workload

**Weather: current conditions for Austin, Texas**, capability id `weather.current`, acceptance validator id `weather-json-v1` (required fields: temperature, unit, city).

Why this workload: it was the most liquid of the probed capabilities (10 listed sellers), had the widest price range including sub-cent offers, and has an objective, machine-checkable output shape suitable for a fixed acceptance validator.

## Live discovery probes (hosted Agent402 free APIs, read-only, $0)

Probed via public `POST https://agent402.tools/api/route` (`include: "external"`) and `GET /api/find`; no paid execution, no account, no mainnet funds. Raw responses are in `docs/orbit/evidence/agent402/route-*.json` and consolidated in `summary.json`.

| Capability probed | Route status | Offers | Distinct sellers | Price range (USD) | `stellar` network filter |
|---|---|---|---|---|---|
| Structured web extraction | 200 | 8 valid mapped rows (raw count 10) | 9 raw sellers | 0.003 – 0.02 | 10 rows / 6 sellers |
| Document extraction | 200 | 10 | 10 | 0.004 – 0.08 | 10 / 4 |
| **Weather (selected)** | **200** | **10** | **10** | **0.001 – 0.1** | **10 / 8** |
| Data transform | 200 | 10 | 6 | 0.001 – 0.008 | mixed CSV/JSON directions |
| Search / research | **429** | — | — | — | rate limited during burst |
| Summarize | 200 | 10 | 8 | 0.003 – 0.02 | `/api/find` returned 429 |

Key observations:

- **External comparison is feasible in principle**: multiple distinct sellers exist per workload with machine-readable published prices and routes. Top weather offer was `api.agentweather.io`.
- **Rate limits are real**: a burst of free discovery calls produced HTTP 429 on `/api/route` (search) and `/api/find` (summarize). `app/orbit-lib/agent402.ts` therefore implements an in-process TTL cache (default 60 s), bounded timeout (8 s), schema validation, and fallback to a stale cached result with explicit warnings. Discovery failures degrade to operator-registered offers; they never block a decision.
- **Agent402 hosted x402 is Stellar mainnet (`stellar:pubnet`) only**; MPP is EVM/Tempo only (no Stellar MPP/testnet route). The listed supplier price also does not disclose testnet availability, so discovered external rows cannot be executed with Stellar testnet funds.
- Agent402 `/api/route` ranking is the provider's native weighted score, not outcome evidence. It is retained only as external metadata and as Baseline B's ordering.

## Acceptance criteria and gate result

| Criterion | Result |
|---|---|
| At least one workload with ≥3 credible external suppliers | PASS (weather: 10 sellers; extraction: 9–10) |
| Published, machine-readable prices and routes | PASS |
| Legal/technical path to execute external purchases in Phase 1 | **BLOCKED**: external paid execution requires Agent402 x402 on Stellar mainnet and explicit owner expenditure authorization, which has not been granted ($5 proposed ceiling not approved) |
| Controlled Stellar testnet path for full lifecycle | PASS: existing repo merchant/client + `verify.ts` used with disposable friendbot accounts |
| Read-only adapter can be built without AGPL server code | PASS (HTTP public API only) |

**Stage 1 gate: CONDITIONAL PASS.** Supplier discovery and comparison are feasible from real public data and were implemented as a working read-only adapter. A genuine external paid comparative experiment is **not** feasible without mainnet spending authorization; Phase I therefore executes a **controlled testnet lifecycle and controlled comparative run** with clearly labelled team-controlled merchants, plus a clearly labelled simulated evaluation.

## Proposed external pilot (not executed; needs owner approval)

- Workloads: weather, structured web extraction, document extraction (drop any with <3 qualified candidates).
- Budget: max $5 mainnet-equivalent spend; no paid Agent402 requests without approval; per-call cap enforced.
- Calibration: up to 5 qualified suppliers × 3 attempts per workload.
- Comparative arms: A cheapest eligible; B first eligible Agent402 native route result; C Orbit decision engine.
- See `07-experiment-preregistration.md` for fixed inputs, exclusions, margin and stop rules.
