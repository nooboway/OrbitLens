# 09 — Product Experience

## Homepage `/`

Orbit owns the root route. `app/[[...slug]]/page.tsx` renders `app/orbit/orbit-landing.tsx` when the slug is empty, while all existing legacy paths (`/explorer`, `/payments/...`, `/developers`, `/about`, etc.) continue to render the existing workspace. `app/session.tsx` lets `/` and `/orbit*` use Orbit's own shell instead of the OrbitLens navigation.

The landing page immediately states the procurement proposition ("Procurement intelligence for autonomous agents"), explains why the cheapest call can cost more with an explicit illustrative, non-live calculation (Wilson lower bound example, no invented supplier quote), shows the five-step requirement→outcome flow, replays real historical MPP evidence with the settlement/delivery split, and states what Orbit does not claim (no savings without executed comparative evidence, no invented scores, Agent402 signals as external metadata). Primary actions: "Open the procurement workspace" (`/orbit`) and "Explore a real payment" (existing historical evidence).

## Workspace `/orbit` — five consolidated areas

| Area | Job | Primary action |
|---|---|---|
| Overview | Totals, recent requisitions/orders, claimable realized savings count | Refresh / open an item |
| Requests and sourcing | Create requisition (capability, task, budget, attempts, policy fields, exploration); review frozen decision with candidate eligibility, performance state/interval, expected cost, recommendation, baselines, explanations and limitations | Create requisition; Discover offers and recommend |
| Suppliers and performance | Capability-specific outcome counters (acceptable, invalid, unknown, settlement failed, confirmed refunds) from verified records | Inspect evidence counts |
| Purchase orders and evidence | Order list, status, approval control for approvers, attempts, Stellar tx links, outcome verdict (verified vs simulated label), expandable checks/evidence, savings assessment | Approve order (approver token) |
| Policies and savings | Savings records table with claimable/projected/realized distinction, recent requisition policies | Inspect policy/savings |

States covered: disconnected/token entry (with error on invalid token), loading/busy labels, empty lists with next-step guidance, `INSUFFICIENT_EVIDENCE` cold start, ineligible offers with reasons, `NO_PROVEN_SUPPLIER`/`NO_ELIGIBLE_OFFER` decision banners, `pending_approval` waiting state with no execute control for requester, `authorized` next-step text, accepted/invalid aggregation, unclaimable savings text.

Agent tokens are held in memory only for the browser tab; there is no secret persistence or wallet custody in the UI. Execution is explicitly described as performed by an authorized external agent that submits signed transaction and delivery evidence.

## Design and accessibility

- Custom Orbit tokens in `app/orbit/orbit.css` (light cool surface palette, flat colors, no gradients; serif display + sans UI already loaded by the app). Orbit avoids the legacy OrbitLens shell, ticker/category strips, and Brace-style ticketing/nav duplication.
- Semantic landmarks, heading hierarchy, `aria-current="page"` on active area buttons, `aria-pressed` on the evidence replay buttons, `aria-live="polite"` replay text, visible focus outlines, labeled form controls, status/alert regions.
- Responsive: grids collapse at ≤900px; header stacks and buttons wrap at ≤560px; tables scroll inside wrappers so the document has no horizontal overflow at 390px.
- `prefers-reduced-motion` disables the button active transform.

## Verification

`orbit-browser-test.mjs` (Playwright/Chrome against built app + isolated PGlite) verifies at 1440×900 and 390×844: landing heading/proposition/illustrative note/replay interaction, no document overflow, no page errors; workspace invalid-token error, requester connect, requisition creation, discovery-off decision with recommended proven supplier, `INSUFFICIENT_EVIDENCE` and wrong-network rejection text, baselines/explanations/limitations, order creation pending approval without requester approve control, approver switch/approve/token notice/authorized state, suppliers counters, policies/savings text, mobile overflow checks. Screenshots saved under `docs/orbit/evidence/screenshots/` (sanitized; no tokens shown).

Legacy UI regression: `node app-test.mjs` and `node browser-test.mjs` still pass; `design-test.mjs` passed for the legacy replay/evidence flow.
