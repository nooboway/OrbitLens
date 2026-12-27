# Orbit Final Sprint — Shared-Calibration Economic Validation

Script: `scripts/orbit-final-economics.mjs` (`npm run eval:orbit:final`). Output: `docs/orbit/final/evidence/final-economic-evaluation.json` (configHash `2b39d0f91b9916678982b2ec1f95eb4f4eeafd8af77c051029bfc803867aca6c`). **Deterministic synthetic simulation using the real Orbit decision engine — NOT external market evidence.**

## Hypothesis and fairness

New hypothesis: purchasing observations can be reused across compatible agents, reducing duplicated calibration/evaluation cost. We do not assume it: D (conventional centralized shared cache) and E (Orbit verifiable collective intelligence) receive the SAME seed calibration information in the honest scenario and use the SAME decision engine. Therefore honest-world decisions are identical; E pays verification overhead and is slightly more expensive than D. E's only possible advantage is integrity under untrusted/stale contributions and portability/provenance constraints. Negative/no-benefit cases are preserved.

Strategies: A cheapest; B synthetic Agent402-native-order approximation (pinned nativeRank, **not live Agent402 data**); C independent outcome-adjusted (each agent pays its own 20-attempt/supplier calibration); D centralized shared cache (one shared calibration round, accepts all claims without verification/freshness/dedup); E Orbit collective (same seed, only settlement-verified server-validated non-simulated observations, criteria/capability/network scoped, stale excluded, unique settlement/digest, adds 4 micro-USD verification overhead per accepted observation + 1 micro-USD storage for D and E). 20 tasks/agent; 20 calibration attempts/supplier; agent counts 1,5,10,25,50,100; scenarios honest / untrusted fabricated claims / stale old claims + supplier changes; identical and partial overlapping requirements.

## Key results

**Honest, 100 agents, weather workload** (cheapest $0.001 flaky p=0.30; reliable $0.0015 p=0.95; mid $0.0026 p=0.65):
- C independent: total $14.222680; D shared cache: $6.106060; E Orbit: $6.122300. E reduces total cost vs independent C by **56.95%** (calibration deduplicated); D vs E decisions identical; E costs $0.016240 (0.27%) more than D (verification overhead). **Valid equal-performance result against shared cache.**
- 1 agent: no sharing benefit; D/E calibration overhead similar to C, E adds verification cost.

**Untrusted contributors (fabricated claims that flaky cheap is perfect), 25 agents**:
- D naive cache: accepts fake claims; selects flaky; cost per acceptable **$0.003910**, acceptable rate **28.4%**.
- E Orbit: rejects unverified claims; cost per acceptable **$0.001688**, acceptable rate **95.2%** (even beats cheapest A $0.003640). Orbit's trust/integrity mechanism is the demonstrated advantage here.

**Stale evidence, 25 agents**:
- D uses stale claims: cost per acceptable **$0.015810**.
- E excludes stale seed evidence; with no fresh evidence it **abstains entirely** (acceptable outcomes 0, cost undefined, 1,000 task decisions abstained). Safety over bad spend, but poor completion; honest limitation. E does not magically replace missing fresh evidence.

**No-benefit case — extraction (cheapest supplier already reliable), 100 agents**:
- A cheapest $0.000824/acceptable; D $0.000841; E $0.000847; C $0.002273. Shared overhead makes E slightly worse than A; no economic benefit when cheapest is already optimal. Reported as negative result.

**Summarize, honest 100 agents**: shared seed calibration happened to be insufficient/overlapping; D and E abstained (0 acceptable); A $0.002555; C $0.006ish with repeated calibration. Shows shared evidence can be insufficient and abstention retained; not a win.

**Partial overlap (agents needing weather only 30%, extraction only 30%, both 40%)**: see JSON `partialOverlap`; shared calibration pools amortized per requirement class; agents with both requirements avoid duplicate per-class calibration under D/E while C pays per class per agent.

## Early decision gate

**CONDITIONAL GO** — narrow mechanism:
1. Collective reuse gives substantial benefit **relative to independent per-agent calibration** (up to ~57% lower total cost in synthetic 100-agent weather; larger at more agents).
2. **No incremental economic benefit vs ordinary trusted shared cache when contributors are honest**; Orbit is slightly more expensive due verification overhead. Equal performance is reported, not concealed.
3. E's defensible advantage is **integrity/trust under unverified, stale or malicious contributions**, plus portability/provenance scoping; this is the limiting scope for the product claim.
4. Not Sybil-resistant (authenticated contributors; pseudonyms not proof of independence); no mainnet spend; observations are synthetic in this economic model. Genuine controlled testnet demonstration (5 txs) validates mechanism, not market size.
5. Scope frozen accordingly: opt-in shared evidence + integrity checks + interactive demonstration; no tokens, Soroban registry (deferred: no capability beyond append-only DB + unique constraints/digests for current trust scope), no further pivot.
