import { XLM_SAC_TESTNET } from "@stellar/mpp";
export function checkTerms(protocol, r, recipient) {
  const mpp = protocol === "mpp";
  if (
    !["mpp", "x402"].includes(protocol) ||
    !recipient ||
    (mpp ? r.methodDetails?.network : r.network) !== "stellar:testnet" ||
    r.amount !== (mpp ? "20000" : "30000") ||
    (mpp ? r.currency : r.asset) !== XLM_SAC_TESTNET ||
    (mpp ? r.recipient : r.payTo) !== recipient ||
    (!mpp && r.scheme !== "exact")
  )
    throw Error("Rejected testnet payment terms");
}
