import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Store, event, reconcile } from "./dist/core.js";
const trace = randomUUID(),
  transaction = "a".repeat(64);
const terms = {
  asset: "C" + "A".repeat(55),
  recipient: "G" + "B".repeat(55),
  atomic: "9007199254740993",
};
const make = (observation) => ({
  trace,
  id: randomUUID(),
  at: new Date().toISOString(),
  protocol: "mpp",
  observation,
});
const challenge = make({ kind: "challenge", ...terms }),
  receipt = make({ kind: "receipt", transaction });
const ledger = {
  transaction,
  ledger: 15,
  status: "SUCCESS",
  transfers: [terms],
};
test("exact atomic quantities and independent delivery failure", () => {
  const e = [challenge, receipt, make({ kind: "delivery", result: "invalid" })];
  assert.deepEqual(reconcile(e, ledger, false), {
    financial: "matched",
    protocol: "receipt reported",
    delivery: "invalid",
  });
  assert.equal(
    reconcile(
      e,
      { ...ledger, transfers: [{ ...terms, atomic: "9007199254740992" }] },
      false,
    ).financial,
    "mismatch",
  );
});
test("unavailable, conflicting and ambiguous evidence", () => {
  assert.equal(reconcile([receipt], undefined, false).financial, "unknown");
  assert.equal(
    reconcile(
      [challenge, receipt],
      { ...ledger, transfers: [terms, terms] },
      false,
    ).financial,
    "ambiguous",
  );
  assert.equal(
    reconcile([challenge, receipt], ledger, true).financial,
    "ambiguous",
  );
  assert.equal(
    reconcile(
      [challenge, receipt, make({ ...challenge.observation, atomic: "1" })],
      ledger,
      false,
    ).protocol,
    "conflicting",
  );
  assert.equal(
    reconcile([receipt, challenge], ledger, false).delivery,
    "unknown",
  );
});
test("source scoped idempotency, contradictory retries and late events", () => {
  const store = new Store(":memory:");
  assert.equal(store.add("one", receipt), true);
  assert.equal(store.add("one", receipt), false);
  assert.throws(() => store.add("one", { ...receipt, protocol: "x402" }));
  assert.equal(store.add("one", challenge), true);
  assert.equal(store.events("two", trace).length, 0);
  store.add("two", receipt);
  assert.equal(store.inspect("one", trace).integrity.financial, "ambiguous");
  store.db.close();
});
test("reject unexpected telemetry and invalid quantities", () => {
  for (const atomic of [
    "0",
    "1.2",
    "1e6",
    "-1",
    "001",
    (2n ** 127n).toString(),
  ]) {
    assert.equal(
      event.safeParse(make({ ...challenge.observation, atomic })).success,
      false,
    );
  }
  assert.equal(
    event.safeParse({ ...receipt, authorization: "test-only" }).success,
    false,
  );
  assert.equal(
    event.safeParse(make({ kind: "request", resource: "/path?key=redacted" }))
      .success,
    false,
  );
});
