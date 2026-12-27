// Standalone independent verifier for Orbit procurement evidence bundles.
// Verifies:
// 1. Canonical evidence digest & Ed25519 observer signature (and merchant signature if present)
// 2. On-chain Soroban commitment existence, attester, ledger sequence & active/revoked/superseded state
// Requires NO Orbit database, NO Orbit API, NO wallet funds, and NO secret keys.
//
// Usage:
//   node scripts/orbit-verify-soroban.mjs <evidence-bundle.json> [contractId]

import { readFileSync } from "node:fs";
import { verifySignedEvidenceEnvelope } from "../app/orbit-lib/observer.ts";
import { verifyEvidenceCommitment } from "../app/orbit-lib/soroban-registry.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/orbit-verify-soroban.mjs <evidence-bundle.json> [contractId]");
  process.exit(2);
}

const raw = JSON.parse(readFileSync(file, "utf8"));
const envelope = raw.envelope ?? raw.canonicalEvidence ?? raw;
const contractId = process.argv[3] ?? raw.soroban?.contractId ?? raw.contractId ?? null;

const sigCheck = verifySignedEvidenceEnvelope(envelope);
let onChain = null;
if (contractId && envelope?.evidenceDigest) {
  onChain = await verifyEvidenceCommitment({
    contractId,
    commitmentHex: envelope.evidenceDigest,
  });
}

const overallValid = sigCheck.valid && (!contractId || (onChain?.exists === true && onChain?.active === true));
const report = {
  verifiedAt: new Date().toISOString(),
  overallValid,
  evidenceClass: sigCheck.evidenceClass,
  offChainCheck: sigCheck,
  onChainSorobanCheck: onChain,
  limitations: [
    "Observer signature proves Orbit server observation, not independent merchant origin unless merchantAttestation.verified is true.",
    "Soroban commitment proves tamper-evident existence, attester authorization, ledger timestamping, and active/revoked/superseded state independent of Orbit's database.",
    "On-chain commitment does NOT prove truthfulness of off-chain validation or Sybil resistance.",
  ],
};

console.log(JSON.stringify(report, null, 2));
if (!overallValid) process.exit(1);
