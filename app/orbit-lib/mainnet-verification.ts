// Read-only Stellar mainnet settlement verification for the disabled external
// pilot runner. No signing, no submission, no wallet access. Retrieves a
// transaction from a public RPC endpoint and decodes SEP-41/SAC transfer events.
import { rpc, humanizeEvents } from "stellar-ledger-sdk";

export const MAINNET_NETWORK = "stellar:pubnet";
export const USDC_SAC_MAINNET = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
export const DEFAULT_MAINNET_RPC = "https://mainnet.sorobanrpc.com";

export interface MainnetTransfer {
  asset: string; payer: string; recipient: string; atomic: string; operationIndex: number; eventIndex: number; eventXdr: string;
}
export interface MainnetEvidence {
  transaction: string;
  network: "stellar:pubnet";
  status: string;
  ledger: number;
  closedAt: string;
  transfers: MainnetTransfer[];
}

export interface ExpectedMainnetTransfer {
  asset: string;
  recipient: string;
  atomic: string;
  minAtomic?: string;
  maxAtomic?: string;
}

export function isValidTxHash(id: string): boolean {
  return typeof id === "string" && /^[0-9a-f]{64}$/i.test(id);
}

export async function retrieveMainnet(id: string, options: { endpoint?: string; timeoutMs?: number } = {}): Promise<MainnetEvidence | undefined> {
  if (!isValidTxHash(id)) throw new Error("Invalid transaction hash");
  const txHash = id.toLowerCase();
  const endpoint = options.endpoint ?? process.env.ORBIT_STELLAR_MAINNET_RPC ?? DEFAULT_MAINNET_RPC;
  const timeoutMs = options.timeoutMs ?? 15_000;
  if (!/^https:\/\//.test(endpoint)) throw new Error("Mainnet RPC endpoint must be https");
  const server = new rpc.Server(endpoint);
  const tx = await Promise.race([
    server.getTransaction(txHash),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Mainnet RPC timeout")), timeoutMs)),
  ]);
  if (!tx || tx.status === "NOT_FOUND") return undefined;
  if (String(tx.txHash).toLowerCase() !== txHash) throw new Error("Unexpected RPC transaction hash");
  const transfers: MainnetTransfer[] = [];
  for (const [operationIndex, group] of tx.events.contractEventsXdr.entries()) {
    for (const [eventIndex, raw] of group.entries()) {
      const [item] = humanizeEvents([raw]);
      if (item.type !== "contract" || !item.contractId || item.topics[0] !== "transfer") continue;
      const amount = typeof item.data === "bigint" ? item.data : item.data?.amount;
      if (typeof amount === "bigint") {
        transfers.push({
          asset: item.contractId,
          payer: String(item.topics[1]),
          recipient: String(item.topics[2]),
          atomic: amount.toString(),
          operationIndex,
          eventIndex,
          eventXdr: raw.toXDR("base64"),
        });
      }
    }
  }
  return {
    transaction: txHash,
    network: MAINNET_NETWORK,
    status: String(tx.status),
    ledger: Number(tx.ledger),
    closedAt: new Date(Number(tx.createdAt) * 1000).toISOString(),
    transfers,
  };
}

export function verifyMainnetTransfer(evidence: MainnetEvidence | undefined, expected: ExpectedMainnetTransfer, txHash: string): { matched: boolean; reasons: string[]; transfer: MainnetTransfer | null } {
  const reasons: string[] = [];
  if (!evidence) return { matched: false, reasons: ["TRANSACTION_NOT_FOUND"], transfer: null };
  if (evidence.network !== MAINNET_NETWORK) reasons.push("WRONG_NETWORK");
  if (evidence.transaction.toLowerCase() !== txHash.toLowerCase()) reasons.push("TX_HASH_MISMATCH");
  if (evidence.status !== "SUCCESS") reasons.push(`TX_NOT_SUCCESS:${evidence.status}`);
  const transfer = evidence.transfers.find((t) => t.asset === expected.asset && t.recipient === expected.recipient && t.atomic === expected.atomic) ?? null;
  if (!transfer) reasons.push("NO_MATCHING_TRANSFER");
  if (transfer && expected.minAtomic && BigInt(transfer.atomic) < BigInt(expected.minAtomic)) reasons.push("AMOUNT_BELOW_MIN");
  if (transfer && expected.maxAtomic && BigInt(transfer.atomic) > BigInt(expected.maxAtomic)) reasons.push("AMOUNT_ABOVE_MAX");
  return { matched: reasons.length === 0, reasons, transfer };
}

export function assertAllowedMainnetAsset(asset: string): boolean {
  return asset === USDC_SAC_MAINNET;
}
