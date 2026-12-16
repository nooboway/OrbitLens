import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { xdr, humanizeEvents } from "stellar-ledger-sdk";
import { reconcile } from "./dist/core.js";
const records = JSON.parse(readFileSync("public/evidence.json"));
for (const protocol of ["mpp", "x402"]) {
  test(
    protocol +
      " historical archive contains two matched payments with distinct delivery outcomes",
    () => {
      const rows = records.filter((r) => r.events[0].protocol === protocol && (r.source??"local")==="local");
      const paid = rows.filter((r) => r.evidence);
      assert.equal(new Set(paid.map((r) => r.evidence.transaction)).size, 2);
      assert.deepEqual(
        new Set(paid.map((r) => r.integrity.delivery)),
        new Set(["validated", "invalid"]),
      );
      assert.ok(
        rows.some(
          (r) =>
            r.integrity.financial === "unknown" &&
            r.integrity.delivery === "unknown",
        ),
      );
      for (const row of paid) {
        const [transfer] = row.evidence.transfers;
        const [raw] = humanizeEvents([
          xdr.ContractEvent.fromXDR(transfer.eventXdr, "base64"),
        ]);
        assert.equal(raw.contractId, transfer.asset);
        assert.equal(raw.topics[0], "transfer");
        assert.equal(raw.topics[1], transfer.payer);
        assert.equal(raw.topics[2], transfer.recipient);
        assert.equal(String(raw.data?.amount ?? raw.data), transfer.atomic);
        assert.deepEqual(
          reconcile(row.events, row.evidence, false),
          row.integrity,
        );
      }
    },
  );
}
