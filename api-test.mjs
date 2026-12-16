import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Store } from "./dist/core.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
test("loopback collector authenticates writes and preserves one canonical event across retries", async () => {
  const token = randomBytes(32).toString("hex");
  const dir = mkdtempSync(join(tmpdir(), "orbit-api-")),
    file = join(dir, "db.sqlite"),
    second = randomBytes(32).toString("hex");
  const setup = new Store(file);
  setup.register("second", second);
  setup.db.close();
  const api = spawn(process.execPath, ["dist/server.js"], {
    env: { ...process.env, ORBIT_TOKEN: token, ORBIT_DB: file },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = once(api, "exit");
  try {
    await Promise.race([
      once(api.stdout, "data"),
      exited.then(() => {
        throw Error("Collector failed to start; free port 4318 first");
      }),
    ]);
    const url = "http://127.0.0.1:4318/api/v1/";
    const event = {
      trace: randomUUID(),
      id: randomUUID(),
      protocol: "mpp",
      at: new Date().toISOString(),
      observation: { kind: "request", resource: "/forecast" },
    };
    const post = (body, allow) =>
      fetch(url + "events", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: allow ? "Bearer " + token : "",
        },
        body: JSON.stringify(body),
      });
    assert.equal((await post(event, false)).status, 401);
    assert.equal(
      (await post({ ...event, headers: { cookie: "test-only" } }, true)).status,
      400,
    );
    assert.equal((await post(event, true)).status, 201);
    assert.equal((await post(event, true)).status, 200);
    assert.equal(
      (await post({ ...event, protocol: "x402" }, true)).status,
      409,
    );
    assert.equal((await fetch(url + "traces")).status, 401);
    const records = await (
      await fetch(url + "traces", {
        headers: { authorization: "Bearer " + token },
      })
    ).json();
    const other = await (
      await fetch(url + "traces", {
        headers: { authorization: "Bearer " + second },
      })
    ).json();
    assert.deepEqual(other, []);
    const published = await (await fetch(url + "public")).json();
    assert.ok(!published.some((r) => r.trace === event.trace));
    assert.equal(records.length, 1);
    assert.equal(records[0].events.length, 1);
    assert.equal(records[0].integrity.delivery, "unknown");
  } finally {
    api.kill();
    await exited;
    rmSync(dir, { recursive: true, force: true });
  }
});
