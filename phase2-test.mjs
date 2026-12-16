import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Store } from "./dist/core.js";
import { XLM_SAC_TESTNET } from "@stellar/mpp";
import { checkTerms } from "./examples/payment-policy.mjs";
import { readFileSync } from "node:fs";
import { xdr, humanizeEvents } from "stellar-ledger-sdk";

const original = JSON.parse(readFileSync("public/evidence.json"));
test("two traces allocate distinct event coordinates of one transaction; a late claimant invalidates only the overlapping allocation", () => {
  const db = new Store(":memory:");
  const hash = "b".repeat(64),
    seed = original.find((r) => r.allocation).allocation;
  const terms = { asset: seed.asset, recipient: seed.recipient, atomic: "123" };
  const add = (source, trace, observation) =>
    db.add(source, {
      trace,
      id: randomUUID(),
      protocol: "x402",
      at: new Date().toISOString(),
      observation,
    });
  const receipt = { kind: "receipt", transaction: hash };
  const traces = [randomUUID(), randomUUID(), randomUUID()];
  for (const [i, amount] of ["123", "124"].entries()) {
    add("a", traces[i], receipt);
    add("a", traces[i], { ...terms, atomic: amount, kind: "challenge" });
  }
  db.db
    .prepare("insert into ledger values(?,?,?)")
    .run(
      hash,
      JSON.stringify({
        transaction: hash,
        ledger: 1,
        status: "SUCCESS",
        transfers: ["123", "124"].map((atomic, i) => ({
          ...terms,
          atomic,
          operationIndex: 0,
          eventIndex: i,
        })),
      }),
      new Date().toISOString(),
    );
  assert.deepEqual(
    traces.slice(0, 2).map((t) => db.inspect("a", t).allocation.eventIndex),
    [0, 1],
  );
  add("b", traces[2], receipt);
  assert.equal(db.inspect("a", traces[1]).integrity.financial, "ambiguous");
  add("b", traces[2], { ...terms, kind: "challenge" });
  assert.equal(db.inspect("b", traces[2]).allocation, null);
  assert.equal(db.inspect("a", traces[0]).reasons.financial, "COMPETING_TRACE");
  assert.equal(db.inspect("a", traces[1]).integrity.financial, "matched");
  db.db.close();
});
test("registered credentials identify exactly one source and rotate without transferring ownership", () => {
  const db = new Store(":memory:"),
    key = () => randomBytes(32).toString("hex"),
    a = key(),
    b = key();
  db.register("a", a);
  assert.equal(db.authenticate(a), "a");
  assert.throws(() => db.register("b", a));
  db.register("a", b);
  assert.equal(db.authenticate(a), undefined);
  assert.equal(db.authenticate(b), "a");
  assert.ok(
    !JSON.stringify(db.db.prepare("select * from sources").all()).includes(b),
  );
  db.db.close();
});
test("both controlled buyers reject changed destination, amount, network and asset", () => {
  for (const protocol of ["x402", "mpp"]) {
    const m = protocol === "mpp",
      dest = "controlled merchant";
    const r = m
      ? {
          recipient: dest,
          amount: "20000",
          methodDetails: { network: "stellar:testnet" },
          currency: XLM_SAC_TESTNET,
        }
      : {
          payTo: dest,
          amount: "30000",
          network: "stellar:testnet",
          asset: XLM_SAC_TESTNET,
          scheme: "exact",
        };
    checkTerms(protocol, r, dest);
    for (const d of [
      { amount: "99999999" },
      m ? { recipient: "other" } : { payTo: "other" },
      m ? { currency: "other" } : { asset: "other" },
      m
        ? { methodDetails: { network: "stellar:pubnet" } }
        : { network: "stellar:pubnet" },
    ])
      assert.throws(() => checkTerms(protocol, { ...r, ...d }, dest));
  }
});
test("controlled archive preserves ledger bytes and the measured distinctions among all three merchants", () => {
  const paid = original.filter((r) => r.evidence),
    unique = new Set(paid.map((r) => r.evidence.transaction));
  assert.equal(original.length, 15);
  assert.equal(paid.length, 10);
  assert.equal(unique.size, 10);
  assert.equal(new Set(paid.map((r) => r.allocation.recipient)).size, 3);
  assert.equal(
    paid.filter((r) => r.integrity.delivery === "unknown").length,
    2,
  );
  assert.equal(
    paid.filter((r) => r.integrity.delivery === "invalid").length,
    4,
  );
  assert.equal(
    paid.filter((r) => r.integrity.delivery === "validated").length,
    4,
  );
  for (const r of paid) {
    assert.equal(r.integrity.financial, "matched");
    const [e] = humanizeEvents([
      xdr.ContractEvent.fromXDR(r.evidence.transfers[0].eventXdr, "base64"),
    ]);
    assert.equal(e.contractId, r.allocation.asset);
    assert.equal(e.topics[2], r.allocation.recipient);
    assert.equal(String(e.data.amount ?? e.data), r.allocation.atomic);
  }
});
