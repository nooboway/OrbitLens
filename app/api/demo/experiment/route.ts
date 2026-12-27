import { runCollectiveDemo, DEMO_WORKLOADS, type DemoWorkloadId, type DemoScenario } from "../../../orbit-lib/collective-demo.ts";
import { buildExperimentStream, type StressScenarioId } from "../../../orbit-lib/experiment-stream.ts";
import { FixedWindowRateLimiter } from "../../../orbit-lib/rate-limit.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const limiter = new FixedWindowRateLimiter(5000);
const NO_STORE = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };

export async function GET() {
  return Response.json({
    workloads: Object.values(DEMO_WORKLOADS).map((w) => ({ id: w.id, title: w.title, problem: w.problem, suppliers: w.suppliers.map((s) => ({ supplierId: s.supplierId, name: s.name, priceMicros: s.priceMicros, listedAs: s.source })) })),
    agentOptions: [1, 5, 10, 25, 50, 100],
    scenarios: ["honest", "untrusted", "sybil", "stale", "degrading"],
    mode: "simulation",
    note: "Synthetic deterministic experiment using the real Orbit decision engine; no external market data, no payments, no secrets.",
  }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "anonymous").split(",")[0].trim().slice(0, 80);
  const rl = limiter.check([{ key: `demo:${ip}`, rule: { limit: 60, windowMs: 60_000 } }]);
  if (!rl.allowed) return Response.json({ error: "Demo rate limit exceeded; try again shortly." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSeconds ?? 1) } });
  let body: Record<string, unknown>;
  try { const parsed = await req.json(); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error("bad"); body = parsed as Record<string, unknown>; } catch { return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE }); }
  const workload = String(body.workload ?? "weather") as DemoWorkloadId;
  if (!(workload in DEMO_WORKLOADS)) return Response.json({ error: "Unknown workload" }, { status: 400, headers: NO_STORE });
  const agents = Number(body.agents ?? 10);
  if (!Number.isFinite(agents) || agents < 1 || agents > 100) return Response.json({ error: "agents must be 1..100" }, { status: 400, headers: NO_STORE });
  const scenario = String(body.scenario ?? "honest") as DemoScenario;
  if (!["honest", "untrusted", "sybil", "stale", "degrading"].includes(scenario)) return Response.json({ error: "Unknown scenario" }, { status: 400, headers: NO_STORE });
  const maxAgeSeconds = body.maxAgeSeconds == null ? 3600 : Number(body.maxAgeSeconds);
  if (!Number.isFinite(maxAgeSeconds) || maxAgeSeconds < 60 || maxAgeSeconds > 86400) return Response.json({ error: "maxAgeSeconds must be 60..86400" }, { status: 400, headers: NO_STORE });
  const scenarioIdRaw = typeof body.scenarioId === "string" ? body.scenarioId : null;
  const validStress: StressScenarioId[] = [
    "unreliable_supplier",
    "reputation_manipulation",
    "expired_intelligence",
    "tampered_evidence",
    "revoked_attestation",
    "reliable_cheapest",
  ];
  const scenarioId = scenarioIdRaw && validStress.includes(scenarioIdRaw as StressScenarioId) ? (scenarioIdRaw as StressScenarioId) : undefined;
  try {
    if (body.includeStream === true || scenarioId) {
      const stream = buildExperimentStream({
        scenarioId,
        workload: body.workload ? workload : undefined,
        agents,
        includeShared: body.includeShared !== undefined ? body.includeShared !== false : undefined,
        maxAgeSeconds,
        simulateDuplicate: body.simulateDuplicate === true,
        scenarioOverride: body.scenario ? scenario : undefined,
      });
      return Response.json({ ...stream.benchmark, stream }, { headers: NO_STORE });
    }
    const result = runCollectiveDemo({ workload, agents, scenario, includeShared: body.includeShared !== false, simulateDuplicate: body.simulateDuplicate === true, maxAgeSeconds });
    return Response.json(result, { headers: NO_STORE });
  } catch {
    return Response.json({ error: "Demo simulation failed" }, { status: 500, headers: NO_STORE });
  }
}
