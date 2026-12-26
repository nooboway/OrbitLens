// Phase II external supplier pilot preflight (FREE, read-only, no payments).
// Revalidates Agent402 public discovery and optionally reads unauthenticated
// x402 payment quotes (HTTP 402 challenge) from public HTTPS seller endpoints.
// Saves a sanitized evidence snapshot under docs/orbit/phase-ii/evidence/.
import { writeFileSync, mkdirSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const OUT = "docs/orbit/phase-ii/evidence/agent402-preflight.json";
const BASE = "https://agent402.tools";
const UA = "Orbit-Procurement/0.2 (preflight; contact: repository owner)";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function isPrivateIp(ip) {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80:");
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function assertPublicHttpsUrl(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw Error("only https allowed");
  if (u.username || u.password) throw Error("credentials in url not allowed");
  const addrs = await lookup(u.hostname, { all: true, verbatim: true });
  if (!addrs.length) throw Error("no dns records");
  for (const a of addrs) if (isPrivateIp(a.address)) throw Error("private/reserved address refused");
  return u;
}
async function safeQuoteFetch(rawUrl) {
  const u = await assertPublicHttpsUrl(rawUrl);
  const res = await fetch(u, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "user-agent": UA, accept: "application/json" } });
  const out = { url: u.href, status: res.status, contentType: res.headers.get("content-type") ?? null, redirected: res.status >= 300 && res.status < 400, location: res.status >= 300 && res.status < 400 ? res.headers.get("location") : undefined };
  const pr = res.headers.get("payment-required");
  if (res.status === 402 && pr) {
    try {
      const parsed = JSON.parse(Buffer.from(pr, "base64").toString("utf8"));
      out.x402 = {
        x402Version: parsed.x402Version,
        resource: parsed.resource ? { url: parsed.resource.url, mimeType: parsed.resource.mimeType } : null,
        accepts: (parsed.accepts ?? []).map((a) => ({ scheme: a.scheme, network: a.network, asset: a.asset, amount: a.amount, payTo: a.payTo, maxTimeoutSeconds: a.maxTimeoutSeconds })),
      };
    } catch { out.x402 = { parseError: "payment-required header not base64 JSON" }; }
  }
  const mpp = res.headers.get("www-authenticate");
  if (mpp) out.wwwAuthenticate = mpp.slice(0, 300);
  await res.body?.cancel().catch(() => undefined);
  return out;
}
async function agent402Route(query, network) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(BASE + "/api/route", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": UA },
        body: JSON.stringify({ query, top: 10, include: "external", ...(network ? { network } : {}) }),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429) { await pause(6000 * (attempt + 1)); continue; }
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch {}
      return { status: res.status, json, note: res.status === 200 ? undefined : text.slice(0, 200) };
    } catch (e) {
      if (attempt === 2) return { status: null, error: String(e?.message || e).slice(0, 160) };
      await pause(2000);
    }
  }
  return { status: 429, note: "rate limited after retries" };
}
const slimRow = (r) => ({
  seller: r.seller, sellerName: r.sellerName, slug: r.slug, name: r.name, method: r.method, route: r.route, url: r.url,
  priceUsd: r.priceUsd, price: r.price, payable: r.payable, executeVia: r.executeVia,
  score: r.score, health: r.health, healthSource: r.healthSource,
  responseContract: r.responseContract ? { state: r.responseContract.state, source: r.responseContract.source, successVariants: r.responseContract.successVariants, jsonSchemas: r.responseContract.jsonSchemas, runtimeVerified: r.responseContract.runtimeVerified } : null,
  requestContract: r.requestContract ? { state: r.requestContract.state, source: r.requestContract.source, fieldsInSellerProvided: r.requestContract.fieldsInSellerProvided } : null,
  sellerProvidedNote: r.sellerProvidedNote,
});

const workloads = [
  { id: "W1-weather", capabilityId: "weather.current", query: "Get current weather conditions for Austin, Texas", quote: true },
  { id: "W2-extraction", capabilityId: "page.extract", query: "Extract structured product data from a fixed public weather forecast web page", quote: false },
  { id: "W3-summarize", capabilityId: "summarize", query: "Summarize a fixed public weather forecast into a short structured JSON summary", quote: false },
];
const evidence = { probedAt: new Date().toISOString(), costUsd: 0, note: "Free public discovery and unauthenticated 402 quote reads only. No paid execution, no wallet signatures, no mainnet funds.", workloads: [] };
for (const w of workloads) {
  const stellar = await agent402Route(w.query, "stellar");
  await pause(2500);
  const all = await agent402Route(w.query, undefined);
  await pause(2500);
  const rows = (stellar.json?.results ?? []).map(slimRow);
  const sellers = [...new Set(rows.map((r) => r.seller))];
  const summary = {
    id: w.id, capabilityId: w.capabilityId, query: w.query,
    stellarProbe: { status: stellar.status, note: stellar.note, returned: stellar.json?.returned ?? rows.length, distinctSellers: sellers.length, count: stellar.json?.count ?? null, sellers: stellar.json?.sellers ?? null },
    allNetworksProbe: { status: all.status, note: all.note, returned: all.json?.returned ?? (all.json?.results?.length ?? 0), distinctSellers: all.json?.sellers ?? null },
    rows,
    pricesUsd: rows.map((r) => r.priceUsd).filter((x) => typeof x === "number").sort((a, b) => a - b),
    quoteChecks: [],
  };
  if (w.quote) {
    for (const r of rows.slice(0, 3)) {
      const url = r.seller ? r.seller.replace(/\/$/, "") + r.route : null;
      if (!url) continue;
      try { summary.quoteChecks.push({ seller: r.seller, route: r.route, ...(await safeQuoteFetch(url)) }); }
      catch (e) { summary.quoteChecks.push({ seller: r.seller, route: r.route, error: String(e?.message || e).slice(0, 160) }); }
      await pause(1200);
    }
  }
  evidence.workloads.push(summary);
  console.log(JSON.stringify({ id: w.id, stellarStatus: stellar.status, returned: rows.length, sellers: sellers.length, priceRange: summary.pricesUsd.length ? [summary.pricesUsd[0], summary.pricesUsd[summary.pricesUsd.length - 1]] : null, quoteChecks: summary.quoteChecks.map((q) => ({ seller: q.seller, status: q.status, network: q.x402?.accepts?.[0]?.network, asset: q.x402?.accepts?.[0]?.asset, amount: q.x402?.accepts?.[0]?.amount, error: q.error })) }));
}
const find = await (async () => {
  try {
    const res = await fetch(BASE + "/api/find?q=" + encodeURIComponent("current weather") + "&k=3", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15_000) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, results: Array.isArray(json?.results) ? json.results.slice(0, 3).map((r) => ({ slug: r.slug, name: r.name, route: r.route, priceUsd: r.priceUsd })) : [] };
  } catch (e) { return { status: null, error: String(e?.message || e).slice(0, 160) }; }
})();
evidence.findProbe = find;
evidence.completedAt = new Date().toISOString();
mkdirSync("docs/orbit/phase-ii/evidence", { recursive: true });
writeFileSync(OUT, JSON.stringify(evidence, null, 2));
console.log("PREFLIGHT SAVED " + OUT);
