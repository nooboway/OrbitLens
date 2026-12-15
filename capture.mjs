import { Store } from "./dist/core.js";
import { verify } from "./dist/verify.js";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
const s = new Store("orbit.sqlite");
const traces = s.db
  .prepare(
    "SELECT DISTINCT trace FROM events WHERE source='local' ORDER BY trace",
  )
  .all();
const records = [];
for (const { trace } of traces) {
  let row = s.inspect("local", trace);
  if (process.argv.includes("--refresh")) {
    const receipt = row.events.find((e) => e.observation.kind === "receipt");
    if (receipt) {
      await verify(s, receipt.observation.transaction);
      row = s.inspect("local", trace);
    }
  }
  // Export only the independent HTTP example, excluding earlier in-process engineering runs.
  if (
    row.events.some(
      (e) =>
        e.observation.kind === "request" &&
        /^\/(mpp|x402)\//.test(e.observation.resource),
    )
  )
    records.push(row);
}
mkdirSync("public", { recursive: true });
writeFileSync("public/evidence.json", JSON.stringify(records, null, 2) + "\n");
const html = readFileSync("index.html", "utf8");
writeFileSync(
  "public/index.html",
  html
    .replace(
      "Observed payments from this local source",
      "Archived demonstration payments from a controlled HTTP merchant",
    )
    .replace(
      ">null</script>",
      ">" + JSON.stringify(records).replaceAll("<", "\\u003c") + "</script>",
    ),
);
console.log(
  records.map((r) => [
    r.events[0].protocol,
    r.integrity.financial,
    r.integrity.delivery,
    r.evidence?.ledger,
  ]),
);
