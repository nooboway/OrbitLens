// Phase III supplier discovery and qualification (FREE, read-only, no payments).
// Revalidates Agent402 discovery, free 402 payment challenges and public
// OpenAPI docs for extraction suppliers; writes supplier-registry.json and
// workload-specifications.json under docs/orbit/phase-iii/evidence/.
import { writeFileSync, mkdirSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const OUT_DIR = "docs/orbit/phase-iii/evidence";
const UA = "Orbit-Procurement/0.3 (Phase III free preflight)";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const probedAt = new Date().toISOString();
const notes = [];

function isPrivateIp(ip) {
  if (isIP(ip) === 6) { const l = ip.toLowerCase(); return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80:"); }
  const p = ip.split(".").map(Number);
  if (p.length !== 4) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function assertPublicHttps(raw) {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw Error("only https allowed");
  if (u.username || u.password) throw Error("credentials not allowed");
  const addrs = await lookup(u.hostname, { all: true, verbatim: true });
  if (!addrs.length) throw Error("no dns records");
  for (const a of addrs) if (isPrivateIp(a.address)) throw Error("private/reserved address refused");
  return u;
}
async function freeRequest(url, init = {}, timeoutMs = 15000) {
  const u = await assertPublicHttps(url);
  const started = Date.now();
  const res = await fetch(u, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": UA, accept: "application/json", ...(init.headers ?? {}) } });
  const out = { url: u.href, status: res.status, elapsedMs: Date.now() - started, contentType: res.headers.get("content-type") ?? null };
  const pr = res.headers.get("payment-required");
  if (res.status === 402 && pr) {
    try {
      const parsed = JSON.parse(Buffer.from(pr, "base64").toString("utf8"));
      out.x402 = { x402Version: parsed.x402Version, resource: parsed.resource ? { url: parsed.resource.url, mimeType: parsed.resource.mimeType } : null, accepts: (parsed.accepts ?? []).map((a) => ({ scheme: a.scheme, network: a.network, asset: a.asset, amount: a.amount, payTo: a.payTo, maxTimeoutSeconds: a.maxTimeoutSeconds })) };
    } catch { out.x402 = { parseError: true }; }
  }
  if (init.parseJson) {
    const text = await res.text();
    try { out.json = JSON.parse(text); } catch { out.textPreview = text.slice(0, 200); }
  } else await res.body?.cancel().catch(() => undefined);
  return out;
}
async function agent402Route(query, network) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch("https://agent402.tools/api/route", { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ query, top: 10, include: "external", ...(network ? { network } : {}) }), signal: AbortSignal.timeout(20000) });
      if (res.status === 429 || res.status === 503) { notes.push(`Agent402 route ${res.status} on ${network ?? "all"}; backoff retry`); await pause(Number(res.headers.get("retry-after") ?? 4) * 1000 + 1500); continue; }
      const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
      return { status: res.status, json };
    } catch (e) { if (attempt === 3) return { status: null, error: String(e?.message || e).slice(0, 160) }; await pause(2500); }
  }
  return { status: 429, error: "rate limited after retries" };
}
const slim = (r) => ({ seller: r.seller, sellerName: r.sellerName, name: r.name, method: r.method, route: r.route, priceUsd: r.priceUsd, price: r.price, payable: r.payable, executeVia: r.executeVia, score: r.score, health: r.health, responseContract: r.responseContract ? { state: r.responseContract.state, source: r.responseContract.source, runtimeVerified: r.responseContract.runtimeVerified } : null, requestContract: r.requestContract ? { state: r.requestContract.state, required: r.requestContract.sellerProvided?.fields?.required ?? null, optional: r.requestContract.sellerProvided?.fields?.optional ?? null } : null });

const query = "Extract structured numeric fields temperature and humidity from a short weather forecast text";
const routeStellar = await agent402Route(query, "stellar");
await pause(2500);
const routeAll = await agent402Route(query, null);
const rows = (routeStellar.json?.results ?? []).map(slim);
const discovery = { probedAt, agent402Base: "https://agent402.tools", query, stellarFilterStatus: routeStellar.status, allNetworksStatus: routeAll.status, stellarRows: rows, stellarDistinctSellers: routeStellar.json?.sellers ?? new Set(rows.map((r) => r.seller)).size, rawNote: "Rows are provider listings, not proof of executable payment support; direct 402 quote checks follow." };

const extractionBody = (supplier) => supplier === "sitecheck"
  ? { text: "Austin, Texas forecast: temperature 19 degrees Celsius, humidity 48 percent, sunny with light wind.", schema: { type: "object", properties: { temperature: { type: "number" }, humidity: { type: "number" } }, required: ["temperature", "humidity"] } }
  : { text: "Austin, Texas forecast: temperature 19 degrees Celsius, humidity 48 percent, sunny with light wind.", fields: ["temperature", "humidity"] };

const quotes = {};
for (const [key, url, method, body] of [
  ["sitecheck", "https://api.sitecheck-api.workers.dev/api/extract", "POST", extractionBody("sitecheck")],
  ["vextorium", "https://api.vextorium.com/v1/extract-structured-data", "POST", extractionBody("vextorium")],
  ["orthogonal", "https://mono.orthogonal.com/mpp/context-dev/web/extract", "POST", { url: "https://example.com", schema: { type: "object", properties: { title: { type: "string" } } } }],
]) {
  try {
    const r = await freeRequest(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    quotes[key] = { ...r, stellarAccepts: (r.x402?.accepts ?? []).filter((a) => a.network === "stellar:pubnet") };
  } catch (e) { quotes[key] = { error: String(e?.message || e).slice(0, 160) }; }
  await pause(1000);
}
const openapi = {};
for (const [key, url, path] of [
  ["sitecheck", "https://api.sitecheck-api.workers.dev/openapi.json", "/api/extract"],
  ["vextorium", "https://api.vextorium.com/openapi.json", "/v1/extract-structured-data"],
]) {
  try {
    const r = await freeRequest(url, { parseJson: true });
    if (!r.json) { openapi[key] = { status: r.status, error: "OpenAPI response was not JSON", contentType: r.contentType }; continue; }
    const op = r.json.paths?.[path]?.post ?? r.json.paths?.[path]?.get;
    const ok = op?.responses?.["200"]?.content?.["application/json"]?.schema;
    openapi[key] = {
      status: r.status, apiTitle: r.json?.info?.title ?? null, apiVersion: r.json?.info?.version ?? null,
      operationSummary: op?.summary ?? null, operationDescription: op?.description ?? null,
      requestSchema: op?.requestBody?.content?.["application/json"]?.schema ?? null,
      response200Schema: ok ?? null,
      responseExample: op?.responses?.["200"]?.content?.["application/json"]?.example ?? null,
      xPaymentInfo: op?.["x-payment-info"] ? { price: op["x-payment-info"].price ?? null, protocols: (op["x-payment-info"].protocols ?? []).length } : null,
    };
  } catch (e) { openapi[key] = { error: String(e?.message || e).slice(0, 160) }; }
}

const moonPay = quotes.sitecheck?.stellarAccepts ?? [];
const vextStellar = quotes.vextorium?.stellarAccepts ?? [];
const registry = {
  probedAt,
  costUsd: 0,
  note: "Free read-only discovery and unauthenticated HTTP 402 challenge/read of public OpenAPI docs. No payment, no signature, no mainnet spend.",
  suppliers: [
    {
      supplierId: "api.sitecheck-api.workers.dev", displayName: "SiteCheck API", category: "structured extraction (LLM-backed)", endpoint: quotes.sitecheck?.url ?? "https://api.sitecheck-api.workers.dev/api/extract", method: "POST",
      requestSchema: { source: "seller OpenAPI (public, fetched read-only)", body: extractionBody("sitecheck") },
      responseSchemaDeclared: openapi.sitecheck?.response200Schema ?? null, responseSchemaNote: openapi.sitecheck?.operationDescription ?? "Declared JSON object with exactly requested fields (null when absent). Runtime response not observed because paid execution not authorized.",
      advertisedPrice: { usd: 0.004, micros: "4000", executeVia: "$0.01 route-execute" },
      paymentAsset: moonPay[0]?.asset ?? null, paymentNetwork: moonPay[0]?.network ?? null, paymentProtocol: moonPay[0] ? "x402 v2 exact" : null, paymentRecipient: moonPay[0]?.payTo ?? null, paymentAmountAtomic: moonPay[0]?.amount ?? null, settlementRequirements: moonPay[0] ? `Stellar mainnet USDC SAC transfer; maxTimeoutSeconds ${moonPay[0]?.maxTimeoutSeconds}; facilitator/broadcast semantics not exercised` : null,
      authentication: "none required (wallet pays per call)", rateLimitsPublished: null, serviceRestrictions: "Text capped at 12,000 characters per OpenAPI description; seller terms not fully reviewed", termsUrl: "https://api.sitecheck-api.workers.dev/ (operator terms page not verified in depth)",
      freeEvaluationMechanisms: "Public OpenAPI docs + unauthenticated 402 quote only; no free paid call observed", availabilityEvidence: { httpStatus: quotes.sitecheck?.status, contentType: quotes.sitecheck?.contentType, elapsedMs: quotes.sitecheck?.elapsedMs, probedAt },
      independenceEvidence: "Distinct Stellar payTo and seller hostname from vextorium; corporate/operator independence not verified", discoveryTimestamp: probedAt, quote: quotes.sitecheck, openapi: openapi.sitecheck,
    },
    {
      supplierId: "api.vextorium.com", displayName: "Vextorium", category: "structured extraction (local AI)", endpoint: quotes.vextorium?.url ?? "https://api.vextorium.com/v1/extract-structured-data", method: "POST",
      requestSchema: { source: "seller OpenAPI (public, fetched read-only)", body: extractionBody("vextorium") },
      responseSchemaDeclared: openapi.vextorium?.response200Schema ?? null, responseSchemaNote: openapi.vextorium?.operationDescription ?? "Declared {data: object|null, found_fields: number|null, model: string|null}; runtime not observed.",
      advertisedPrice: { usd: 0.008, micros: "8000", executeVia: "$0.05 route-execute" },
      paymentAsset: vextStellar[0]?.asset ?? null, paymentNetwork: vextStellar[0]?.network ?? null, paymentProtocol: vextStellar[0] ? "x402 v2 exact" : null, paymentRecipient: vextStellar[0]?.payTo ?? null, paymentAmountAtomic: vextStellar[0]?.amount ?? null, settlementRequirements: vextStellar[0] ? `Stellar mainnet USDC SAC transfer; maxTimeoutSeconds ${vextStellar[0]?.maxTimeoutSeconds}` : null,
      authentication: "none required (wallet pays per call)", rateLimitsPublished: null, serviceRestrictions: "Seller terms not fully reviewed", termsUrl: "https://api.vextorium.com/",
      freeEvaluationMechanisms: "Public OpenAPI docs + unauthenticated 402 quote only; no free paid call observed", availabilityEvidence: { httpStatus: quotes.vextorium?.status, contentType: quotes.vextorium?.contentType, elapsedMs: quotes.vextorium?.elapsedMs, probedAt },
      independenceEvidence: "Distinct Stellar payTo and seller hostname from sitecheck; corporate/operator independence not verified", discoveryTimestamp: probedAt, quote: quotes.vextorium, openapi: openapi.vextorium,
    },
    {
      supplierId: "mono.orthogonal.com", displayName: "Orthogonal context-dev", category: "web extraction", endpoint: "https://mono.orthogonal.com/mpp/context-dev/web/extract", method: "POST",
      excluded: true, exclusionReason: "Listed under Agent402 network=stellar filter but direct 402 quote contained no stellar:pubnet accept (stellarAccepts empty). Not executable on the authorized rail; excluded from economic comparison.",
      advertisedPrice: { usd: 0.03 }, availabilityEvidence: { httpStatus: quotes.orthogonal?.status, contentType: quotes.orthogonal?.contentType }, quote: quotes.orthogonal,
    },
  ],
  discoveryNotes: notes,
  exclusions: [
    { seller: "http--forest-gas-station--lcjl27p8lmjs.code.run", reason: "Listed price $0, payable unknown; not an executable Stellar x402 offer; not qualified." },
    { seller: "agent-utilities.agent-utilities.workers.dev", reason: "Listed price $0, payable unknown; not executable Stellar offer; not qualified." },
    { seller: "mono.orthogonal.com", reason: "Direct 402 quote had no stellar:pubnet accept despite Agent402 network=stellar filter; excluded." },
    { seller: "api.sitecheck-api.workers.dev GET /api/tables", reason: "Different capability (table extraction) than fixed text field extraction; not equivalent." },
    { seller: "api.vextorium.com /v1/wikidata-entity", reason: "Entity lookup, not text field extraction; excluded." },
    { seller: "weather candidates", reason: "agentweather current conditions vs healthtravel METAR/TAF vs fadeandco marine forecast are different sub-capabilities; weather held as backup, not primary." },
  ],
};
const workloads = {
  probedAt,
  workloads: [
    {
      id: "W-EXTRACT-TEXT-V1", title: "Structured field extraction from fixed forecast text", capabilityId: "page.extract", selected: true,
      taskInput: "Fixed short text: 'Austin, Texas forecast: temperature 19 degrees Celsius, humidity 48 percent, sunny with light wind.' Requested fields: temperature (number), humidity (number).",
      acceptanceCriteria: { validatorId: "extraction-fields-v1", criteriaVersion: 1, http: { statuses: [200], contentTypes: ["application/json"] }, json: { requiredFields: ["temperature", "humidity"], fieldTypes: { temperature: "number", humidity: "number" }, numericRanges: { temperature: { expected: 19, tolerance: 0 }, humidity: { expected: 48, tolerance: 0 } } }, latency: { maxMs: 15000 }, content: { minLength: 2, maxLength: 131072 } },
      groundTruth: { temperature: 19, humidity: 48 }, note: "Both fields are numeric and validated exactly/within frozen tolerance; semantic narrative interpretation is not part of acceptance criteria.",
      supplierEquivalent: ["api.sitecheck-api.workers.dev", "api.vextorium.com"], equivalenceNotes: "Both accept same fixed text and requested fields; sitecheck returns top-level fields; vextorium wraps in data object; extraction-fields-v1 resolves both deterministically. Different model backends (sitecheck Llama 3.3 70B per OpenAPI; vextorium local AI) and different response wrappers remain sources of non-equivalence; numeric extraction fidelity may vary.",
      risks: ["Seller terms not fully reviewed", "Schema/text limits differ", "Only two qualified Stellar-mainnet suppliers", "Model extraction errors may cause legitimate invalid deliveries rather than supplier outage"],
    },
    {
      id: "W-WEATHER-BACKUP", title: "Current weather conditions (backup)", capabilityId: "weather.current", selected: false,
      reasonNotSelected: "Stellar-filtered sellers cover different sub-capabilities (Austin current conditions, aviation METAR/TAF, marine forecast/tide) and request/response schemas are not equivalent; only agentweather is explicitly current conditions.",
    },
    {
      id: "W-SUMMARIZE-BACKUP", title: "Summarization (backup)", capabilityId: "summarize", selected: false,
      reasonNotSelected: "Agent402 free discovery returned 503 at Phase II preflight; not re-qualified in Phase III; no confirmed comparable Stellar-mainnet suppliers.",
    },
  ],
};
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(`${OUT_DIR}/supplier-registry.json`, JSON.stringify(registry, null, 2));
writeFileSync(`${OUT_DIR}/workload-specifications.json`, JSON.stringify(workloads, null, 2));
console.log(JSON.stringify({ stellarRouteStatus: routeStellar.status, rows: rows.length, quotes: Object.fromEntries(Object.entries(quotes).map(([k, v]) => [k, { status: v.status, stellar: v.stellarAccepts?.[0] ?? null, error: v.error }])), openapi: Object.fromEntries(Object.entries(openapi).map(([k, v]) => [k, { status: v.status, title: v.apiTitle, summary: v.operationSummary }])) }, null, 2));
