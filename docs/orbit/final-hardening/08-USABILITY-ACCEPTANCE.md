# Phase F — Usability Acceptance & Human Testing Protocol

## 1. Automated Browser Rehearsal Results (Separately Identified)
Automated Chromium rehearsals were executed via [orbit-demo-browser-test.mjs](file:///C:/Users/dev/OrbitLens/orbit-demo-browser-test.mjs) and [orbit-browser-test.mjs](file:///C:/Users/dev/OrbitLens/orbit-browser-test.mjs) on fresh sessions with `DATABASE_URL` unset (zero wallet, zero credentials, zero spend):

- **Landing (`/`) at 1440px and 390px**: Headline *"Why should a thousand AI agents pay to learn the same thing?"* renders above the fold; primary CTA *"Run experiment"* navigates directly to `/demo`; zero horizontal overflow; zero console/page errors.
- **Interactive Experiment (`/demo`) at 1440px and 390px**: Auto-runs deterministic six-baseline (A–F) experiment on mount; judges can switch tasks, agent counts (1–100), adversarial scenarios (Honest, Untrusted, Sybil, Stale, Degrading), expand Advanced parameters, and trigger one-click integrity stress tests (`Try duplicate observation`, `Inject untrusted claims`, `Simulate Sybil burst`, `Exclude stale evidence`, `Cold start without shared evidence`, `Show no-benefit case`).
- **Live Soroban Independent Verification**: Clicking *"Verify genuine commitment on Soroban"* queries `https://soroban-testnet.stellar.org` live and returns `VERIFIED ACTIVE on Stellar Testnet`; clicking *"Test tampered commitment"* returns `NOT ACTIVE / REJECTED`.
- **Responsive & Accessibility Checks**: Zero horizontal scroll at 390px; all controls >= 44px touch targets; WCAG 2.2 AA contrast verified >= 6.8:1 across all cool palette tokens; `prefers-reduced-motion` respected.

## 2. Human Usability Acceptance Status
**Status: NOT VERIFIED (No live human study executed by AI agent).**  
No human participants or responses were fabricated. To complete human usability acceptance before final submission, the project owner should run the following 10-minute protocol with at least 3 people unfamiliar with Orbit.

### Owner Human Usability Testing Protocol
1. Open `http://127.0.0.1:3000/` (or deployed URL) in a fresh incognito browser window on desktop and mobile. Give zero verbal explanation first.
2. **Time-to-comprehension (Target: <= 10s)**: After 10 seconds on `/`, ask:
   - *"What does Orbit do?"*
   - *"Who is it for?"*
   - *"What problem does it solve?"*
   - *"What would you click next?"*
3. **Time-to-experiment (Target: <= 30s)**: Ask the participant to click **Run experiment** and explore `/demo`. Record:
   - Time to begin interacting with the experiment.
   - Time to explain the difference between Independent (C), Hardened Cache (E), and Orbit (F).
   - Whether they click **Verify genuine commitment on Soroban** and understand why Stellar/Soroban matters.
4. **Evidence interpretation check**: Ask *"Are the experiment table numbers live Stellar transactions or simulated?"* Confirm the participant clearly distinguishes **SIMULATION** from **CONTROLLED TESTNET**.
5. **Log all friction**: Record confusing terminology, navigation issues, misinterpretations of evidence, and mobile layout issues on a 390px phone screen.
