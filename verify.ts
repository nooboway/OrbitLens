import { rpc, humanizeEvents } from "stellar-ledger-sdk";
import { hash, type Ledger, type Store } from "./core.ts";
export const endpoint = "https://soroban-testnet.stellar.org";
export async function retrieve(id: string) {
  hash.parse(id);
  const server = new rpc.Server(endpoint);
  const tx = await server.getTransaction(id);
  if (tx.status === "NOT_FOUND") return undefined;
  if (tx.txHash !== id) throw Error("Unexpected RPC transaction hash");
  const evidence: Ledger = {
    transaction: id,
    network: "stellar:testnet",
    closedAt: new Date(tx.createdAt * 1000).toISOString(),
    ledger: tx.ledger,
    status: tx.status,
    transfers: [],
  };
  for (const [operationIndex, group] of tx.events.contractEventsXdr.entries())
    for (const [eventIndex, raw] of group.entries()) {
      const [item] = humanizeEvents([raw]);
      if (
        item.type !== "contract" ||
        !item.contractId ||
        item.topics[0] !== "transfer"
      )
        continue;
      const amount =
        typeof item.data === "bigint" ? item.data : item.data?.amount;
      if (typeof amount === "bigint")
        evidence.transfers.push({
          asset: item.contractId,
          payer: String(item.topics[1]),
          operationIndex,
          eventIndex,
          eventXdr: raw.toXDR("base64"),
          recipient: String(item.topics[2]),
          atomic: amount.toString(),
        });
    }
  return evidence;
}
export async function verify(store: Store, id: string) {
  const evidence = await retrieve(id);
  if (!evidence) return;
  store.db
    .prepare("INSERT OR REPLACE INTO ledger VALUES(?,?,?)")
    .run(id, JSON.stringify(evidence), new Date().toISOString());
  return evidence;
}
