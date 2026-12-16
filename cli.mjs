#!/usr/bin/env node
import { Store } from "./dist/core.js";
import { verify } from "./dist/verify.js";
const [action, id] = process.argv.slice(2);
if(action==="pay" && process.argv[4]==="--policy"){
 const {readFileSync}=await import("node:fs")
 const {authorize}=await import("./examples/payment-policy.mjs")
 if(process.argv.length!==7||!process.env.DEMO_PAYER)throw Error("Local testnet payer, policy and explicit --approve required")
 const policy=authorize(JSON.parse(readFileSync(process.argv[5],"utf8")),id,process.argv[6])
 process.argv=[process.execPath,"buyer",policy.protocol,"configured",JSON.stringify(policy), process.argv[6]]
 await import("./examples/client.mjs")
} else if (action === "pay") {
  const [flag, protocol, maxFlag, max, approval, ...extra] =
    process.argv.slice(4);
  const url = new URL(id);
  if (
    flag !== "--protocol" ||
    !["x402", "mpp"].includes(protocol) ||
    maxFlag !== "--max" ||
    !/^\d{1,7}$/.test(max) ||
    BigInt(max) < (protocol === "mpp" ? 20000n : 30000n) ||
    approval !== "--approve" ||
    extra.length ||
    url.origin !== "http://127.0.0.1:4319" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["/" + protocol + "/forecast", "/" + protocol + "/invalid"].includes(
      url.pathname,
    ) ||
    !process.env.DEMO_PAYER ||
    !process.env.DEMO_RECIPIENT
  )
    throw Error(
      "Require controlled testnet URL, authorized recipient and payer, --protocol, --max stroops and --approve",
    );
  process.argv = [
    process.execPath,
    "client",
    protocol,
    url.pathname.split("/")[2],
  ];
  await import("./examples/client.mjs");
} else if (action === "trace" && process.env.ORBIT_URL) {
  if (!/^[a-f0-9-]{36}$/i.test(id) || !process.env.ORBIT_TOKEN)
    throw Error("Trace UUID and source token required");
  const target = new URL("/api/v1/traces/" + id, process.env.ORBIT_URL);
  if (
    target.protocol !== "https:" &&
    target.origin !== "http://127.0.0.1:3000" &&
    target.origin !== "http://localhost:3000"
  )
    throw Error("Use HTTPS or local Next.js");
  const response = await fetch(target, {
    redirect: "error",
    headers: { authorization: "Bearer " + process.env.ORBIT_TOKEN },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Collector HTTP " + response.status);
  console.log(JSON.stringify(await response.json(), null, 2));
} else if (action === "doctor") {
  console.log({
    node: process.version,
    network: "stellar:testnet",
    collector: !!process.env.ORBIT_URL,
    credential: !!process.env.ORBIT_TOKEN,
    payer: !!process.env.DEMO_PAYER,
    recipient: !!process.env.DEMO_RECIPIENT,
  });
} else {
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
}
