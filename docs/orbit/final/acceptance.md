# Orbit Final Sprint — Acceptance and Regression

Branch `feature/orbit-collective-intelligence`; Phase III checkpoint `final-competitive-checkpoint-c0c7bf2` / tag `orbit-phase-iii` at `c0c7bf2`. No merge/push/deploy/submission change; mainnet/paid spend $0.

## Tests run

- Legacy `npm test`: 19/19 pass; `node submission/verify.mjs`: pass exit 0 (historical counts intact); legacy app/browser/design/collector tests pass (Phase III final sequence, unchanged code paths; browser test landing expectation updated for new headline).
- `npm run test:orbit`: engine 16/16, Agent402 6/6, validator 12/12, migration 1/1 (now covers migration 005 + shared table), Phase I API 12/12, Phase II API 14/14, degraded 3/3 pass.
- `npm run test:orbit:phase3`: Phase III controls/mainnet read-only 7/7, rate limit API pass (included in test run before demo additions; unchanged).
- `npm run test:orbit:collective`: `orbit-collective-api-test.mjs` **7/7 checks pass** (contribution, duplicate 409, caller-asserted refusal, cold start vs shared decision, tx reuse across orgs 409, API output safety/no bodies/org names, stale exclusion, cross-org contribution 404); `orbit-demo-browser-test.mjs` **pass** (landing headline/CTA, `/demo` auto-experiment from engine, integrity buttons duplicate/untrusted/stale/cold-start/no-benefit, controlled Stellar evidence panel, desktop/mobile no overflow, no page errors).
- `node orbit-browser-test.mjs`: 7/7 pass (workspace + updated landing headline).
- `npm run e2e:orbit:collective`: **PASS** — 5 genuine controlled Stellar testnet purchases, ledgers 6452634–6452650, x402 + MPP, 3 acceptable / 2 invalid, 5 shared observations, 2 contributor orgs (pseudonyms); Agent B cold start INSURFICIENT_EVIDENCE → with shared evidence recommends Northstar with explanation; Agent B purchase shared. Evidence `docs/orbit/final/evidence/collective-testnet-evidence.json`.
- Typecheck pass; production build pass; lint exit 0, 0 errors, 56 style warnings/14 infos.
- Synthetic economic evaluation `npm run eval:orbit:final` deterministic; configHash `2b39d0f9…`.
- Controlled testnet response provenance: client-submitted material then server-validated (`serverObserved:false`), clearly labelled; not claimed server-observed origin. Prior Phase III residual authenticity limitation remains; shared authority uses existing SERVER_VALIDATED model.

## Gates

- **A Meaningful collective intelligence mechanism: PASS** — opt-in shared observations across orgs, criteria/capability/validator/network scoped, fresh, deduped, verified-only; tests + testnet demo.
- **B Fair economic comparison: PASS (conditional scope)** — fair D/E same info honest (equal decisions; E slightly costlier), C vs E benefit (56.95% lower total cost synthetic 100-agent weather), untrusted/stale advantage for E, no-benefit case reported; synthetic only, no external paid data.
- **C Evidence integrity & provenance: CONDITIONAL PASS** — proven transactional integrity, duplicate/replay/stale/caller-asserted filtering; not Sybil-resistant; client-submitted response origin residual; no cryptographic supplier signatures.
- **D Genuine Stellar integration affecting decisions: PASS** — genuine testnet x402+MPP evidence from Agent A changes Agent B recommendation (cold-start abstain → reliable recommended and purchased); controlled merchant shared wallet clearly labelled.
- **E Interactive judge experience: PASS** — landing headline/CTA, `/demo` auto-run from real engine, interactive strategy/agents/scenarios, integrity actions, Stellar evidence panel, responsive; verified browser tests/screenshots.
- **F Fresh-session reproducibility: CONDITIONAL PASS** — automated reviewer rehearsal and demo browser test pass; no human usability study performed (be honest: automated only). One-command local `npm run build && npm start` + `/demo`; /demo works without DATABASE_URL (demo APIs pure/read-only evidence file); workspace requires DB/token for full operator flow.
- **G Regression & security acceptance: CONDITIONAL PASS** — all suites pass; existing rate limiter/security controls; new public demo API rate limited 60/min per IP process-local, bounded input, no DB/secrets; residual process-local rate limit, pre-existing dependency advisories, internal review only.
- **H Operational sustainability: CONDITIONAL PASS** — demo read-only/no wallet/no paid infra; evidence file missing shows honest unavailable state; free-tier/owner maintenance caveats from Phase III remain.
- **I License & submission eligibility: CONDITIONAL PASS** — MIT retained, no new deps/third-party code copied, Agent402/ERC-8004 cited as sources only; existing BUIDL edit/replace vs separate submission remains unresolved; owner/organizer clarification required; no submission modified.

## Limitations

Economic results synthetic, not external market; D equals E decision-wise when honest; E overhead; stale evidence can cause abstention (no fresh evidence → no completion); not Sybil-resistant; controlled testnet uses team merchant/same wallet and client-submitted material; no human usability study; no paid mainnet/Agent402; organizer gallery private; dependency advisories documented; no Soroban registry (deferred—no added capability for current authenticated-contributor trust scope).

**Release status: CONDITIONAL RELEASE CANDIDATE — READY FOR OWNER ACCEPTANCE** (technical demo/working product strong; economic/commercial evidence bounded synthetic + controlled testnet; submission eligibility unresolved; no deploy/merge/push).
