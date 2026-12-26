// Agent402 external commerce adapter (read-only discovery / routing baseline).
// External content is untrusted data: descriptions and provider fields are
// normalized as bounded strings and never treated as instructions or policy.
import { usdToMicros, type SupplierOffer } from "./engine.ts";

export interface Agent402DiscoveryParams {
  task: string;
  capabilityId: string;
  acceptanceValidatorId: string;
  network?: string;
  top?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  cacheTtlMs?: number;
  nowMs?: number;
  cache?: Map<string, { at: number; value: Agent402DiscoveryResult }>;
}

export interface Agent402Provenance {
  baseUrl: string;
  routeUrl: string;
  findUrl: string;
  retrievedAt: string;
  routeStatus: number | null;
  findStatus: number | null;
  cacheHit: boolean;
  staleFallback: boolean;
  warnings: string[];
  rawRouteRows: Array<Record<string, unknown>>;
  rawFindResults: Array<Record<string, unknown>>;
}

export interface Agent402DiscoveryResult {
  offers: SupplierOffer[];
  findTools: Array<{ slug: string; name?: string; route?: string; priceUsd?: number; provider: string }>;
  provenance: Agent402Provenance;
}

const DEFAULT_CACHE = new Map<string, { at: number; value: Agent402DiscoveryResult }>();
const CONTROL_CHARS = new RegExp("[\\x00-\\x1f\\x7f]", "g");
const clean = (v: unknown, max = 300): string | undefined =>
  typeof v === "string" ? v.replace(CONTROL_CHARS, " ").trim().slice(0, max) : undefined;

export function normalizeSupplierId(origin: string): string {
  let host = origin;
  try {
    host = new URL(origin).hostname;
  } catch {
    host = origin.replace(/^https?:\/\//, "").split("/")[0];
  }
  return host.toLowerCase().replace(/^www\./, "").slice(0, 200);
}

export function mapAgent402Offers(params: {
  rows: unknown;
  capabilityId: string;
  acceptanceValidatorId: string;
  network?: string;
}): SupplierOffer[] {
  if (!Array.isArray(params.rows)) return [];
  const out: SupplierOffer[] = [];
  let rank = 0;
  for (const raw of params.rows) {
    if (!raw || typeof raw !== "object") { rank++; continue; }
    const row = raw as Record<string, unknown>;
    const seller = clean(row.seller, 500);
    const route = clean(row.route, 500);
    const method = clean(row.method, 20) || "POST";
    const priceRaw = typeof row.priceUsd === "number" ? row.priceUsd : Number(row.priceUsd);
    if (!seller || !route || !Number.isFinite(priceRaw) || priceRaw <= 0) { rank++; continue; }
    let priceMicros: string;
    try { priceMicros = usdToMicros(priceRaw); } catch { rank++; continue; }
    const supplierId = normalizeSupplierId(seller);
    const executeVia = row.executeVia && typeof row.executeVia === "object" ? (row.executeVia as Record<string, unknown>) : undefined;
    out.push({
      id: `agent402:${supplierId}:${method}:${route}:${rank}`,
      supplierId,
      supplierName: clean(row.sellerName, 200) || supplierId,
      origin: supplierId,
      capabilityId: params.capabilityId,
      acceptanceValidatorId: params.acceptanceValidatorId,
      method: method.slice(0, 12),
      route,
      description: clean(row.name, 240),
      priceMicros,
      feesMicros: "0",
      network: params.network || "unknown",
      protocol: "unknown",
      source: "agent402",
      nativeRank: rank,
      providerScore: typeof row.score === "number" ? row.score : undefined,
      providerHealth: typeof row.health === "number" ? row.health : undefined,
      active: true,
      metadata: {
        provider: "agent402",
        seller: supplierId,
        untrustedProviderContent: true,
        executeVia: executeVia ? {
          tool: clean(executeVia.tool, 80),
          price: clean(executeVia.price, 40),
          underlyingPriceUsd: executeVia.underlyingPriceUsd,
          resaleMarginUsd: executeVia.resaleMarginUsd,
        } : undefined,
      },
    });
    rank++;
  }
  return out;
}

export async function discoverAgent402(params: Agent402DiscoveryParams): Promise<Agent402DiscoveryResult> {
  const baseUrl = (params.baseUrl ?? "https://agent402.tools").replace(/\/+$/, "");
  const top = Math.max(1, Math.min(50, Math.trunc(params.top ?? 10)));
  const task = String(params.task ?? "").trim().slice(0, 500);
  const cache = params.cache ?? DEFAULT_CACHE;
  const nowMs = params.nowMs ?? Date.now();
  const ttl = params.cacheTtlMs ?? 60_000;
  const timeout = params.timeoutMs ?? 8000;
  const key = `${baseUrl}|${params.network ?? ""}|${top}|${task}`;
  const cached = cache.get(key);
  if (cached && nowMs - cached.at < ttl) {
    return { ...cached.value, provenance: { ...cached.value.provenance, cacheHit: true, staleFallback: false } };
  }
  const fetchImpl = params.fetchImpl ?? fetch;
  const routeUrl = `${baseUrl}/api/route`;
  const findUrl = `${baseUrl}/api/find?q=${encodeURIComponent(task)}&k=5`;
  const warnings: string[] = [];
  let routeStatus: number | null = null;
  let findStatus: number | null = null;
  let routeRows: unknown = [];
  let findRows: unknown = [];
  let rawRouteRows: Array<Record<string, unknown>> = [];
  let rawFindResults: Array<Record<string, unknown>> = [];

  async function safeFetch(url: string, init?: RequestInit): Promise<{ status: number; json: unknown } | null> {
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeout), headers: { "content-type": "application/json", "user-agent": "Orbit-Procurement/0.1" }, cache: "no-store" });
      const text = await res.text();
      let json: unknown = null;
      try { json = text ? JSON.parse(text) : null; } catch { warnings.push(`Malformed JSON from ${url}`); }
      if (res.status === 429) warnings.push(`Rate limited (429) by ${url}; serving cached/local candidates if available`);
      return { status: res.status, json };
    } catch (e) {
      warnings.push(`Discovery request failed (${url}): ${String((e as Error)?.name || e).slice(0, 80)}`);
      return null;
    }
  }

  const routeRes = await safeFetch(routeUrl, {
    method: "POST",
    body: JSON.stringify({ query: task, top, include: "external", ...(params.network ? { network: params.network } : {}) }),
  });
  const findRes = await safeFetch(findUrl, { method: "GET" });
  routeStatus = routeRes?.status ?? null;
  findStatus = findRes?.status ?? null;
  if (routeRes?.status === 200 && routeRes.json && typeof routeRes.json === "object") {
    const body = routeRes.json as Record<string, unknown>;
    if (Array.isArray(body.results)) {
      routeRows = body.results;
      rawRouteRows = (body.results as unknown[]).slice(0, 50).map((r) => {
        const row = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        return {
          seller: clean(row.seller, 500), sellerName: clean(row.sellerName, 200), method: clean(row.method, 20),
          route: clean(row.route, 500), name: clean(row.name, 240), priceUsd: row.priceUsd, score: row.score, health: row.health,
          executeVia: row.executeVia && typeof row.executeVia === "object" ? row.executeVia : undefined,
        };
      });
    } else warnings.push("Agent402 /api/route response schema invalid: results not array");
  } else if (routeRes) warnings.push(`Agent402 /api/route returned status ${routeRes.status}`);
  if (findRes?.status === 200 && findRes.json && typeof findRes.json === "object") {
    const body = findRes.json as Record<string, unknown>;
    if (Array.isArray(body.results)) {
      findRows = body.results;
      rawFindResults = (body.results as unknown[]).slice(0, 20).map((r) => {
        const row = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        return { slug: clean(row.slug, 120), route: clean(row.route, 200), priceUsd: row.priceUsd, provider: "agent402-catalog" };
      });
    }
  } else if (findRes) warnings.push(`Agent402 /api/find returned status ${findRes.status}`);

  const offers = mapAgent402Offers({ rows: routeRows, capabilityId: params.capabilityId, acceptanceValidatorId: params.acceptanceValidatorId, network: params.network });
  const findTools = Array.isArray(findRows)
    ? (findRows as unknown[]).slice(0, 20).map((r) => {
        const row = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        return { slug: clean(row.slug, 120) || "", name: clean(row.name, 200), route: clean(row.route, 200), priceUsd: typeof row.priceUsd === "number" ? row.priceUsd : undefined, provider: "agent402-catalog" };
      })
    : [];
  const result: Agent402DiscoveryResult = {
    offers,
    findTools,
    provenance: {
      baseUrl, routeUrl, findUrl,
      retrievedAt: new Date(nowMs).toISOString(),
      routeStatus, findStatus,
      cacheHit: false, staleFallback: false, warnings,
      rawRouteRows, rawFindResults,
    },
  };
  // Only cache usable results (or empty with warnings? cache to reduce rate-limit pressure).
  if (routeRes?.status === 200 || cached) {
    if (routeRes?.status === 200) cache.set(key, { at: nowMs, value: result });
    else if (cached && !result.offers.length) {
      return { ...cached.value, provenance: { ...cached.value.provenance, cacheHit: true, staleFallback: true, warnings: [...cached.value.provenance.warnings, ...warnings, "Served stale cached Agent402 discovery"] } };
    }
  }
  if (!result.offers.length && cached && routeRes?.status !== 200) {
    return { ...cached.value, provenance: { ...cached.value.provenance, cacheHit: true, staleFallback: true, warnings: [...cached.value.provenance.warnings, ...warnings, "Served stale cached Agent402 discovery"] } };
  }
  return result;
}
