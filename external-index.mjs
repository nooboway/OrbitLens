import { readFileSync, writeFileSync, renameSync } from "node:fs";
const source = "https://agent402.tools/stellar";
const options = { signal: AbortSignal.timeout(15000), redirect: "error" };
const page = await fetch(source, options);
if (!page.ok) throw Error("Provider HTTP " + page.status);
const html = await page.text();
const canary = html.match(
  /latest own settlement \(canary\):[^\n]{0,300}href="https:\/\/stellar\.expert\/explorer\/public\/tx\/([a-f0-9]{64})"[^\n]{0,350}?(\d{4}-\d\d-\d\dT[\d:]+Z)/,
);
if (!canary || !/\bwires\s+x402\b/i.test(html.replace(/<[^>]+>/g, " ")))
  throw Error("Unrecognized provider disclosure; snapshot preserved");
const [, hash, at] = canary;
const url = "https://horizon.stellar.org/transactions/" + hash;
const response = await fetch(url, {
  signal: AbortSignal.timeout(15000),
  redirect: "error",
});
if (!response.ok) throw Error("Ledger HTTP " + response.status);
const tx = await response.json();
if (
  tx.hash !== hash ||
  tx.successful !== true ||
  !Number.isSafeInteger(tx.ledger)
)
  throw Error("Ledger evidence unavailable");
const path = "public/external.json";
let rows = [];
try {
  rows = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const row = {
  source,
  kind: "provider-reported canary",
  network: "stellar:pubnet",
  protocol: "x402 (provider reported)",
  hash,
  reportedAt: at,
  ledger: tx.ledger,
  closedAt: tx.created_at,
  retrieved: new Date().toISOString(),
  verification: url,
  delivery: "unknown",
};
rows = [row, ...rows.filter((r) => r.hash !== hash)].slice(0, 30);
writeFileSync(path + ".tmp", JSON.stringify(rows, null, 2) + "\n", {
  flag: "wx",
});
renameSync(path + ".tmp", path);
console.log(hash, tx.ledger);
