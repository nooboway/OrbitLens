# 09 — Hackathon Eligibility, Rules Verification and Attribution

Official sources fetched live on 2026-12-26 via HTTPS:
- `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules` — "Stellar Hacks: Full Orbit — Official Rules", last updated December 9, 2026.
- `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`.

No organizer was contacted and no submission was modified or created.

## Current official rules (verified 2026-12-26)

- **Deadline**: event timeline UTC shows Submission 2026/12/14 16:00, **Deadline 2026/12/29 20:00 UTC**; DoraHacks countdown at fetch: "3 days left for submission". Rules: submissions close at deadline shown; late submissions not accepted; DoraHacks countdown is official clock.
- **Submission requirements**: public GitHub/GitLab/Bitbucket repo with full source and clear README (what it does, who it is for, how to run; disclose unfinished/mocked); something that runs on Stellar testnet or mainnet with contract IDs or a few transaction hashes; clear run instructions or live link; demo video optional. A demo video is optional but our walkthrough can support verification.
- **Original work / third-party**: must be own original work or use third-party code/assets/services entrant has right to use under their licenses; no infringement, malware, exposed secrets/private keys. No specific license mandated; entrant keeps ownership and repository stays under chosen license (OrbitLens MIT retained).
- **Scoring window**: only work done during submission period scored; repository at deadline judged. Judging 100: Working product 30, Innovation 25, Market fit 25, Code quality 20; claims judges cannot confirm count as not done; fake/borrowed on-chain evidence disqualifies.
- **Theme**: "wide open. No required theme, no required tech." Procurement intelligence on Stellar x402/MPP is in scope if original/authorized and referenceable on Stellar.
- **Eligibility**: 18+/majority, sanctions/residence restrictions, no SDF/Stellar Hacks/judges/conflicts; Didit identity/tax verification for winners. Owner must confirm personally.
- **Questions channel**: Stellar Hacks Telegram group or message Stellar Hacks team via the Hackathon's DoraHacks page. We have not contacted them.

## Assessment for Orbit

| Question | Finding |
|---|---|
| Deadline | 2026-12-29 20:00 UTC (about 3 days from Phase II date). |
| Product renaming / material modification eligibility | Official Rules do **not** address editing an existing BUIDL or replacing an already-submitted OrbitLens entry with a materially different product (Orbit). DoraHacks UI edit ability would not prove material pivots are permitted. **Unresolved — owner must confirm with organizer or submit a separate BUIDL.** |
| Reuse of existing OrbitLens infrastructure | OrbitLens is the owner's original MIT-licensed repository; new Orbit code is original and under same MIT license. Reuse of own infrastructure is consistent with original-work rule provided repository/README honestly describe the product and prior OrbitLens evidence is preserved and attributed. |
| Third-party open-source component reuse | No third-party code copied in Phase II; no new npm deps. Agent402 hosted API consumed over HTTP only; no AGPL server code included. Enterprise Agent Procurement/tryx402 only inspected in Phase 0, not copied. |
| Attribution requirements | MIT license and notices retained (`LICENSE`, `THIRD_PARTY_NOTICES.md`, `submission/NOTICES.md`/`DEPENDENCIES.md` untouched); Agent402 metadata attributed as provider; no Agent402 trademarks/logos used. |
| Public repository requirements | Branch is local/not pushed as of Phase II (no push authorized). For submission the owner must push the chosen branch/repo, ensure README communicates Orbit value and honest limitations, include testnet tx hashes. |
| Demonstration materials | Existing submission materials untouched. Phase II provides PDF/MP4/screenshots for owner review; optional demo video requirement is satisfied if owner chooses to use the 90s walkthrough. |
| Existing production/submission preservation | Production baseline `7c1ce0e` and submission files unchanged; release candidate on isolated branch. |

## Draft organizer question (for owner to review/send; NOT SENT)

> Subject: Stellar Hacks: Full Orbit — editing an existing OrbitLens BUIDL vs submitting Orbit as a new BUIDL
>
> Hello Stellar Hacks team,
>
> I have an existing OrbitLens project/BUIDL in the hackathon (payment evidence and reconciliation for Stellar x402/MPP). During the submission period I built a materially different product on the same repository/infrastructure: **Orbit**, procurement intelligence for autonomous agents (supplier selection by expected cost per acceptable outcome, policy-controlled purchase orders, server-validated delivery evidence, supplier performance and savings).
>
> Could you confirm whether (a) I may update my existing OrbitLens BUIDL to present Orbit while preserving the existing deployment/evidence, or (b) Orbit must be submitted as a separate new BUIDL, or (c) the existing submission should remain unchanged? I want to make sure I follow the rules before changing anything.
>
> Thank you.

## Attribution & AGPL confirmation

- `LICENSE` (MIT, OrbitLens contributors) unchanged.
- `THIRD_PARTY_NOTICES.md` updated for Phase II: no new third-party source/deps; Agent402 external service only; no AGPL server code in distributed application; no Brace assets.
- `package.json` dependencies unchanged in Phase II; `npm audit --omit=dev` shows 1 moderate + 3 high pre-existing advisories (toml via Stellar SDK/mpp chain), 0 critical; documented in `03-security-findings.md` for owner decision. No vulnerability fix upgrade was applied because it would alter legacy payment dependencies.

## Unresolved eligibility interpretations

1. Editing/replacing existing OrbitLens BUIDL with Orbit (explicit submission blocker; owner + organizer clarification required before modifying submission).
2. Owner personal eligibility (age, jurisdiction, sanctions, conflicts) — outside code.
3. Whether demo video/visual package should be attached to the BUIDL submission — owner choice.
4. Existing production deployment relationship: changing `/` to Orbit on production would materially rebrand live OrbitLens; owner must decide deploy path (see `10-release-readiness.md`).
