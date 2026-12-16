import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const db = new PGlite();
await db.waitReady;
const socket = new PGLiteSocketServer({
  db,
  host: "127.0.0.1",
  port: 55438,
  maxConnections: 4,
});
await socket.start();
const token = randomBytes(32).toString("hex");
const env = {
  ...process.env,
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55438/postgres",
  ORBIT_SOURCE: "private-check",
  ORBIT_SOURCE_TOKEN: token,
};
const run = (...args) =>
  spawn(process.execPath, args, { stdio: "inherit", env });
let api;
try {
  assert.equal((await once(run("migrate.mjs"), "exit"))[0], 0);
  api = run(
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    "3310",
  );
  const base = "http://127.0.0.1:3310/api/v1/";
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base + "health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const headers = { authorization: "Bearer " + token };
  assert.equal((await fetch(base + "traces")).status, 401);
  const buyer = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {observer} from './instrument.mjs';const emit=observer(undefined,'x402');const r=await emit({kind:'request',resource:'/integration'});if(!r.ok)throw Error('SDK ingest failed')`,
    ],
    {
      env: {
        ...process.env,
        ORBIT_URL: "http://127.0.0.1:3310",
        ORBIT_TOKEN: token,
      },
      stdio: "inherit",
    },
  );
  assert.equal((await once(buyer, "exit"))[0], 0);
  assert.equal(
    (await (await fetch(base + "traces", { headers })).json()).length,
    1,
  );
  const e = {
    trace: crypto.randomUUID(),
    id: crypto.randomUUID(),
    protocol: "mpp",
    at: new Date().toISOString(),
    observation: { kind: "request", resource: "/integration" },
  };
  const post = () =>
    fetch(base + "events", {
      method: "POST",
      headers,
      body: JSON.stringify(e),
    });
  assert.deepEqual(
    (await Promise.all([post(), post()])).map((r) => r.status).sort(),
    [200, 201],
  );
  const row = await (
    await fetch(base + "traces/" + e.trace, { headers })
  ).json();
  assert.deepEqual(row.events, [e]);
  assert.equal((await (await fetch(base + "public")).json()).length, 15);
  console.log("PostgreSQL API passed");
} finally {
  if (api) {
    api.kill();
    await once(api, "exit");
  }
  await socket.stop();
  await db.close();
}
