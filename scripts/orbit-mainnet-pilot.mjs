// Disabled local mainnet pilot runner (Phase III).
// Default mode is DRY-RUN: no signing, no network payment, no wallet access.
// Live paid execution is intentionally disabled in this build and additionally
// requires ORBIT_MAINNET_PILOT_ENABLE=YES plus a valid owner-approved config.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { validatePilotConfig, planPilot, totals } from "../app/orbit-lib/pilot-controls.ts";
import { retrieveMainnet, verifyMainnetTransfer, isValidTxHash, USDC_SAC_MAINNET } from "../app/orbit-lib/mainnet-verification.ts";

const args = process.argv.slice(2);
const argValue = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const execute = args.includes("--execute");
const configPath = argValue("--config") ?? "docs/orbit/phase-iii/experiment/mainnet-pilot-config.example.json";
const verifyTx = argValue("--verify-tx");
const outPath = argValue("--out") ?? "docs/orbit/phase-iii/evidence/mainnet-pilot-dry-run.json";
const ledgerPath = process.env.ORBIT_MAINNET_PILOT_LEDGER ?? "docs/orbit/phase-iii/evidence/mainnet-pilot-ledger.json";
const enabled = process.env.ORBIT_MAINNET_PILOT_ENABLE === "YES";

let config = null;
const blockers = [];
try { config = JSON.parse(readFileSync(configPath, "utf8")); } catch (e) { blockers.push(`CONFIG_READ_ERROR:${String(e.message).slice(0, 80)}`); }
const validation = config ? validatePilotConfig(config) : ["NO_CONFIG"];
let plan = null;
if (config && typeof config === "object" && Array.isArray(config.suppliers) && config.suppliers.length) {
  try { plan = planPilot(config); } catch (e) { blockers.push(`PLAN_ERROR:${String(e.message).slice(0, 80)}`); }
}
if (plan && !plan.withinCeiling) blockers.push("WORST_CASE_PLAN_EXCEEDS_MAX_TOTAL");
let referenceVerification = null;
if (verifyTx) {
  try {
    if (!isValidTxHash(verifyTx)) throw new Error("invalid hash");
    const ev = await retrieveMainnet(verifyTx);
    if (!ev) referenceVerification = { tx: verifyTx, found: false };
    else {
      const transfer = ev.transfers[0] ?? null;
      const check = transfer ? verifyMainnetTransfer(ev, { asset: transfer.asset, recipient: transfer.recipient, atomic: transfer.atomic }, verifyTx) : { matched: false, reasons: ["NO_TRANSFER"], transfer: null };
      referenceVerification = { tx: verifyTx, found: true, network: ev.network, status: ev.status, ledger: ev.ledger, closedAt: ev.closedAt, transfers: ev.transfers.length, expectedAssetUsdcSac: transfer?.asset === USDC_SAC_MAINNET, matched: check.matched, reasons: check.reasons, sample: transfer ? { asset: transfer.asset, payer: transfer.payer, recipient: transfer.recipient, atomic: transfer.atomic } : null };
    }
  } catch (e) { referenceVerification = { tx: verifyTx, error: String(e.message || e).slice(0, 120) }; }
}
let ledger = null;
if (existsSync(ledgerPath)) { try { ledger = JSON.parse(readFileSync(ledgerPath, "utf8")); } catch { blockers.push("LEDGER_UNREADABLE"); } }
const ledgerTotals = ledger ? totals(ledger) : null;

const report = {
  mode: execute ? "execute-requested" : "dry-run",
  generatedAt: new Date().toISOString(),
  mainnetEnableFlag: enabled,
  configPath,
  configValid: validation.length === 0,
  validationErrors: validation,
  plan,
  configuredSuppliers: config?.suppliers?.map((s) => ({ supplierId: s.supplierId, endpoint: s.endpoint, method: s.method, priceMicros: s.priceMicros, network: s.network, asset: s.asset, recipient: s.recipient })) ?? [],
  referenceVerification,
  ledger: ledgerTotals ? { reservedMicros: ledgerTotals.reservedMicros.toString(), spentMicros: ledgerTotals.spentMicros.toString(), committedMicros: ledgerTotals.committedMicros.toString(), entries: ledger.entries.length } : { entries: 0, note: "no ledger (no paid execution)" },
  blockers: [...blockers, ...(execute ? [] : [])],
  note: "Dry-run only: no wallet secret read, no signature created, no HTTP 402 payment executed, no mainnet transaction broadcast. Live execution is disabled in Phase III pending explicit owner authorization checkpoint.",
};
if (execute) {
  // Deliberately no signing/payment code path in this build.
  report.executionRefused = true;
  report.refusalReasons = [
    ...(!enabled ? ["ORBIT_MAINNET_PILOT_ENABLE_NOT_YES"] : []),
    ...(validation.length ? ["CONFIG_NOT_VALID_OR_NOT_OWNER_APPROVED"] : []),
    "LIVE_MAINNET_EXECUTION_DISABLED_PENDING_SEPARATE_OWNER_AUTHORIZATION_AND_RELEASE",
  ];
  report.blockers = [...report.blockers, ...report.refusalReasons];
}
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ mode: report.mode, configValid: report.configValid, validationErrors: report.validationErrors, plan: plan ? { primaryCalls: plan.primaryCalls, worstCaseCallsWithRetries: plan.worstCaseCallsWithRetries, expectedMicros: plan.expectedMicros, worstCaseMicros: plan.worstCaseMicros, withinCeiling: plan.withinCeiling } : null, referenceVerification, executionRefused: report.executionRefused ?? false, refusalReasons: report.refusalReasons ?? [] }, null, 2));
if (execute) process.exitCode = 2;
