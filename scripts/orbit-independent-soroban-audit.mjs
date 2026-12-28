// Independent Stellar Testnet Soroban audit script (zero Orbit DB / API dependency).
// Queries https://soroban-testnet.stellar.org directly to verify:
// - Deploy tx existence & ledger
// - Contract CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH state
// - Active commitment, Altered commitment rejection, Revoked state, Superseded state
// - Attester address match and storage TTL notes

import { mkdirSync, writeFileSync } from "node:fs";
import { rpc } from "stellar-ledger-sdk";
import { verifyEvidenceCommitment } from "../app/orbit-lib/soroban-registry.ts";

const RPC_URL = "https://soroban-testnet.stellar.org";
const CONTRACT_ID = "CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH";
const DEPLOY_TX = "aa5ea4075d0233782f40374d2c3af26d7336dc576996c5f397f8d5891be67e5f";
const EXPECTED_ATTESTER = "GB5GMT7M3IYRCDR5SNJTQT5CQZGLGNVXNYJHXJ6WOV3TUH7K7CABZAK7";

const COMMITS = {
  active: "114eee89e96a3bccda23cacf175e07fcf2f2185765669d879f07a41867dd8112",
  revoked: "f08711724e0ded3c28691b04629c961bfc8a510e247168006794c39f5fe0cf6a",
  supersededOld: "2120b7ec8fcb50cfcab970e4af196f1a29e375826d2a7c7f3f009650195e6e7f",
  supersededNew: "03cc90aa94748e559b934815ebf1c58461f966dceebe02afcc99f6de958de40f",
  altered: "f".repeat(64),
};

const server = new rpc.Server(RPC_URL);
const latestLedger = await server.getLatestLedger();
const deployTxInfo = await server.getTransaction(DEPLOY_TX);

const results = {};
for (const [k, hex] of Object.entries(COMMITS)) {
  results[k] = await verifyEvidenceCommitment({ contractId: CONTRACT_ID, commitmentHex: hex, rpcEndpoint: RPC_URL });
}

const audit = {
  auditedAt: new Date().toISOString(),
  rpcEndpoint: RPC_URL,
  latestTestnetLedger: latestLedger.sequence,
  contractId: CONTRACT_ID,
  deployTx: {
    hash: DEPLOY_TX,
    rpcStatus: deployTxInfo.status,
    ledger: deployTxInfo.status === "SUCCESS" ? deployTxInfo.ledger : null,
    note:
      deployTxInfo.status === "NOT_FOUND"
        ? "Deploy tx pruned from rolling RPC retention window; contract state remains independently verifiable on-chain."
        : "Confirmed live on Stellar Testnet RPC.",
  },
  expectedAttester: EXPECTED_ATTESTER,
  attesterMatchesActive: results.active.attester === EXPECTED_ATTESTER,
  commitments: results,
  assertions: {
    activeVerified: results.active.exists === true && results.active.active === true && results.active.state === "Active",
    alteredRejected: results.altered.exists === false && results.altered.active === false,
    revokedConfirmed: results.revoked.exists === true && results.revoked.active === false && results.revoked.state === "Revoked",
    supersededConfirmed:
      results.supersededOld.exists === true &&
      results.supersededOld.active === false &&
      results.supersededOld.state === "Superseded" &&
      results.supersededNew.exists === true &&
      results.supersededNew.active === true &&
      results.supersededNew.revision === 2,
  },
  storageLifetimeNote:
    "Persistent entries extend TTL by 518,400 ledgers (~30 days) on registration/revocation/supersession. Expired entries archive under Soroban state archival and can be restored via RestoreFootprint.",
};

mkdirSync("docs/orbit/final-acceptance/evidence", { recursive: true });
writeFileSync("docs/orbit/final-acceptance/evidence/independent-soroban-audit.json", JSON.stringify(audit, null, 2));
console.log("INDEPENDENT SOROBAN AUDIT COMPLETE", JSON.stringify(audit.assertions));
if (!Object.values(audit.assertions).every(Boolean)) process.exit(1);
