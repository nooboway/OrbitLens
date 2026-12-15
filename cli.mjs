#!/usr/bin/env node
import { Store } from "./dist/core.js";
import { verify } from "./dist/verify.js";
const [action, id] = process.argv.slice(2);
const store = new Store(process.env.ORBIT_DB ?? "orbit.sqlite");
try {
  if (action === "trace") {
    const trace = store.inspect("local", id);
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
