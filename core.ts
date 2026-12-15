import { z } from "zod";
import { DatabaseSync } from "node:sqlite";

export const hash = z.string().regex(/^[0-9a-f]{64}$/);
const terms = z
  .object({
    recipient: z.string().regex(/^G[A-Z2-7]{55}$/),
    asset: z.string().regex(/^C[A-Z2-7]{55}$/),
    atomic: z
      .string()
      .regex(/^[1-9][0-9]{0,38}$/)
      .refine((v) => /^[1-9][0-9]{0,38}$/.test(v) && BigInt(v) < 2n ** 127n),
  })
  .strict();
export const event = z
  .object({
    trace: z.uuid(),
    id: z.uuid(),
    at: z.iso.datetime(),
    protocol: z.enum(["mpp", "x402"]),
    observation: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("request"),
          resource: z.string().regex(/^\/[a-zA-Z0-9/_-]{0,100}$/),
        })
        .strict(),
      terms.extend({ kind: z.literal("challenge") }),
      z.object({ kind: z.literal("receipt"), transaction: hash }).strict(),
      z
        .object({
          kind: z.literal("delivery"),
          result: z.enum(["validated", "invalid", "failed"]),
        })
        .strict(),
    ]),
  })
  .strict();
export type Event = z.infer<typeof event>;
export type Transfer = z.infer<typeof terms> & {
  payer?: string;
  operationIndex?: number;
  eventIndex?: number;
  eventXdr?: string;
};
export type Ledger = {
  transaction: string;
  network?: string;
  closedAt?: string;
  ledger: number;
  status: "SUCCESS" | "FAILED";
  transfers: Transfer[];
};
export function reconcile(
  events: Event[],
  evidence: Ledger | undefined,
  shared: boolean,
) {
  const observations = events.map((e) => e.observation);
  const challenges = observations.filter((o) => o.kind === "challenge");
  const receipts = new Set(
    observations.filter((o) => o.kind === "receipt").map((o) => o.transaction),
  );
  const outcomes = new Set(
    observations.filter((o) => o.kind === "delivery").map((o) => o.result),
  );
  const expected = challenges[0];
  const conflict = challenges.some(
    (c) =>
      c.asset !== expected?.asset ||
      c.atomic !== expected.atomic ||
      c.recipient !== expected.recipient,
  );
  let financial = "unknown";
  if (shared || conflict || receipts.size > 1) financial = "ambiguous";
  else if (evidence && receipts.has(evidence.transaction)) {
    if (evidence.status === "FAILED") financial = "failed";
    else if (expected && evidence.transfers.length === 1) {
      const transfer = evidence.transfers[0]!;
      financial =
        transfer.asset === expected.asset &&
        transfer.recipient === expected.recipient &&
        transfer.atomic === expected.atomic
          ? "matched"
          : "mismatch";
    }
  }
  return {
    financial,
    protocol:
      conflict || receipts.size > 1
        ? "conflicting"
        : receipts.size
          ? "receipt reported"
          : expected
            ? "challenge reported"
            : "unknown",
    delivery:
      outcomes.size > 1
        ? "conflicting"
        : (Array.from(outcomes)[0] ?? "unknown"),
  };
}
export class Store {
  db: DatabaseSync;
  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS events(source TEXT,id TEXT,trace TEXT,body TEXT,PRIMARY KEY(source,id));
  CREATE INDEX IF NOT EXISTS trace_idx ON events(source,trace);
  CREATE TABLE IF NOT EXISTS ledger(hash TEXT PRIMARY KEY,body TEXT,retrieved TEXT);`);
  }
  add(source: string, input: unknown) {
    const e = event.parse(input),
      body = JSON.stringify(e);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (
        this.events(source, e.trace).some((old) => old.protocol !== e.protocol)
      )
        throw Error("conflict");
      const changes = this.db
        .prepare("INSERT OR IGNORE INTO events VALUES(?,?,?,?)")
        .run(source, e.id, e.trace, body).changes;
      if (
        !changes &&
        this.db
          .prepare("SELECT body FROM events WHERE source=? AND id=?")
          .get(source, e.id)?.body !== body
      )
        throw Error("conflict");
      this.db.exec("COMMIT");
      return Boolean(changes);
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  events(source: string, trace: string): Event[] {
    return this.db
      .prepare(
        "SELECT body FROM events WHERE source=? AND trace=? ORDER BY json_extract(body,'$.at'),id",
      )
      .all(source, trace)
      .map((r) => JSON.parse(String(r.body)));
  }
  inspect(source: string, trace: string) {
    const events = this.events(source, trace);
    const receipt = events
      .map((e) => e.observation)
      .find((o) => o.kind === "receipt");
    const tx = receipt?.transaction ?? "";
    const shared = this.db
      .prepare(
        "SELECT 1 FROM events WHERE (source<>? OR trace<>?) AND json_extract(body,'$.observation.transaction')=? LIMIT 1",
      )
      .get(source, trace, tx);
    const row = this.db.prepare("SELECT * FROM ledger WHERE hash=?").get(tx);
    const evidence: Ledger | undefined = row
      ? JSON.parse(String(row.body))
      : undefined;
    return {
      trace,
      events,
      evidence,
      retrieved: row?.retrieved,
      integrity: reconcile(events, evidence, Boolean(shared)),
    };
  }
}
