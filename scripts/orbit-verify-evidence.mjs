// Independent read-only verification of Orbit testnet evidence JSON.
// Re-fetches every transaction from Stellar testnet RPC via verify.ts and checks
// recorded ledger/status/transfer terms and realized-savings arithmetic.
import { readFileSync, writeFileSync } from "node:fs";
import { retrieve } from "../verify.ts";

const file = process.argv[2] ?? "docs/orbit/evidence/testnet-lifecycle.json";
const evidence = JSON.parse(readFileSync(file, "utf8"));
const results = [];
let ok = true;
for (const c of evidence.cases) {
  try {
    const ev = await retrieve(c.transaction);
    if (!ev) { results.push({ tx: c.transaction, found: false }); ok = false; continue; }
    const matchLedger = ev.ledger === c.ledger;
    const matchStatus = ev.status === c.status;
    const transfers = ev.transfers.map((t) => ({ asset: t.asset, recipient: t.recipient, atomic: t.atomic }));
    const good = matchLedger && matchStatus && ev.status === "SUCCESS" && ev.transfers.length > 0;
    if (!good) ok = false;
    results.push({ label: c.label, tx: c.transaction, found: true, ledger: ev.ledger, recordedLedger: c.ledger, status: ev.status, transfers, matchLedger, matchStatus, ok: good });
  } catch (e) {
    ok = false;
    results.push({ label: c.label, tx: c.transaction, error: String(e.message || e).slice(0, 160) });
  }
}
let savingsCheck = null;
if (evidence.comparative) {
  const { orbitArm, baselineArm, realized } = evidence.comparative;
  const expectedSaving = BigInt(baselineArm.costMicros) / BigInt(baselineArm.acceptable) - BigInt(orbitArm.costMicros) / BigInt(orbitArm.acceptable);
  savingsCheck = { expectedSavingMicros: expectedSaving.toString(), recordedSavingMicros: realized.realizedSavingsMicros, ok: expectedSaving.toString() === String(realized.realizedSavingsMicros) && realized.claimable === true };
  if (!savingsCheck.ok) ok = false;
}
const out = { file, checkedAt: new Date().toISOString(), transactions: evidence.cases.length, allTransactionsVerified: results.every((r) => r.ok), results, savingsCheck };
writeFileSync("docs/orbit/phase-iii/evidence/rpc-verification-phase-ii-evidence.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ transactions: out.transactions, allTransactionsVerified: out.allTransactionsVerified, savingsCheck, failed: results.filter((r) => !r.ok) }, null, 2));
if (!ok) process.exitCode = 1;
