"use client";
import { useState } from "react";
import { OrbitNav } from "./orbit-nav";
import "./orbit.css";

type Json = Record<string, unknown>;

type SessionInfo = {
  sessionId: string;
  sessionSecret: string;
  orgId: string;
  expiresAt: string;
  sorobanContractId: string;
  recordedSharedObservations: number;
};

const money = (micros: unknown) => {
  if (micros == null) return "—";
  try {
    const v = BigInt(String(micros));
    const w = v / 1_000_000n;
    const f = (v % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
    return `$${w}${f ? `.${f}` : ""}`;
  } catch {
    return String(micros);
  }
};

export function DemoWorkspaceSession({ onExit }: { onExit: () => void }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [taskText, setTaskText] = useState("Get current weather conditions for Austin, Texas");
  const [budgetUsd, setBudgetUsd] = useState("0.01");
  const [approvalThresholdUsd, setApprovalThresholdUsd] = useState("0.001");
  const [useShared, setUseShared] = useState(true);

  const [requisition, setRequisition] = useState<Json | null>(null);
  const [decisionResp, setDecisionResp] = useState<Json | null>(null);
  const [order, setOrder] = useState<Json | null>(null);
  const [approvalToken, setApprovalToken] = useState("");
  const [outcome, setOutcome] = useState<Json | null>(null);
  const [sorobanResp, setSorobanResp] = useState<Json | null>(null);
  const [agentBResp, setAgentBResp] = useState<Json | null>(null);

  async function callApi(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/demo/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as Json;
      if (!res.ok) throw new Error(String(json.error || `Request failed (${res.status})`));
      return json;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function startSession() {
    const res = await callApi({ action: "start" });
    if (res) {
      setSession(res as unknown as SessionInfo);
      setRequisition(null);
      setDecisionResp(null);
      setOrder(null);
      setApprovalToken("");
      setOutcome(null);
      setSorobanResp(null);
      setAgentBResp(null);
      setNotice(`Isolated 15-minute demonstration session started for ${String(res.orgId)}. No wallet, credentials, or production DB touched.`);
    }
  }

  async function createReq(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    const res = await callApi({
      action: "create_requisition",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      taskText,
      budgetUsd,
      approvalThresholdUsd,
    });
    if (res) {
      setRequisition(res);
      setDecisionResp(null);
      setOrder(null);
      setOutcome(null);
      setNotice("Requisition created with frozen weather-json-v1 acceptance criteria.");
    }
  }

  async function runDecide(sharedFlag: boolean) {
    if (!session || !requisition) return;
    const reqObj = requisition.requisition as Json;
    setUseShared(sharedFlag);
    const res = await callApi({
      action: "decide",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      requisitionId: String(reqObj.id),
      useSharedEvidence: sharedFlag,
    });
    if (res) {
      setDecisionResp(res);
      setOrder(null);
      setOutcome(null);
      const dec = res.decision as Json;
      setNotice(`Decision produced (${sharedFlag ? "with Orbit shared evidence" : "cold start, no shared evidence"}): ${String(dec.status)}`);
    }
  }

  async function createOrder(offerId: string) {
    if (!session || !requisition) return;
    const reqObj = requisition.requisition as Json;
    const res = await callApi({
      action: "create_order",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      requisitionId: String(reqObj.id),
      offerId,
    });
    if (res) {
      setOrder(res.order as Json);
      setApprovalToken("");
      setOutcome(null);
      setNotice(`Purchase order created (status: ${String((res.order as Json).status)}).`);
    }
  }

  async function approveOrder(role: "requester" | "approver") {
    if (!session || !order) return;
    const res = await callApi({
      action: "approve_order",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      orderId: String(order.id),
      actorRole: role,
    });
    if (res) {
      setOrder(res.order as Json);
      setApprovalToken(String(res.approvalToken ?? ""));
      setNotice("Separate approver authorized the purchase order and issued a single-use scoped token.");
    }
  }

  async function executeOrder() {
    if (!session || !order) return;
    const res = await callApi({
      action: "execute_order",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      orderId: String(order.id),
      approvalToken: approvalToken || undefined,
    });
    if (res) {
      setOrder(res.order as Json);
      setOutcome(res.outcome as Json);
      setNotice("Order executed through Orbit's deterministic server-side validator against recorded Stellar Testnet evidence.");
    }
  }

  async function verifySoroban(commitmentHex: string) {
    if (!session) return;
    const res = await callApi({
      action: "verify_soroban",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
      commitmentHex,
    });
    if (res) {
      setSorobanResp(res);
    }
  }

  async function testAgentB() {
    if (!session) return;
    const res = await callApi({
      action: "test_agent_b",
      sessionId: session.sessionId,
      sessionSecret: session.sessionSecret,
    });
    if (res) setAgentBResp(res);
  }

  const decision = (decisionResp?.decision as Json | undefined) ?? null;
  const candidates = (decision?.candidates as Json[] | undefined) ?? [];
  const recSettlement = (outcome?.recordedSettlement as Json | undefined) ?? null;

  return (
    <div className="orbit-site orbit-app">
      <OrbitNav current="workspace" />
      <main>
        <div className="o-wrap" style={{ maxWidth: 980 }}>
          <div className="o-page-head">
            <div>
              <h1>Operational procurement workspace (Public Demo)</h1>
              <p>
                Exercise Orbit&apos;s real decision engine, frozen server-side validator, approval separation of duties, and live Soroban Testnet verification in a short-lived isolated session.
              </p>
            </div>
            <div className="o-actions-row" style={{ marginTop: 0 }}>
              <span className="o-tag warn">Isolated 15m session · $0 spend</span>
              <button type="button" className="o-btn secondary small" onClick={onExit}>
                Switch to operator token mode
              </button>
            </div>
          </div>

          {error && <div className="o-alert bad" role="alert">{error}</div>}
          {notice && <div className="o-alert good" role="status">{notice}</div>}

          {!session ? (
            <div className="o-panel">
              <h2>Start an isolated demonstration session</h2>
              <p>
                Creates a short-lived, isolated sandbox organization pre-loaded with Orbit&apos;s controlled Stellar Testnet offers and recorded verified observations. Enforces strict guardrails: no mainnet access, no arbitrary supplier endpoints, no admin permissions, and zero contamination of authoritative databases.
              </p>
              <button type="button" className="o-btn" disabled={busy} onClick={() => void startSession()}>
                {busy ? "Starting session…" : "Start demonstration session"}
              </button>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 16 }}>
              {/* Step 1: Create Requisition */}
              <section className="o-panel">
                <h2>Step 1: Create purchasing requisition</h2>
                <p className="small muted">Freezes capability <code>weather.current</code> and server-side validator <code>weather-json-v1</code> before supplier selection.</p>
                <form className="o-form-grid" onSubmit={createReq}>
                  <label className="wide">
                    Task specification
                    <input className="o-input" value={taskText} onChange={(e) => setTaskText(e.target.value)} required />
                  </label>
                  <label>
                    Budget ceiling (synthetic USD, max $0.05)
                    <input className="o-input" value={budgetUsd} onChange={(e) => setBudgetUsd(e.target.value)} required />
                  </label>
                  <label>
                    Approval threshold (orders above require separate approver)
                    <input className="o-input" value={approvalThresholdUsd} onChange={(e) => setApprovalThresholdUsd(e.target.value)} required />
                  </label>
                  <div className="wide">
                    <button type="submit" className="o-btn" disabled={busy}>
                      {requisition ? "Recreate requisition" : "Create requisition"}
                    </button>
                  </div>
                </form>
              </section>

              {/* Step 2: Compare Offers & Produce Decision */}
              {requisition && (
                <section className="o-panel">
                  <h2>Step 2: Evaluate suppliers and produce procurement decision</h2>
                  <p className="small muted">
                    Compare how the real Orbit decision engine behaves on cold start (no shared evidence) versus with {session.recordedSharedObservations} recorded verified Stellar Testnet observations.
                  </p>
                  <div className="o-actions-row">
                    <button type="button" className="o-btn secondary" disabled={busy} onClick={() => void runDecide(false)}>
                      Decide without shared evidence (cold start)
                    </button>
                    <button type="button" className="o-btn" disabled={busy} onClick={() => void runDecide(true)}>
                      Decide with Orbit shared evidence
                    </button>
                  </div>

                  {decision && (
                    <div style={{ marginTop: 14 }}>
                      <div className="o-alert" style={{ marginBottom: 10 }}>
                        <strong>Decision outcome ({useShared ? "shared evidence ON" : "cold start"}):</strong>{" "}
                        <span className={`o-tag ${decision.status === "RECOMMENDED" ? "good" : "warn"}`}>{String(decision.status)}</span>{" "}
                        {String(decision.summary)}
                      </div>
                      <div className="o-table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Supplier</th>
                              <th>Protocol</th>
                              <th>Listed price</th>
                              <th>Evidence state</th>
                              <th>Cost / acceptable</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {candidates.map((c) => {
                              const perf = c.performance as Json;
                              return (
                                <tr key={String(c.offerId)}>
                                  <td><strong>{String(c.supplierName)}</strong></td>
                                  <td>{String(c.protocol).toUpperCase()}</td>
                                  <td className="num">{money(c.attemptCostMicros)}</td>
                                  <td>
                                    <span className={`o-tag ${perf.state === "PROVEN" ? "good" : "warn"}`}>{String(perf.state)}</span>
                                    <div className="small muted">{String(perf.nAcceptable)} acceptable / {String(perf.nInvalid)} invalid</div>
                                  </td>
                                  <td className="num">{perf.expectedCostPerAcceptableMicros ? money(perf.expectedCostPerAcceptableMicros) : "—"}</td>
                                  <td>
                                    <button type="button" className="o-btn small" disabled={busy} onClick={() => void createOrder(String(c.offerId))}>
                                      Create order
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Step 3: Policy Approval & Execution */}
              {order && (
                <section className="o-panel">
                  <h2>Step 3: Apply approval policy and validate delivery</h2>
                  <dl className="o-kv" style={{ marginBottom: 12 }}>
                    <dt>Order ID</dt><dd><code>{String(order.id)}</code></dd>
                    <dt>Supplier</dt><dd>{String(order.supplierName)} ({String(order.protocol).toUpperCase()})</dd>
                    <dt>Status</dt><dd><span className="o-tag">{String(order.status)}</span></dd>
                    <dt>Approval required</dt><dd>{order.approvalRequired ? "Yes (exceeds policy threshold or non-recommended)" : "No"}</dd>
                  </dl>

                  {order.status === "pending_approval" && (
                    <div className="o-actions-row">
                      <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => void approveOrder("requester")}>
                        Test self-approval (blocked 403)
                      </button>
                      <button type="button" className="o-btn" disabled={busy} onClick={() => void approveOrder("approver")}>
                        Approve as separate approver
                      </button>
                    </div>
                  )}

                  {order.status === "authorized" && (
                    <div className="o-actions-row">
                      <button type="button" className="o-btn" disabled={busy} onClick={() => void executeOrder()}>
                        Run server-side validation against recorded Testnet execution
                      </button>
                    </div>
                  )}

                  {outcome && (
                    <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                      <div className={`o-alert ${outcome.acceptance === "acceptable" ? "good" : "bad"}`} style={{ margin: 0 }}>
                        <strong>Validation verdict: {String(outcome.acceptance).toUpperCase()}</strong> — {String(outcome.disclosure)}
                      </div>
                      {recSettlement && (
                        <dl className="o-kv">
                          <dt>Recorded Testnet Tx</dt>
                          <dd>
                            <code>{String(recSettlement.txHash)}</code>{" "}
                            <a href={String(recSettlement.explorerUrl)} target="_blank" rel="noreferrer">Stellar Expert</a>
                          </dd>
                          <dt>Ledger &amp; native amount</dt>
                          <dd>Ledger {String(recSettlement.ledger)} ({String(recSettlement.nativeAmount)})</dd>
                          <dt>Evidence commitment</dt>
                          <dd><code>{String(recSettlement.evidenceDigest)}</code></dd>
                        </dl>
                      )}
                      {Boolean(recSettlement?.evidenceDigest) && (
                        <div className="o-actions-row">
                          <button type="button" className="o-btn small" disabled={busy} onClick={() => void verifySoroban(String(recSettlement?.evidenceDigest ?? ""))}>
                            Verify commitment live on Soroban Testnet
                          </button>
                          <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => void testAgentB()}>
                            Test cross-org Agent B reuse
                          </button>
                        </div>
                      )}
                      {sorobanResp && (
                        <div className={`o-alert ${sorobanResp.verified ? "good" : "warn"}`} style={{ margin: 0 }}>
                          <strong>Live Soroban RPC ({session.sorobanContractId.slice(0, 12)}…):</strong>{" "}
                          state={String((sorobanResp.status as Json)?.state)}, exists={String((sorobanResp.status as Json)?.exists)}, active={String((sorobanResp.status as Json)?.active)}, ledger={String((sorobanResp.status as Json)?.ledgerSequence)}
                        </div>
                      )}
                      {agentBResp && (
                        <div className="o-alert good" style={{ margin: 0 }}>
                          <strong>Agent B (peer organization) decision:</strong> Without shared evidence → <code>{String((agentBResp.agentBWithoutShared as Json)?.status)}</code>; With shared evidence ({String(agentBResp.sharedObservationsCount)} observations) → <code>{String((agentBResp.agentBWithShared as Json)?.status)}</code> ({String((agentBResp.agentBWithShared as Json)?.recommendedOfferId)}).
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
