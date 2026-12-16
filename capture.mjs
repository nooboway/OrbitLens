import { Store } from "./dist/core.js";
import { verify } from "./dist/verify.js";
import { readFileSync, writeFileSync } from "node:fs";
// Offline operator selection. The HTTP ingestion interface cannot modify this list.
const selected = JSON.parse(
  readFileSync("docs/archive-selection.json", "utf8"),
);
const existing = JSON.parse(readFileSync("public/evidence.json", "utf8"));
const archive = new Store(":memory:");
const local = new Store(process.env.ORBIT_DB ?? "orbit.sqlite");
const records = [];
for (const { source, trace } of selected) {
  let row = local.inspect(source, trace);
  if (!row.events.length)
    row = existing.find(
      (r) => (r.source ?? "local") === source && r.trace === trace,
    );
  if (!row) throw Error("Selected trace missing: " + trace);
  if (process.argv.includes("--refresh") && row.evidence) {
    const updated = await verify(local, row.evidence.transaction);
    if (updated)
      row = {
        ...row,
        evidence: updated,
        retrieved: local.db
          .prepare("SELECT retrieved FROM ledger WHERE hash=?")
          .get(updated.transaction).retrieved,
      };
  }
  for (const e of row.events) archive.add(source, e);
  if (row.evidence)
    archive.db
      .prepare("INSERT OR REPLACE INTO ledger VALUES(?,?,?)")
      .run(
        row.evidence.transaction,
        JSON.stringify(row.evidence),
        row.retrieved,
      );
  records.push({ source, trace, row });
}
const projected = records.map(({ source, trace, row }) => {
  const projection = archive.inspect(source, trace);
  // A collision with a private trace must continue to block allocation after export.
  if (row.reasons?.financial === "COMPETING_TRACE") {
    projection.integrity.financial = "ambiguous";
    projection.reasons.financial = "COMPETING_TRACE";
    projection.allocation = null;
  }
  return projection;
});
const html = readFileSync("index.html", "utf8").replace(
  ">null</script>",
  () =>
    ">" + JSON.stringify(projected).replaceAll("<", "\\u003c") + "</script>",
);
writeFileSync(
  "public/evidence.json",
  JSON.stringify(projected, null, 2) + "\n",
);
writeFileSync("public/index.html", html);
console.log("Exported", projected.length, "explicitly selected traces");
