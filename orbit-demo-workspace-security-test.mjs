// Targeted security & isolation tests for the public demonstration procurement workspace.
// Covers: cross-session isolation, separation of duties, approval token single-use,
// budget ceilings, expired session cleanup, operation exhaustion, and Agent B reuse.

import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanupExpiredDemoSessions,
  createDemoWorkspaceSession,
  demoApproveOrder,
  demoCreateOrder,
  demoCreateRequisition,
  demoDecideRequisition,
  demoExecuteOrder,
  demoTestAgentBReuse,
  DEMO_MAX_OPS_PER_SESSION,
  DEMO_SESSION_TTL_MS,
} from "./app/orbit-lib/demo-workspace.ts";

test("Cross-session isolation blocks Session B from accessing Session A requisitions or credentials", () => {
  const sA = createDemoWorkspaceSession();
  const sB = createDemoWorkspaceSession();
  const reqA = demoCreateRequisition({ sessionId: sA.sessionId, sessionSecret: sA.sessionSecret });

  // Wrong secret rejected (403)
  assert.throws(
    () => demoDecideRequisition({ sessionId: sA.sessionId, sessionSecret: sB.sessionSecret, requisitionId: reqA.requisition.id, useSharedEvidence: true }),
    /Invalid demonstration session credential/,
  );

  // Session B cannot see Session A's requisition (404)
  assert.throws(
    () => demoDecideRequisition({ sessionId: sB.sessionId, sessionSecret: sB.sessionSecret, requisitionId: reqA.requisition.id, useSharedEvidence: true }),
    /Requisition not found/,
  );
});

test("Full operational lifecycle enforces requester/approver separation, single-use token, real validator, and Agent B reuse", () => {
  const s = createDemoWorkspaceSession();
  const { requisition } = demoCreateRequisition({
    sessionId: s.sessionId,
    sessionSecret: s.sessionSecret,
    budgetUsd: "0.01",
    approvalThresholdUsd: "0.001",
  });

  // Cold start abstains
  const cold = demoDecideRequisition({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, requisitionId: requisition.id, useSharedEvidence: false });
  assert.equal(cold.decision.status, "INSUFFICIENT_EVIDENCE");

  // With shared recorded evidence -> recommends northstar-forecast
  const shared = demoDecideRequisition({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, requisitionId: requisition.id, useSharedEvidence: true });
  assert.equal(shared.decision.status, "RECOMMENDED");
  assert.equal(shared.decision.recommendedOfferId, "offer-northstar-reliable");

  // Create order -> pending_approval (exceeds $0.001 threshold)
  const { order } = demoCreateOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, requisitionId: requisition.id, offerId: "offer-northstar-reliable" });
  assert.equal(order.status, "pending_approval");

  // Requester cannot self-approve
  assert.throws(
    () => demoApproveOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, orderId: order.id, actorRole: "requester" }),
    /Separation of duties/,
  );

  // Separate approver issues single-use token
  const approved = demoApproveOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, orderId: order.id, actorRole: "approver" });
  assert.equal(approved.order.status, "authorized");
  assert.ok(approved.approvalToken.length > 20);

  // Wrong approval token rejected
  assert.throws(
    () => demoExecuteOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, orderId: order.id, approvalToken: "wrong-token" }),
    /Valid single-use approval token required/,
  );

  // Execute with valid token runs real server-side validator
  const executed = demoExecuteOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, orderId: order.id, approvalToken: approved.approvalToken });
  assert.equal(executed.outcome.acceptance, "acceptable");
  assert.equal(executed.outcome.executionMode, "RECORDED_TESTNET_EVIDENCE_REPLAY");

  // Replay of executed order fails closed
  assert.throws(
    () => demoExecuteOrder({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, orderId: order.id, approvalToken: approved.approvalToken }),
    /Order must be authorized/,
  );

  // Peer Agent B cross-org reuse
  const peerB = demoTestAgentBReuse({ sessionId: s.sessionId, sessionSecret: s.sessionSecret });
  assert.equal(peerB.agentBWithoutShared.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(peerB.agentBWithShared.status, "RECOMMENDED");
  assert.equal(peerB.agentBWithShared.recommendedOfferId, "offer-northstar-reliable");
});

test("Budget ceiling, operation exhaustion, and TTL expiry cleanup are enforced", () => {
  const t0 = Date.now();
  const s = createDemoWorkspaceSession(t0);

  // Over-cap budget rejected
  assert.throws(
    () => demoCreateRequisition({ sessionId: s.sessionId, sessionSecret: s.sessionSecret, budgetUsd: "1.00" }),
    /between \$0\.0001 and \$0\.05/,
  );

  // Exhaust max operations
  for (let i = 0; i < DEMO_MAX_OPS_PER_SESSION - 1; i++) {
    demoTestAgentBReuse({ sessionId: s.sessionId, sessionSecret: s.sessionSecret });
  }
  assert.throws(
    () => demoTestAgentBReuse({ sessionId: s.sessionId, sessionSecret: s.sessionSecret }),
    /operation limit reached/,
  );

  // Expired session evicted
  const evicted = cleanupExpiredDemoSessions(t0 + DEMO_SESSION_TTL_MS + 1000);
  assert.ok(evicted >= 1);
});
