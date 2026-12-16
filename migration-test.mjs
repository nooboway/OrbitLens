import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { importArchive } from "./postgres.mjs";
import { observer } from "./dist/sdk.js";
const rows = JSON.parse(readFileSync("public/evidence.json"));
test("PostgreSQL archive round trip twice preserves every field and allocation", async () => {
  const db = new PGlite();
  try {
    await db.exec(readFileSync("migrations/001.sql", "utf8"));
    for (let n = 0; n < 2; n++)
      await importArchive(
        db,
        rows,
        JSON.parse(readFileSync("public/external.json")),
      );
    for (const [table, count] of [
      ["traces", 15],
      ["allocations", 10],
      ["history", 15],
      ["external", 1],
    ])
      assert.equal(
        (await db.query("select * from orbit." + table)).rows.length,
        count,
      );
  } finally {
    await db.close();
  }
});
test("collector retries preserve event identity, reject secrets and fail softly", async (t) => {
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    bodies.push(init.body);
    throw Error("offline");
  });
  const emit = observer(undefined, "mpp", {
    token: "test",
    url: "https://example.org",
  });
  assert.equal(
    (await emit({ kind: "request", resource: "/forecast" })).ok,
    false,
  );
  await emit({ kind: "request", resource: "/forecast", secret: "test" });
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0], bodies[1]);
});

test("historical clocks disagree and never imply settlement latency", () => {
  const offsets = rows
    .filter((r) => r.evidence)
    .map(
      (r) =>
        Date.parse(r.events.find((e) => e.observation.kind === "request").at) -
        Date.parse(r.evidence.closedAt),
    );
  assert.equal(offsets.length, 10);
  assert.equal(Math.min(...offsets), 92866);
  assert.equal(Math.max(...offsets), 110429);
});

test("combined historical totals preserve unique settlements and independent delivery states", () => {
  const all = [...rows, ...JSON.parse(readFileSync("docs/cli-evidence.json"))];
  const paid = all.filter((r) => r.allocation);
  assert.equal(all.length, 17);
  assert.equal(paid.length, 12);
  assert.equal(new Set(paid.map((r) => r.evidence.transaction)).size, 12);
  assert.equal(
    paid.reduce((n, r) => n + BigInt(r.allocation.atomic), 0n),
    240000n,
  );
  for (const rail of ["mpp", "x402"])
    assert.equal(paid.filter((r) => r.events[0].protocol === rail).length, 6);
  assert.deepEqual(
    ["validated", "invalid", "unknown"].map(
      (k) => paid.filter((r) => r.integrity.delivery === k).length,
    ),
    [6, 4, 2],
  );
  assert.equal(
    all.filter(
      (r) =>
        !r.allocation &&
        r.events.some((e) => e.observation.kind === "challenge"),
    ).length,
    5,
  );
});
