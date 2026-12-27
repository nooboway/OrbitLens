import { verifyEvidenceCommitment } from "../../../orbit-lib/soroban-registry.ts";
import { FixedWindowRateLimiter } from "../../../orbit-lib/rate-limit.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const limiter = new FixedWindowRateLimiter(2000);
const NO_STORE = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };

export async function GET(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "anonymous").split(",")[0].trim().slice(0, 80);
  const rl = limiter.check([{ key: `soroban-verify:${ip}`, rule: { limit: 30, windowMs: 60_000 } }]);
  if (!rl.allowed) {
    return Response.json({ error: "Rate limit exceeded; retry shortly." }, { status: 429, headers: NO_STORE });
  }
  const url = new URL(req.url);
  const contractId = (url.searchParams.get("contractId") ?? "").trim();
  const commitment = (url.searchParams.get("commitment") ?? "").trim().toLowerCase();
  if (!/^C[A-Z2-7]{55}$/.test(contractId)) {
    return Response.json({ error: "Invalid Soroban contractId" }, { status: 400, headers: NO_STORE });
  }
  if (!/^[0-9a-f]{64}$/.test(commitment)) {
    return Response.json({ error: "commitment must be 64 hex characters" }, { status: 400, headers: NO_STORE });
  }
  try {
    const status = await verifyEvidenceCommitment({ contractId, commitmentHex: commitment });
    return Response.json({ verified: status.exists && status.active, status }, { headers: NO_STORE });
  } catch (e) {
    return Response.json(
      { error: "Stellar Testnet Soroban RPC temporarily unavailable", detail: String((e as Error).message) },
      { status: 503, headers: NO_STORE },
    );
  }
}
