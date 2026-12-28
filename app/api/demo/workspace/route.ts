import {
  createDemoWorkspaceSession,
  demoApproveOrder,
  demoCreateOrder,
  demoCreateRequisition,
  demoDecideRequisition,
  demoExecuteOrder,
  demoTestAgentBReuse,
  demoVerifyCommitmentLive,
} from "../../../orbit-lib/demo-workspace.ts";
import { FixedWindowRateLimiter } from "../../../orbit-lib/rate-limit.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const limiter = new FixedWindowRateLimiter(3000);
const NO_STORE = { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "anonymous").split(",")[0].trim().slice(0, 80);
  const rl = limiter.check([{ key: `demo-ws:${ip}`, rule: { limit: 60, windowMs: 60_000 } }]);
  if (!rl.allowed) {
    return Response.json({ error: "Demonstration workspace rate limit exceeded; retry shortly." }, { status: 429, headers: NO_STORE });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE });
  }

  const action = String(body.action ?? "");
  const sessionId = String(body.sessionId ?? "");
  const sessionSecret = String(body.sessionSecret ?? "");

  try {
    switch (action) {
      case "start":
        return Response.json(createDemoWorkspaceSession(), { status: 201, headers: NO_STORE });
      case "create_requisition":
        return Response.json(
          demoCreateRequisition({
            sessionId,
            sessionSecret,
            taskText: typeof body.taskText === "string" ? body.taskText : undefined,
            budgetUsd: typeof body.budgetUsd === "string" ? body.budgetUsd : undefined,
            approvalThresholdUsd: typeof body.approvalThresholdUsd === "string" ? body.approvalThresholdUsd : undefined,
            allowExploration: body.allowExploration === true,
          }),
          { status: 201, headers: NO_STORE },
        );
      case "decide":
        return Response.json(
          demoDecideRequisition({
            sessionId,
            sessionSecret,
            requisitionId: String(body.requisitionId ?? ""),
            useSharedEvidence: body.useSharedEvidence !== false,
          }),
          { headers: NO_STORE },
        );
      case "create_order":
        return Response.json(
          demoCreateOrder({
            sessionId,
            sessionSecret,
            requisitionId: String(body.requisitionId ?? ""),
            offerId: String(body.offerId ?? ""),
          }),
          { status: 201, headers: NO_STORE },
        );
      case "approve_order":
        return Response.json(
          demoApproveOrder({
            sessionId,
            sessionSecret,
            orderId: String(body.orderId ?? ""),
            actorRole: body.actorRole === "approver" ? "approver" : "requester",
          }),
          { headers: NO_STORE },
        );
      case "execute_order":
        return Response.json(
          demoExecuteOrder({
            sessionId,
            sessionSecret,
            orderId: String(body.orderId ?? ""),
            approvalToken: typeof body.approvalToken === "string" ? body.approvalToken : undefined,
          }),
          { headers: NO_STORE },
        );
      case "verify_soroban":
        return Response.json(
          await demoVerifyCommitmentLive({
            sessionId,
            sessionSecret,
            commitmentHex: String(body.commitmentHex ?? ""),
          }),
          { headers: NO_STORE },
        );
      case "test_agent_b":
        return Response.json(demoTestAgentBReuse({ sessionId, sessionSecret }), { headers: NO_STORE });
      default:
        return Response.json({ error: "Unknown workspace demo action" }, { status: 400, headers: NO_STORE });
    }
  } catch (e) {
    const err = e as Error & { status?: number };
    return Response.json({ error: err.message || "Workspace demo error" }, { status: err.status ?? 400, headers: NO_STORE });
  }
}
