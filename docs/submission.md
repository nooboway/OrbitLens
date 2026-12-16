# Submission draft
OrbitLens helps developers investigate paid API requests on Stellar. Its standalone client instruments x402 and MPP Charge through one telemetry interface. The collector matches application-reported terms to independently retrieved Stellar transfer events. Payment DNA places those facts alongside the client's resource validation. A judge can investigate ten real payments and five challenge-only attempts offline. This release covers a controlled instrumented merchant on Stellar testnet.

## 90-second walkthrough
- **0–15 seconds.** Open the Next.js landing page and select Explore payments. Ten purchases settled. Four forecasts passed client validation, four failed and two had no recorded delivery outcome. Explain that all four belong to a controlled testnet demonstration.
- **15–45 seconds.** Open Reconciliation, select x402 and search for invalid. Expand the original 10,000-unit row. Compare the challenge amount and recipient with the transfer in ledger 6,270,230. The purchased JSON lacked temperature and unit. Show the clock discrepancy warning. The receipt is client-reported. Its associated transfer was independently retrieved.
- **45–65 seconds.** Select MPP and inspect ledger 6,270,219. Select the original 10,000-unit row. The same commercial discrepancy appears through a different payment implementation. Clear the search and open an unpaid challenge to see the unknown settlement and delivery states.
- **65–90 seconds.** Show examples/client.mjs and instrument.mjs. The client sends observations through an authenticated HTTP endpoint. The merchant never imports OrbitLens. Close on the distinction between a verified transfer and a validated resource.

## Evidence and scope
The full manifest is public/evidence.json. public/index.html is a standalone archive. The Next.js collector uses PostgreSQL. The standalone offline edition retains SQLite. Public hosting, production multi-tenant operation and official eligibility review remain outstanding.

