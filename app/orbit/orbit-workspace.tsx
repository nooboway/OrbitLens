"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { DemoWorkspaceSession } from "./demo-workspace-client";
import "./orbit.css";

type Actor = { id: string; orgId: string; actor: string; role: string };
type Json = Record<string, unknown>;
const AREAS = [
  ["overview", "Overview"],
  ["requests", "Requests and sourcing"],
  ["suppliers", "Suppliers and performance"],
  ["orders", "Orders and evidence"],
  ["policies", "Policies and savings"],
] as const;
type Area = (typeof AREAS)[number][0];

function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.6">
      <circle cx="22" cy="22" r="13" />
      <ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-35 22 22)" />
      <circle cx="22" cy="22" r="3" fill="currentColor" />
    </svg>
  );
}
const money = (micros: unknown) => {
  if (micros == null) return "—";
  try {
    const v = BigInt(String(micros));
    const whole = v / 1000000n;
    const frac = (v % 1000000n).toString().padStart(6, "0").replace(/0+$/, "");
    return `$${whole}${frac ? "." + frac : ""}`;
  } catch { return String(micros); }
};
const isDiscovery = (v: unknown): v is { retrievedAt?: string; cacheHit?: boolean; staleFallback?: boolean; routeStatus?: number | null; findStatus?: number | null; warnings?: string[] } => !!v && typeof v === "object";
const statusTone = (s: string) =>
  ["accepted", "RECOMMENDED", "PROVEN", "SERVER_VALIDATED", "ok"].includes(s) ? "good"
    : ["rejected", "failed", "NO_ELIGIBLE_OFFER", "NO_ACCEPTABLE_EVIDENCE", "UNVERIFIED", "bad"].includes(s) ? "bad"
      : "warn";

export default function OrbitWorkspace() {
  const [demoMode, setDemoMode] = useState(false);
  const [token, setToken] = useState("");
  const [connectedToken, setConnectedToken] = useState("");
  const [actor, setActor] = useState<Actor | null>(null);
  const [area, setArea] = useState<Area>("overview");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<Json | null>(null);
  const [requisitions, setRequisitions] = useState<Json[]>([]);
  const [suppliers, setSuppliers] = useState<Json[]>([]);
  const [orders, setOrders] = useState<Json[]>([]);
  const [savings, setSavings] = useState<Json[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Json | null>(null);
  const [selectedRequisition, setSelectedRequisition] = useState<Json | null>(null);
  const [notice, setNotice] = useState("");
  const [discover, setDiscover] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);

  const api = useCallback(async (path: string, init: RequestInit = {}, tok = connectedToken) => {
    if (!tok) throw Error("Not connected");
    const res = await fetch("/api/procurement" + path, {
      ...init,
      headers: { "content-type": "application/json", authorization: "Bearer " + tok, ...(init.headers ?? {}) },
      cache: "no-store",
    });
    const text = await res.text();
    let json: Json | null = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw Error((json?.error as string) || `Request failed (${res.status})`);
    return json as Json;
  }, [connectedToken]);

  const refresh = useCallback(async (tok = connectedToken) => {
    if (!tok) return;
    try {
      const [who, ov, reqs, perf, ords, sav] = await Promise.all([
        api("/whoami", {}, tok), api("/overview", {}, tok), api("/requisitions", {}, tok),
        api("/suppliers", {}, tok), api("/orders", {}, tok), api("/savings", {}, tok),
      ]);
      setActor(who.actor as Actor);
      setOverview(ov);
      setRequisitions((reqs.requisitions as Json[]) ?? []);
      setSuppliers((perf.performance as Json[]) ?? []);
      setOrders((ords.orders as Json[]) ?? []);
      setSavings((sav.savings as Json[]) ?? []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load workspace");
    }
  }, [api, connectedToken]);

  useEffect(() => {
    if (connectedToken) void refresh(connectedToken);
  }, [connectedToken, refresh]);

  async function connect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tok = token.trim();
    if (!tok) return;
    setBusy(true);
    setError("");
    try {
      const who = await api("/whoami", {}, tok);
      setActor(who.actor as Actor);
      setConnectedToken(tok);
      setToken("");
      setNotice("Connected. The token is kept in memory only for this browser tab.");
      void refresh(tok);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally { setBusy(false); }
  }

  async function createRequisition(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const fields = {
      capabilityId: String(form.get("capabilityId") ?? "").trim(),
      taskText: String(form.get("taskText") ?? "").trim(),
      budgetUsd: String(form.get("budgetUsd") ?? "").trim(),
      maxAttempts: Number(form.get("maxAttempts") ?? 2),
      validatorId: String(form.get("validatorId") ?? "").trim(),
      requiredFields: String(form.get("requiredFields") ?? "temperature,unit").split(",").map((s) => s.trim()).filter(Boolean),
      maxLatencyMs: Number(form.get("maxLatencyMs") ?? 15000),
      approvalThresholdUsd: String(form.get("approvalThresholdUsd") ?? "0.01").trim(),
      allowedNetworks: String(form.get("allowedNetworks") ?? "stellar:testnet").split(",").map((s) => s.trim()).filter(Boolean),
      allowedProtocols: String(form.get("allowedProtocols") ?? "x402,mpp").split(",").map((s) => s.trim()).filter(Boolean),
      allowExploration: form.get("allowExploration") === "on",
      explorationCapUsd: String(form.get("explorationCapUsd") ?? "0.003").trim(),
      dailyBudgetUsd: String(form.get("dailyBudgetUsd") ?? "0.02").trim(),
      maxPerPurchaseUsd: String(form.get("maxPerPurchaseUsd") ?? "0.01").trim(),
      dailySupplierBudgetUsd: String(form.get("dailySupplierBudgetUsd") ?? "0.02").trim(),
    };
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await api("/requisitions", {
        method: "POST",
        body: JSON.stringify({
          capabilityId: fields.capabilityId,
          taskSpec: { text: fields.taskText, input: {} },
          acceptanceCriteria: {
            validatorId: fields.validatorId, criteriaVersion: 1,
            description: "Server-executed delivery validation defined before purchase authorization",
            requiredFields: fields.requiredFields,
            ...(Number.isFinite(fields.maxLatencyMs) && fields.maxLatencyMs > 0 ? { maxLatencyMs: fields.maxLatencyMs } : {}),
          },
          budgetUsd: fields.budgetUsd,
          maxAttempts: fields.maxAttempts,
          policy: {
            minEvidence: 5,
            allowedNetworks: fields.allowedNetworks,
            allowedProtocols: fields.allowedProtocols,
            approvalThresholdUsd: fields.approvalThresholdUsd,
            maxAttempts: fields.maxAttempts,
            allowExploration: fields.allowExploration,
            explorationCapUsd: fields.explorationCapUsd,
            dailyBudgetUsd: fields.dailyBudgetUsd,
            maxPerPurchaseUsd: fields.maxPerPurchaseUsd,
            dailySupplierBudgetUsd: fields.dailySupplierBudgetUsd,
          },
        }),
      });
      const r = res.requisition as Json;
      const saved = await api(`/requisitions/${String(r.id)}`);
      setSelectedRequisition(saved.requisition as Json);
      setNotice("Purchase requisition created. Discover offers to see eligibility and a recommendation.");
      void refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create requisition"); }
    finally { setBusy(false); }
  }

  async function decide(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await api(`/requisitions/${id}/decide`, { method: "POST", body: JSON.stringify({ discoverAgent402: discover }) });
      setSelectedRequisition((prev) => ({ ...(prev ?? {}), ...(res as Json), id }));
      const d = res.decision as Json;
      setNotice(`Decision ${String(d?.id ?? "")}: ${String(d?.summary ?? "")}`);
      void refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Decision failed"); }
    finally { setBusy(false); }
  }

  async function openRequisition(id: string) {
    setError("");
    try {
      const res = await api(`/requisitions/${id}`);
      setSelectedRequisition(res.requisition as Json);
      setArea("requests");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to open requisition"); }
  }

  async function createOrder(reqId: string, offerId: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await api(`/requisitions/${reqId}/orders`, { method: "POST", body: JSON.stringify({ offerId }) });
      const order = res.order as Json;
      setNotice(res.approvalRequired ? "Purchase order created and awaiting approver authorization." : "Purchase order authorized.");
      void refresh();
      setArea("orders");
      void openOrder(String(order.id));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create order"); }
    finally { setBusy(false); }
  }

  async function openOrder(id: string) {
    try {
      const res = await api(`/orders/${id}`);
      setSelectedOrder(res);
      setArea("orders");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to open order"); }
  }

  async function approveOrder(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await api(`/orders/${id}/approve`, { method: "POST", body: "{}" });
      setNotice(`Order authorized. Approval token (expires ${String(res.expiresAt)}): ${String(res.approvalToken)}. Provide it to the executing agent with the execute request; it is shown once.`);
      void refresh();
      void openOrder(id);
    } catch (err) { setError(err instanceof Error ? err.message : "Approval failed"); }
    finally { setBusy(false); }
  }

  if (demoMode && !connectedToken) {
    return <DemoWorkspaceSession onExit={() => setDemoMode(false)} />;
  }

  if (!connectedToken) {
    return (
      <div className="orbit-site orbit-app">
        <header className="o-app-header"><div className="o-wrap o-header-inner"><Link href="/" className="o-brand"><Mark /> Orbit</Link><Link href="/" className="o-fine">Back to homepage</Link></div></header>
        <main><div className="o-wrap" style={{ maxWidth: 680 }}>
          <div className="o-page-head"><div><h1>Open the procurement workspace</h1><p>Try the complete operational workflow in a safe 15-minute public demonstration session, or connect with an organization bearer token.</p></div></div>
          <div className="o-panel" style={{ borderColor: "var(--o-accent)" }}>
            <h2>Try procurement workspace (No credentials required)</h2>
            <p className="small muted">Launch a short-lived, isolated demonstration session backed by Orbit&apos;s real decision engine, frozen server-side validator, approval separation of duties, and live Soroban Testnet RPC verification against recorded Stellar Testnet purchases ($0 spend; never touches production data).</p>
            <button type="button" className="o-btn" onClick={() => setDemoMode(true)}>Try procurement workspace</button>
          </div>
          <form className="o-panel o-connect-form" onSubmit={connect}>
            <label>Procurement access token<input className="o-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required placeholder="Provisioned bearer token" /></label>
            <button className="o-btn" type="submit" disabled={busy}>{busy ? "Connecting…" : "Connect"}</button>
          </form>
          {error && <div className="o-alert bad" role="alert">{error}</div>}
          <div className="o-panel"><h2>What the workspace does</h2><p>Create a purchase requisition, discover eligible suppliers, see why Orbit recommends or rejects each offer, authorize a purchase order, and inspect settlement and delivery evidence after execution.</p><p className="small muted">Orbit reports supplier performance only from verified capability-specific outcomes. Suppliers without enough evidence are labelled INSUFFICIENT_EVIDENCE and never receive an invented percentage.</p></div>
        </div></main>
      </div>
    );
  }

  const decision = (selectedRequisition?.decision as Json | undefined) ?? null;
  const candidates = (decision?.candidates as Json[] | undefined) ?? [];
  const baselines = decision?.baselines as Json | undefined;

  return (
    <div className="orbit-site orbit-app">
      <header className="o-app-header">
        <div className="o-wrap o-header-inner">
          <Link href="/" className="o-brand"><Mark /> Orbit</Link>
          <nav className="o-app-nav" aria-label="Procurement sections">
            {AREAS.map(([id, label]) => (
              <button key={id} type="button" aria-current={area === id ? "page" : undefined} onClick={() => setArea(id)}>{label}</button>
            ))}
          </nav>
          <div className="o-connection">
            <span className="o-fine">{actor ? `${actor.actor} · ${actor.orgId} · ${actor.role}` : ""}</span>
            <button type="button" className="o-btn secondary small" onClick={() => { setConnectedToken(""); setActor(null); setSelectedRequisition(null); setSelectedOrder(null); setNotice(""); }}>Switch token</button>
          </div>
        </div>
      </header>
      <main>
        <div className="o-wrap">
          {error && <div className="o-alert bad" role="alert">{error}</div>}
          {notice && <div className="o-alert good" role="status">{notice}</div>}

          {area === "overview" && (
            <>
              <div className="o-page-head"><div><h1>Procurement overview</h1><p>Current requisitions, purchase orders, evidence and realized economics for your organization. Every recommendation is explainable and every performance number is tied to verified outcomes.</p></div>
                <button type="button" className="o-btn secondary" onClick={() => void refresh()} disabled={busy}>Refresh</button>
              </div>
              <div className="o-grid-3">
                <div className="o-panel"><h2>{requisitions.length}</h2><p className="small">Requisitions</p><p className="small muted">Purchase requirements with budgets, acceptance criteria and policy.</p></div>
                <div className="o-panel"><h2>{orders.length}</h2><p className="small">Purchase orders</p><p className="small muted">Authorized orders and their settlement/delivery states.</p></div>
                <div className="o-panel"><h2>{savings.filter((s) => s.claimable === true).length}</h2><p className="small">Realized savings records</p><p className="small muted">Only orders with an observed baseline outcome can claim realized savings.</p></div>
              </div>
              <div className="o-grid-2">
                <section className="o-panel"><h2>Recent requisitions</h2>
                  {(overview?.requisitions as Json[] | undefined)?.length ? (
                    <ul className="o-list">{(overview!.requisitions as Json[]).map((r) => <li key={String(r.id)}><button type="button" className="o-btn secondary small" onClick={() => void openRequisition(String(r.id))}>{String(r.capability_id)}</button> <span className="small muted" style={{ marginLeft: 8 }}>{String(r.status)} · budget {money(r.budget_micro)}</span></li>)}</ul>
                  ) : <div className="o-empty">No purchase requisitions yet. Open Requests and sourcing to define one.</div>}
                </section>
                <section className="o-panel"><h2>Recent purchase orders</h2>
                  {(overview?.orders as Json[] | undefined)?.length ? (
                    <ul className="o-list">{(overview!.orders as Json[]).map((o) => <li key={String(o.id)}><button type="button" className="o-btn secondary small" onClick={() => void openOrder(String(o.id))}>{String(o.id).slice(0, 8)}</button> <span className="o-tag" style={{ marginLeft: 8 }}>{String(o.status)}</span> <span className="small muted" style={{ marginLeft: 8 }}>cap {money(o.authorized_cap_micro)}</span></li>)}</ul>
                  ) : <div className="o-empty">No purchase orders yet. Create a requisition, run a decision, then authorize an eligible offer.</div>}
                </section>
              </div>
            </>
          )}

          {area === "requests" && (
            <>
              <div className="o-page-head"><div><h1>Requests and sourcing</h1><p>Define a purchasing requirement, budget and acceptance criteria. Orbit discovers offers, filters ineligible suppliers and explains its recommendation before anything is authorized or paid.</p></div></div>
              <div className="o-split">
                <section className="o-panel">
                  <h2>New purchase requisition</h2>
                  <form ref={formRef} className="o-form-grid" onSubmit={createRequisition}>
                    <label>Capability<input className="o-input" name="capabilityId" defaultValue="weather.current" required /></label>
                    <label>Acceptance validator<input className="o-input" name="validatorId" defaultValue="weather-json-v1" required /></label>
                    <label className="wide">What should be purchased?<input className="o-input" name="taskText" defaultValue="Get current weather conditions for Austin, Texas" required /></label>
                    <label>Budget (USD)<input className="o-input" name="budgetUsd" type="number" step="0.000001" min="0.000001" defaultValue="0.01" required /></label>
                    <label>Maximum attempts<input className="o-input" name="maxAttempts" type="number" min="1" max="10" defaultValue="2" required /></label>
                    <label>Approval threshold (USD)<input className="o-input" name="approvalThresholdUsd" type="number" step="0.000001" min="0" defaultValue="0.01" required /></label>
                    <label>Daily organization budget (USD)<input className="o-input" name="dailyBudgetUsd" type="number" step="0.000001" min="0.000001" defaultValue="0.02" required /></label>
                    <label>Daily supplier budget (USD)<input className="o-input" name="dailySupplierBudgetUsd" type="number" step="0.000001" min="0.000001" defaultValue="0.02" required /></label>
                    <label>Max per purchase (USD)<input className="o-input" name="maxPerPurchaseUsd" type="number" step="0.000001" min="0.000001" defaultValue="0.01" required /></label>
                    <label>Required response fields (comma separated)<input className="o-input" name="requiredFields" defaultValue="temperature,unit" /></label>
                    <label>Max response latency (ms)<input className="o-input" name="maxLatencyMs" type="number" min="1" defaultValue="15000" /></label>
                    <label>Allowed networks (comma separated)<input className="o-input" name="allowedNetworks" defaultValue="stellar:testnet" required /></label>
                    <label>Allowed protocols (comma separated)<input className="o-input" name="allowedProtocols" defaultValue="x402,mpp" required /></label>
                    <label>Exploration cap (USD)<input className="o-input" name="explorationCapUsd" type="number" step="0.000001" min="0" defaultValue="0.003" /></label>
                    <label style={{ display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" name="allowExploration" /> Allow bounded cold-start exploration</label>
                    <div className="wide o-actions-row"><button className="o-btn" type="submit" disabled={busy}>{busy ? "Creating…" : "Create requisition"}</button><span className="small muted">A requisition alone does not authorize a purchase.</span></div>
                  </form>
                </section>
                <aside className="o-panel">
                  <h2>Existing requisitions</h2>
                  {requisitions.length ? <ul className="o-list">{requisitions.map((r) => <li key={String(r.id)}><button type="button" className="o-btn secondary small" onClick={() => void openRequisition(String(r.id))}>{String(r.capability_id)}</button> <span className="o-tag" style={{ marginLeft: 8 }}>{String(r.status)}</span><div className="small muted" style={{ marginTop: 6 }}>Budget {money(r.budget_micro)} · max attempts {String(r.max_attempts)}</div></li>)}</ul> : <div className="o-empty">No requisitions yet.</div>}
                </aside>
              </div>

              {selectedRequisition && (
                <section className="o-panel" aria-labelledby="decision-title">
                  <div className="o-page-head" style={{ marginBottom: 8 }}>
                    <div><h2 id="decision-title">Decision for {String(selectedRequisition.capability_id)}</h2><p className="small">Requisition {String(selectedRequisition.id)} · status {String(selectedRequisition.status)}</p></div>
                    <div className="o-actions-row" style={{ marginTop: 0 }}>
                      <label style={{ display: "flex", gridAutoFlow: "column", alignItems: "center", gap: 8, color: "var(--o-muted)" }}><input type="checkbox" checked={discover} onChange={(e) => setDiscover(e.target.checked)} /> Include Agent402 public discovery</label>
                      <button type="button" className="o-btn" onClick={() => void decide(String(selectedRequisition.id))} disabled={busy}>{busy ? "Evaluating…" : selectedRequisition.decision ? "Re-run decision" : "Discover offers and recommend"}</button>
                    </div>
                  </div>
                  {!selectedRequisition.decision && <p className="small muted">No decision yet. Run the decision to discover candidates (Agent402 public discovery plus operator-registered offers), filter eligibility and evaluate outcome-adjusted economics.</p>}
                  {decision && (
                    <>
                      <div className="o-alert" style={{ marginTop: 10 }} role="status">
                        <strong>{String(decision.outcome ?? decision.status)}.</strong> {String(decision.summary)}
                        {decision.status === "NO_MEANINGFUL_DIFFERENCE" && <div className="small" style={{ marginTop: 6 }}>The top proven suppliers&apos; cost-per-acceptable intervals overlap, so Orbit does not claim one is conclusively cheaper. Any eligible offer can still be purchased, but it requires explicit approval.</div>}
                        {decision.status === "INSUFFICIENT_EVIDENCE" && <div className="small" style={{ marginTop: 6 }}>No supplier has enough server-validated outcomes for outcome-adjusted ranking. Price-only baselines are shown; only an explicitly authorized exploration policy can select a cold-start supplier.</div>}
                        {decision.status === "NO_ELIGIBLE_OFFER" && <div className="small" style={{ marginTop: 6 }}>Every candidate failed a hard policy constraint (network, protocol, validator, supplier allowlist, price cap or budget). No purchase can be ordered.</div>}
                      </div>
                      <div className="o-chip-row" style={{ marginBottom: 12 }}>
                        <span className="o-tag">Algorithm {String(decision.algorithmVersion)}</span>
                        <span className="o-tag">Decision {String(decision.id).slice(0, 20)}</span>
                        <span className="o-tag">Inputs hash {String(decision.inputsHash).slice(0, 16)}…</span>
                        <span className="o-tag">Authoritative evidence: server-validated outcomes only</span>
                      </div>
                      {isDiscovery(selectedRequisition.discovery) && (
                        <div className="o-alert small" style={{ marginBottom: 12 }}>
                          <strong>Supplier discovery:</strong> {selectedRequisition.discovery.staleFallback ? "STALE CACHED provider data served after an upstream failure" : selectedRequisition.discovery.cacheHit ? "Cached provider data" : "Fresh provider query"} retrieved {String(selectedRequisition.discovery.retrievedAt ?? "unknown")} · route status {String(selectedRequisition.discovery.routeStatus ?? "unavailable")} · find status {String(selectedRequisition.discovery.findStatus ?? "unavailable")}.
                          {(selectedRequisition.discovery.warnings as string[] | undefined)?.length ? <ul className="o-reasons">{(selectedRequisition.discovery.warnings as string[]).map((w) => <li key={w}>{w}</li>)}</ul> : null}
                          {!selectedRequisition.discovery.staleFallback && selectedRequisition.discovery.warnings && (selectedRequisition.discovery.warnings as string[]).length > 0 && <div className="muted">Provider warnings mean external discovery may be incomplete; local operator offers remain eligible.</div>}
                        </div>
                      )}
                      <div className="o-table-wrap">
                        <table>
                          <thead><tr><th>Supplier and offer</th><th>Source / policy check</th><th>Advertised</th><th>Normalized attempt</th><th>Performance evidence</th><th>Expected cost per acceptable outcome</th><th>Recommendation</th></tr></thead>
                          <tbody>
                            {candidates.map((c) => {
                              const perf = (c.performance as Json) ?? {};
                              const pLow = perf.pAcceptableLow as string | null;
                              const pHigh = perf.pAcceptableHigh as string | null;
                              return (
                                <tr key={String(c.offerId)}>
                                  <td><strong>{String(c.supplierName)}</strong><div className="small muted">{String(c.origin)} · {String(c.method)} {String(c.route)}</div><div className="small muted">{String(c.network)} · {String(c.protocol)}</div></td>
                                  <td><span className={`o-tag ${c.eligible ? "good" : "bad"}`}>{c.eligible ? "Eligible" : "Ineligible"}</span><div className="small muted">{String(c.source)}</div>{(c.rejectionReasons as string[] | undefined)?.length ? <ul className="o-reasons">{(c.rejectionReasons as string[]).map((r) => <li key={r}>{r}</li>)}</ul> : null}</td>
                                  <td className="num">{money(c.advertisedPriceMicros)}</td>
                                  <td className="num">{money(c.attemptCostMicros)}</td>
                                  <td>{perf.state === "PROVEN" ? <><span className="o-tag good">PROVEN</span><div className="small">{String(perf.nAcceptable)} acceptable, {String(perf.nInvalid)} invalid, {String(perf.nUnknown)} unknown, {String(perf.nSettlementFailed)} settlement failed</div><div className="small muted">Acceptable probability {pLow}–{pHigh} · completion {String(perf.completionProbability ?? "—")}</div></> : <><span className={`o-tag ${statusTone(String(perf.state))}`}>{String(perf.state)}</span><div className="small muted">{String(perf.nTotal ?? 0)} observations; no performance percentage is assigned.</div></>}</td>
                                  <td className="num">{perf.state === "PROVEN" ? money(perf.expectedCostPerAcceptableMicros) : "—"}</td>
                                  <td>{c.recommended ? <><span className="o-tag good">Recommended{c.recommendationKind === "exploration" ? " (exploration)" : ""}</span><div className="small muted" style={{ marginTop: 4 }}>Rank {String(c.rank)}</div></> : c.eligible ? <span className="o-tag">{c.recommendationKind === "proven" ? `Rank ${String(c.rank)}` : "Eligible, not recommended"}</span> : <span className="o-tag bad">Rejected</span>}{Boolean(c.eligible) && <div className="o-actions-row"><button type="button" className="o-btn secondary small" onClick={() => void createOrder(String(selectedRequisition.id), String(c.offerId))} disabled={busy}>{c.recommended ? "Authorize recommended offer" : "Create order for this offer"}</button></div>}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="o-grid-2" style={{ marginTop: 14 }}>
                        <div>
                          <h3>Why Orbit decided this</h3>
                          <ul className="o-reasons" style={{ paddingLeft: 18 }}>{candidates.filter((c) => c.recommended).flatMap((c) => (c.explanation as string[] | undefined) ?? []).map((line) => <li key={line}>{line}</li>)}</ul>
                          <p className="small muted" style={{ marginTop: 10 }}>Baselines recorded at decision time:</p>
                          <dl className="o-kv">
                            <dt>Cheapest eligible</dt><dd>{baselines?.cheapestEligible ? String((baselines.cheapestEligible as Json).offerId ?? "none") + " · " + money((baselines.cheapestEligible as Json).attemptCostMicros) : "—"}</dd>
                            <dt>Agent402 native routing</dt><dd>{baselines?.agent402Native ? String((baselines.agent402Native as Json).offerId ?? "none") + " · " + money((baselines.agent402Native as Json).attemptCostMicros) : "—"}</dd>
                          </dl>
                        </div>
                        <div>
                          <h3>Limitations</h3>
                          <ul className="o-reasons" style={{ paddingLeft: 18 }}>{(decision.limitations as string[] | undefined)?.map((l) => <li key={l}>{l}</li>)}</ul>
                        </div>
                      </div>
                    </>
                  )}
                </section>
              )}
            </>
          )}

          {area === "suppliers" && (
            <>
              <div className="o-page-head"><div><h1>Suppliers and performance</h1><p>Capability-specific evidence from purchase outcomes. Only outcomes whose delivery was checked by Orbit&apos;s server-side validator count toward authoritative ranking; caller-asserted and legacy observations are shown separately and never mixed in.</p></div></div>
              <section className="o-panel">
                <h2>Server-validated performance (authoritative)</h2>
                {suppliers.length ? (
                  <div className="o-table-wrap"><table><thead><tr><th>Supplier</th><th>Capability</th><th>Acceptable</th><th>Invalid</th><th>Unknown</th><th>Settlement failed</th><th>Merchant attested</th><th>Confirmed refunds</th><th>Updated</th></tr></thead><tbody>
                    {suppliers.map((p) => <tr key={`${String(p.supplier_id)}|${String(p.capability_id)}`}><td><strong>{String(p.supplier_id)}</strong></td><td>{String(p.capability_id)}</td><td className="num">{String(p.n_validated_acceptable ?? 0)}</td><td className="num">{String(p.n_validated_invalid ?? 0)}</td><td className="num">{String(p.n_validated_unknown ?? 0)}</td><td className="num">{String(p.n_validated_settlement_failed ?? 0)}</td><td className="num">{String(p.n_merchant_attested ?? 0)}</td><td className="num">{money(p.confirmed_refund_micro)}</td><td className="small muted">{String(p.updated_at ?? "").slice(0, 16).replace("T", " ")}</td></tr>)}
                  </tbody></table></div>
                ) : <div className="o-empty">No supplier outcome history yet. Authoritative performance appears after a purchase attempt settles, is server-validated against frozen acceptance criteria and is recorded.</div>}
                <h3 style={{ marginTop: 18 }}>Caller-asserted / historical legacy observations (non-authoritative)</h3>
                <p className="small muted">These counts are retained for transparency but do not contribute to outcome-adjusted ranking or realized savings. They include Phase I caller-asserted observations and new submissions without server-validation material.</p>
                {suppliers.some((p) => Number(p.n_acceptable ?? 0) + Number(p.n_invalid ?? 0) + Number(p.n_unknown ?? 0) + Number(p.n_settlement_failed ?? 0) > 0) ? (
                  <div className="o-table-wrap"><table><thead><tr><th>Supplier</th><th>Capability</th><th>Caller acceptable</th><th>Caller invalid</th><th>Caller unknown</th><th>Settlement failed</th></tr></thead><tbody>
                    {suppliers.filter((p) => Number(p.n_acceptable ?? 0) + Number(p.n_invalid ?? 0) + Number(p.n_unknown ?? 0) + Number(p.n_settlement_failed ?? 0) > 0).map((p) => <tr key={`legacy-${String(p.supplier_id)}|${String(p.capability_id)}`}><td>{String(p.supplier_id)}</td><td>{String(p.capability_id)}</td><td className="num">{String(p.n_acceptable ?? 0)}</td><td className="num">{String(p.n_invalid ?? 0)}</td><td className="num">{String(p.n_unknown ?? 0)}</td><td className="num">{String(p.n_settlement_failed ?? 0)}</td></tr>)}
                  </tbody></table></div>
                ) : <div className="o-empty">No caller-asserted or legacy observations recorded for this organization.</div>}
              </section>
            </>
          )}

          {area === "orders" && (
            <>
              <div className="o-page-head"><div><h1>Purchase orders and evidence</h1><p>Authorized orders, execution attempts and supporting evidence. Settlement is verified independently; a valid settlement does not imply acceptable delivery.</p></div></div>
              <div className="o-split">
                <section className="o-panel">
                  <h2>Orders</h2>
                  {orders.length ? <ul className="o-list">{orders.map((o) => <li key={String(o.id)}><button type="button" className="o-btn secondary small" onClick={() => void openOrder(String(o.id))}>{String(o.id).slice(0, 8)}</button> <span className={`o-tag ${statusTone(String(o.status))}`} style={{ marginLeft: 8 }}>{String(o.status)}</span> <span className="small muted" style={{ marginLeft: 8 }}>cap {money(o.authorized_cap_micro)} · spent {money(o.spent_micro)}</span></li>)}</ul> : <div className="o-empty">No purchase orders yet.</div>}
                  <p className="small muted" style={{ marginTop: 14 }}>Execution is performed by an authorized agent or client that signs the payment from its own wallet. Orbit does not hold wallet keys; the agent submits the resulting transaction and the bounded response material to the procurement API. Orbit independently verifies settlement on Stellar and runs the frozen acceptance criteria through its server-side validator registry before recording an authoritative outcome.</p>
                </section>
                <section className="o-panel">
                  <h2>Selected order</h2>
                  {!selectedOrder ? <div className="o-empty">Choose an order to inspect its authorization, attempts, settlement evidence and delivery outcome.</div> : (
                    <>
                      <dl className="o-kv">
                        <dt>Order</dt><dd><code>{String((selectedOrder.order as Json)?.id)}</code></dd>
                        <dt>Status</dt><dd><span className={`o-tag ${statusTone(String((selectedOrder.order as Json)?.status))}`}>{String((selectedOrder.order as Json)?.status)}</span></dd>
                        <dt>Authorized cap</dt><dd>{money((selectedOrder.order as Json)?.authorized_cap_micro)}</dd>
                        <dt>Spent</dt><dd>{money((selectedOrder.order as Json)?.spent_micro)}</dd>
                      </dl>
                      {(selectedOrder.order as Json)?.status === "pending_approval" && actor && ["approver", "admin"].includes(actor.role) && (
                        <div className="o-actions-row"><button type="button" className="o-btn" onClick={() => void approveOrder(String((selectedOrder.order as Json).id))} disabled={busy}>Approve order</button></div>
                      )}
                      {(selectedOrder.order as Json)?.status === "pending_approval" && actor && !["approver", "admin"].includes(actor.role) && <p className="small muted">Waiting for an approver. Switch to an approver token to authorize this order.</p>}
                      {(selectedOrder.order as Json)?.status === "authorized" && <p className="small muted">Authorized. Execute with the scoped approval token (if requested) and submit the signed transaction and delivery evidence to the procurement API.</p>}
                      <h3 style={{ marginTop: 16 }}>Attempts and outcomes</h3>
                      {((selectedOrder.attempts as Json[] | undefined)?.length ?? 0) ? (selectedOrder.attempts as Json[]).map((a) => {
                        const outcome = ((selectedOrder.outcomes as Json[] | undefined) ?? []).find((o) => o.attempt_id === a.id);
                        return (
                          <div key={String(a.id)} className="o-panel" style={{ marginBottom: 10 }}>
                            <dl className="o-kv">
                              <dt>Attempt</dt><dd>{String(a.attempt_no)} · {String(a.protocol)} · {String(a.network)}</dd>
                              <dt>State</dt><dd><span className={`o-tag ${statusTone(String(a.state))}`}>{String(a.state)}</span></dd>
                              <dt>Amount</dt><dd>{money(a.amount_micro)}</dd>
                              <dt>Transaction</dt><dd>{a.tx_hash ? <><code>{String(a.tx_hash)}</code> <a href={`https://stellar.expert/explorer/testnet/tx/${String(a.tx_hash)}`} target="_blank" rel="noreferrer">View on Stellar Expert</a></> : "Not submitted yet"}</dd>
                              <dt>Delivery verdict</dt><dd>{outcome ? <><span className={`o-tag ${statusTone(String(outcome.acceptance))}`}>{String(outcome.acceptance)}</span> <span className={`o-tag ${statusTone(String(outcome.validation_provenance ?? "UNVERIFIED"))}`}>{String(outcome.validation_provenance ?? "UNVERIFIED")}</span> <span className="small muted">{outcome.authoritative ? "authoritative (counts toward supplier ranking)" : "non-authoritative (excluded from supplier ranking)"}{outcome.simulated ? " · simulated" : ""}{outcome.merchant_attested ? " · merchant attested" : ""}</span></> : "Awaiting evidence"}</dd>
                              {outcome && <><dt>Validator</dt><dd className="small">{String(outcome.validator_id ?? "not identified")} · {String(outcome.validator_version ?? "n/a")} · criteria v{String(outcome.criteria_version ?? "?")}{outcome.merchant_attested ? " · merchant response digest matched" : ""}</dd></>}
                              {outcome && Array.isArray((outcome.validation as Json)?.failures) && ((outcome.validation as Json).failures as Json[]).length > 0 && <><dt>Validation failures</dt><dd><ul className="o-reasons" style={{ paddingLeft: 18 }}>{((outcome.validation as Json).failures as Json[]).map((f) => <li key={`${String(f.code)}|${String(f.field ?? "")}`}><code>{String(f.code)}</code>{f.field ? ` (${String(f.field)})` : ""}: {String(f.message)}</li>)}</ul></dd></>}
                            </dl>
                            {outcome && <details><summary className="small" style={{ cursor: "pointer", marginTop: 8 }}>Inspect validation, digests and evidence</summary><pre>{JSON.stringify({ validation: { provenance: outcome.validation_provenance, authoritative: outcome.authoritative, validatorId: outcome.validator_id, validatorVersion: outcome.validator_version, responseStatus: outcome.response_status, responseContentType: outcome.response_content_type, responseSize: outcome.response_size, latencyMs: outcome.latency_ms, requestDigest: outcome.request_digest, responseDigest: outcome.response_digest, failures: (outcome.validation as Json)?.failures, excerpt: (outcome.validation as Json)?.excerpt }, checks: outcome.checks, merchantEvidence: outcome.merchant_evidence, evidence: outcome.evidence }, null, 2)}</pre></details>}
                            {outcome && outcome.validation_provenance !== "SERVER_VALIDATED" && <p className="small muted" style={{ marginTop: 6 }}>This outcome has no server-executed validation and therefore does not count toward authoritative supplier performance or realized savings.</p>}
                          </div>
                        );
                      }) : <div className="o-empty">No execution attempts recorded yet.</div>}
                      {selectedOrder.savings && <div style={{ marginTop: 12 }}><h3>Savings assessment</h3><dl className="o-kv"><dt>Baseline</dt><dd>{String((selectedOrder.savings as Json).baseline_kind)}</dd><dt>Claimable</dt><dd>{(selectedOrder.savings as Json).claimable ? "Yes" : "No — baseline outcome not observed"}</dd><dt>Realized savings</dt><dd>{(selectedOrder.savings as Json).realized_savings_micro != null ? money((selectedOrder.savings as Json).realized_savings_micro) : "Not claimable yet"}</dd><dt>Orbit cost / acceptable</dt><dd>{money((selectedOrder.savings as Json).orbit_cost_micro)} / {String((selectedOrder.savings as Json).orbit_acceptable)} acceptable</dd></dl><details><summary className="small" style={{ cursor: "pointer", marginTop: 8 }}>Inspect savings record</summary><pre>{JSON.stringify((selectedOrder.savings as Json).details, null, 2)}</pre></details></div>}
                    </>
                  )}
                </section>
              </div>
            </>
          )}

          {area === "policies" && (
            <>
              <div className="o-page-head"><div><h1>Policies and savings</h1><p>Policy constraints are enforced before purchase orders are authorized and again before execution. Savings are reported only from executed orders and clearly labelled baselines.</p></div></div>
              <section className="o-panel">
                <h2>Savings records</h2>
                {savings.length ? <div className="o-table-wrap"><table><thead><tr><th>Order</th><th>Orbit cost</th><th>Acceptable outcomes</th><th>Baseline</th><th>Claimable</th><th>Realized savings</th><th>Projected</th></tr></thead><tbody>
                  {savings.map((s) => <tr key={String(s.id)}><td><button type="button" className="o-btn secondary small" onClick={() => void openOrder(String(s.order_id))}>{String(s.order_id).slice(0, 8)}</button></td><td className="num">{money(s.orbit_cost_micro)}</td><td className="num">{String(s.orbit_acceptable)}</td><td>{String(s.baseline_kind)}</td><td>{s.claimable ? <span className="o-tag good">Claimable</span> : <span className="o-tag warn">Not yet</span>}</td><td className="num">{s.realized_savings_micro != null ? money(s.realized_savings_micro) : "—"}</td><td className="num">{s.projected_savings_micro != null ? money(s.projected_savings_micro) : "—"}</td></tr>)}
                </tbody></table></div> : <div className="o-empty">No savings records yet. They are created from verified order outcomes.</div>}
                <p className="small muted" style={{ marginTop: 12 }}>Projected savings compare the decision estimate against a baseline advertised attempt cost and are never presented as realized savings. Realized savings become claimable only when baseline and Orbit outcomes are both observed.</p>
              </section>
              <section className="o-panel">
                <h2>Recent procurement policies</h2>
                {requisitions.length ? <ul className="o-list">{requisitions.slice(0, 5).map((r) => <li key={String(r.id)}><strong>{String(r.capability_id)}</strong><pre style={{ marginTop: 8 }}>{JSON.stringify(r.policy, null, 2)}</pre></li>)}</ul> : <div className="o-empty">No policies yet. Policies are defined with each purchase requisition.</div>}
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
