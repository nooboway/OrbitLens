# Phase C — Sybil & Reputation Manipulation Threat Model

## 1. Threat Model & Implemented Mitigations
Implemented in [reputation.ts](file:///C:/Users/dev/OrbitLens/app/orbit-lib/reputation.ts) and wired into `/api/procurement/requisitions/:id/decide`. Verified by adversarial tests in [orbit-hardening-test.mjs](file:///C:/Users/dev/OrbitLens/orbit-hardening-test.mjs).

| # | Attack Vector | Mitigation Implemented | Residual Limitation |
|---|---|---|---|
| 1 | **Multiple identities controlled by one operator (Sybil)** | Correlated contributor clustering merges distinct pseudonyms that share an observed on-chain `payerAddress` into one logical cluster; per-cluster cap + `minDistinctContributors` + `maxSingleContributorShareBps` (75%) + 50% concentration weight penalty. | An operator funding completely separate Stellar accounts from separate sources cannot be proven identical on-chain. Wallet addresses do NOT prove independent real-world ownership. |
| 2 | **Supplier self-purchases** | `excludeSelfPurchases` detects and rejects any observation where `payerAddress === supplierRecipient` (`SUPPLIER_SELF_PURCHASE`). | A supplier using an unrelated third-party funding wallet can still mask self-purchases; bounded by per-contributor caps and real Stellar payment cost. |
| 3 | **Colluding buyers** | Per-contributor cap (`maxPerContributorPerSupplier = 5`) and concentration limits bound any single contributor's influence; explicit authorization required when concentrated. | Multi-org collusion across separately funded wallets remains possible in open networks without external KYC/stake. |
| 4 | **Repeated low-cost purchases inflating reputation** | Per-contributor cap retains only the 5 freshest observations per logical contributor per supplier/capability; duplicate settlement tx and digest globally rejected. | Bounded to 5 observations per funded cluster, not zero. |
| 5 | **Selective publication of favorable outcomes** | Cross-contributor conflict detection (`conflictRateSpreadThreshold = 0.50`) flags when another contributor observes failures, downgrading state to `CONFLICTING_EVIDENCE`. | If only one biased contributor publishes and no honest buyer has tested the supplier, `CONCENTRATED_EVIDENCE` requires explicit authorization. |
| 6 | **Competitor negative bombing** | Same conflict detection (`CONFLICTING_EVIDENCE`) prevents a single hostile competitor from silently overriding positive observations without triggering review; per-contributor cap limits negative volume. | Can still force a supplier into `CONFLICTING_EVIDENCE` (requiring explicit authorization) rather than automatic selection. |
| 7 | **Historical reputation followed by sudden degradation** | Exponential time decay (`halfLifeSeconds = 43,200` / 12h) down-weights older observations; hard freshness cutoff (`maxAgeSeconds`) excludes expired history (`STALE_EVIDENCE`). | Degradation occurring within a single freshness window requires fresh observations to detect. |
| 8 | **Cross-capability evidence reuse** | Strict scoping on `(capabilityId, validatorId, criteriaHash, allowedNetworks, allowedProtocols)`; incompatible capabilities never mix. | Requires accurate capability/criteria definitions from buyers. |

## 2. Five-State Evidence Quality Classification
Orbit explicitly distinguishes and surfaces all five states:
1. **`INSUFFICIENT_EVIDENCE`**: Fewer than `minEvidence` fresh valid observations; cold-start abstention preserved.
2. **`STALE_EVIDENCE`**: Fresh observations below `minEvidence` while expired observations were excluded; abstention preserved.
3. **`CONCENTRATED_EVIDENCE`**: Meets `minEvidence`, but dominated by fewer than `minDistinctContributors` logical clusters or >75% from one cluster; 50% confidence weight penalty applied and `requiresExplicitAuthorization: true`.
4. **`CONFLICTING_EVIDENCE`**: Distinct logical contributors report acceptance rates differing by >= 50 percentage points (with >= 2 observations each); `requiresExplicitAuthorization: true`.
5. **`HIGH_CONFIDENCE`**: Meets `minEvidence`, contributor diversity, freshness, non-revoked status, and no unresolved conflict under the configured trust policy.

## 3. Controlled Fallback Mechanism
Cold-start abstention is preserved by default (`allowExploration: false`). When an organization explicitly enables bounded fallback exploration (`allowExploration: true` + `explorationCapMicros`), Orbit STILL sets `approvalRequired: true` on the resulting purchase order (`route.ts`), preventing automatic fallback expenditure without explicit human or policy approver authorization.

## 4. Honest Claim Boundary
Orbit does **not** claim complete Sybil resistance. It provides practical, testable defense-in-depth (correlated-payer clustering, self-purchase blocking, per-contributor caps, time decay, conflict detection, and concentration penalties) appropriate for a hackathon prototype without relying on centralized KYC or unproven token economics.
