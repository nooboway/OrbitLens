#!/usr/bin/env node
import { Store } from "./dist/core.js";
import { verify } from "./dist/verify.js";
const [action, id] = process.argv.slice(2);
const store = new Store(process.env.ORBIT_DB ?? "orbit.sqlite");
try {
  if (action === "backup") {
    if (!id) throw Error("Provide a new database filename");
    store.db.prepare("VACUUM INTO ?").run(id);
    console.log("SQLite snapshot created");
  } else if (action === "source-set") {
    store.register(id, process.env.ORBIT_SOURCE_TOKEN ?? "");
    console.log("Source credential configured");
  } else if (action === "trace") {
    const trace = store.inspect(process.env.ORBIT_SOURCE ?? "local", id);
    if (!trace.events.length) throw Error("Unknown local trace");
    console.log(JSON.stringify(trace, null, 2));
  } else if (action === "verify") {
    const ledger = await verify(store, id);
    console.log(
      JSON.stringify(
        ledger ?? { status: "not found within RPC retention" },
        null,
        2,
      ),
    );
  } else
    throw Error(
      "Usage: node cli.mjs trace <local trace UUID> | verify <testnet transaction hash>",
    );
} finally {
  store.db.close();
}
