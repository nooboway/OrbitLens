import { createHash } from "node:crypto";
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
      z
        .object({
          kind: z.literal("receipt"),
          transaction: hash,
          check: z
            .enum(["mpp-credential-challenge", "x402-accepted-terms"])
            .optional(),
        })
        .strict(),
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
function sameTerms(a: Transfer, b: Transfer) {
  return (
    a.asset === b.asset && a.recipient === b.recipient && a.atomic === b.atomic
  );
}
function candidates(events: Event[], ledger: Ledger) {
  const terms = events
    .map((e) => e.observation)
    .filter((o) => o.kind === "challenge");
  // An unpriced claim cannot rule out any transfer.
  return ledger.transfers.filter(
    (t) => !terms.length || terms.some((c) => sameTerms(t, c)),
  );
}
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
    else if (expected && evidence.transfers.length) {
      const matches = candidates(events, evidence);
      if (matches.length === 1) financial = "matched";
      else if (matches.length > 1) financial = "ambiguous";
      else financial = "mismatch";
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
    this.db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL",
    );
    this.db.exec(`
  CREATE TABLE IF NOT EXISTS sources(name TEXT PRIMARY KEY,digest TEXT UNIQUE);
  CREATE TABLE IF NOT EXISTS events(source TEXT,id TEXT,trace TEXT,body TEXT,PRIMARY KEY(source,id));
  CREATE INDEX IF NOT EXISTS trace_idx ON events(source,trace);
  CREATE TABLE IF NOT EXISTS ledger(hash TEXT PRIMARY KEY,body TEXT,retrieved TEXT);`);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const version = Number(
        this.db.prepare("PRAGMA user_version").get()?.user_version,
      );
      if (version > 1) throw Error("Unsupported schema version");
      if (version === 0) {
        this.db
          .exec(`INSERT OR IGNORE INTO sources(name) SELECT DISTINCT source FROM events;
        CREATE TABLE events_v1(source TEXT NOT NULL REFERENCES sources(name),id TEXT NOT NULL,trace TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(source,id));
        INSERT INTO events_v1 SELECT source,id,trace,body FROM events;
        DROP TABLE events; ALTER TABLE events_v1 RENAME TO events;
        CREATE INDEX trace_idx ON events(source,trace);
        CREATE INDEX receipt_idx ON events(json_extract(body,'$.observation.transaction'));
        PRAGMA user_version=1;`);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  register(source: string, token: string) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(source) || token.length < 32)
      throw Error("Invalid source or token");
    const digest = createHash("sha256").update(token).digest("hex");
    this.db
      .prepare(
        "INSERT INTO sources(name,digest) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET digest=excluded.digest",
      )
      .run(source, digest);
  }
  authenticate(token: string) {
    const digest = createHash("sha256").update(token).digest("hex");
    const row = this.db
      .prepare("SELECT name FROM sources WHERE digest=?")
      .get(digest);
    return row ? String(row.name) : undefined;
  }
  add(source: string, input: unknown) {
    const e = event.parse(input);
    if (
      e.observation.kind === "receipt" &&
      e.observation.check &&
      !e.observation.check.startsWith(e.protocol + "-")
    )
      throw Error("Inconsistent receipt check");
    const body = JSON.stringify(e);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (
        this.events(source, e.trace).some((old) => old.protocol !== e.protocol)
      )
        throw Error("conflict");
      this.db
        .prepare("INSERT OR IGNORE INTO sources(name) VALUES(?)")
        .run(source);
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
    const peers = this.db
      .prepare(
        "SELECT DISTINCT source,trace FROM events WHERE (source<>? OR trace<>?) AND json_extract(body,'$.observation.transaction')=?",
      )
      .all(source, trace, tx);
    const row = this.db.prepare("SELECT * FROM ledger WHERE hash=?").get(tx);
    const evidence: Ledger | undefined = row
      ? JSON.parse(String(row.body))
      : undefined;
    const possible = evidence ? candidates(events, evidence) : [];
    const collision = peers.some(
      (p) =>
        !evidence ||
        candidates(
          this.events(String(p.source), String(p.trace)),
          evidence,
        ).some((t) => possible.includes(t)),
    );
    const integrity = reconcile(events, evidence, collision);
    const transfer =
      integrity.financial === "matched" ? possible[0] : undefined;
    const reasons = {
      financial: collision
        ? "COMPETING_TRACE"
        : integrity.financial === "ambiguous"
          ? possible.length > 1
            ? "MULTIPLE_CANDIDATES"
            : "CONFLICTING_TERMS_OR_RECEIPTS"
          : integrity.financial === "matched"
            ? "ONE_EXACT_TRANSFER"
            : integrity.financial === "mismatch"
              ? "NO_EXACT_TRANSFER"
              : integrity.financial === "failed"
                ? "TRANSACTION_FAILED"
                : !receipt
                  ? "NO_RECEIPT"
                  : !evidence
                    ? "NO_RPC_RECORD"
                    : "INSUFFICIENT_TERMS_OR_TRANSFERS",
      protocol:
        integrity.protocol === "conflicting"
          ? "CONFLICTING_REPORTS"
          : receipt?.check
            ? "CLIENT_CHECKED_" +
              receipt.check.toUpperCase().replaceAll("-", "_")
            : receipt
              ? "SOURCE_REPORTED_RECEIPT"
              : integrity.protocol === "unknown"
                ? "NO_PROTOCOL_EVIDENCE"
                : "SOURCE_REPORTED_CHALLENGE",
      delivery:
        integrity.delivery === "unknown"
          ? "NO_CLIENT_OUTCOME"
          : "CLIENT_" + integrity.delivery.toUpperCase(),
    };
    return {
      trace,
      events,
      evidence,
      retrieved: row?.retrieved,
      source,
      integrity,
      reasons,
      allocation: transfer
        ? {
            transaction: tx,
            operationIndex: transfer.operationIndex,
            eventIndex: transfer.eventIndex,
            atomic: transfer.atomic,
            asset: transfer.asset,
            recipient: transfer.recipient,
          }
        : null,
    };
  }
}
