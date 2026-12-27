"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import "../orbit/orbit.css";
import "./demo.css";

type Json = Record<string, unknown>;
type Strategy = { name: string; totalCostMicros: string; totalCostUsd: string; costPerAcceptableMicros: string | null; costPerAcceptableUsd: string; acceptable: number; invalid: number; attempts: number; abstentions: number; acceptableRate: number | null; completionRate: number; calibrationSpendMicros: string; verificationOverheadMicros: string; storageOverheadMicros: string; evaluationSpendMicros: string; repeatedCalibrationAttempts: number; contributions: number; decisions: Array<Record<string, unknown>>; description?: string; integrity?: Record<string, unknown> };
type DemoResult = { mode: string; label: string; config: { workload: string; workloadTitle: string; problem: string; agents: number; scenario: string; includeShared: boolean; maxAgeSeconds: number; tasksPerAgent: number; calibrationAttemptsPerSupplier: number }; strategies: Strategy[]; withoutShared: Strategy; savingsVsIndependentPct: string | null; honestDEComparison: { sameDecisions: boolean; note: string }; sharedObservations: Array<Record<string, unknown>>; integrityExplanations: { accepted: string; rejected: string[] }; algorithmVersion: string };
type Evidence = { available: boolean; mode?: string; note: string; evidence?: { cases?: Array<Record<string, unknown>>; summary?: Record<string, unknown>; mode?: string; note?: string; purchases?: number; [k: string]: unknown } };
const money = (micros: string | null | undefined) => { if (micros == null) return "—"; try { const v = BigInt(micros); const w = v / 1000000n; const f = (v % 1000000n).toString().padStart(6, "0").replace(/0+$/, ""); return `$${w}${f ? "." + f : ""}`; } catch { return String(micros); } };
function Mark() { return <svg aria-hidden="true" viewBox="0 0 44 44" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.6"><circle cx="22" cy="22" r="13" /><ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-35 22 22)" /><circle cx="22" cy="22" r="3" fill="currentColor" /></svg>; }

export default function DemoClient() {
  const [workload, setWorkload] = useState("weather");
  const [agents, setAgents] = useState(10);
  const [scenario, setScenario] = useState("honest");
  const [includeShared, setIncludeShared] = useState(true);
  const [simulateDuplicate, setSimulateDuplicate] = useState(false);
  const [maxAgeSeconds, setMaxAgeSeconds] = useState(3600);
  const [result, setResult] = useState<DemoResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [actionNote, setActionNote] = useState("");
  const [workloads, setWorkloads] = useState<Array<{ id: string; title: string }>>([]);

  const run = useCallback(async (over: Partial<{ workload: string; agents: number; scenario: string; includeShared: boolean; simulateDuplicate: boolean; maxAgeSeconds: number }> = {}) => {
    setBusy(true); setError("");
    const cfg = { workload: over.workload ?? workload, agents: over.agents ?? agents, scenario: over.scenario ?? scenario, includeShared: over.includeShared ?? includeShared, simulateDuplicate: over.simulateDuplicate ?? simulateDuplicate, maxAgeSeconds: over.maxAgeSeconds ?? maxAgeSeconds };
    try {
      const res = await fetch("/api/demo/experiment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
      const json = await res.json();
      if (!res.ok) throw Error(json.error || "Experiment failed");
      setResult(json as DemoResult);
    } catch (e) { setError(e instanceof Error ? e.message : "Experiment failed"); }
    finally { setBusy(false); }
  }, [workload, agents, scenario, includeShared, simulateDuplicate, maxAgeSeconds]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on initial mount with default experiment config
  useEffect(() => {
    void fetch("/api/demo/experiment").then((r) => r.json()).then((j) => setWorkloads(j.workloads ?? [])).catch(() => {});
    void fetch("/api/demo/evidence").then((r) => r.json()).then((j) => setEvidence(j)).catch(() => setEvidence({ available: false, note: "Controlled evidence endpoint unavailable." }));
    void run({ workload: "weather", agents: 10, scenario: "honest", includeShared: true, simulateDuplicate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const strategies = result?.strategies ?? [];
  const E = strategies.find((s) => s.name.startsWith("E "));
  const D = strategies.find((s) => s.name.startsWith("D "));
  const C = strategies.find((s) => s.name.startsWith("C "));
  const A = strategies.find((s) => s.name.startsWith("A "));
  const maxCpa = Math.max(1, ...strategies.filter((s) => s.costPerAcceptableMicros).map((s) => Number(s.costPerAcceptableMicros)));
  const ev = evidence?.evidence;
  const cases = (ev?.cases ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="orbit-site demo-site">
      <header className="o-header">
        <div className="o-wrap o-header-inner">
          <Link href="/" className="o-brand" aria-label="Orbit home"><Mark /> Orbit</Link>
          <nav className="o-nav" aria-label="Primary">
            <a href="#experiment">Experiment</a>
            <a href="#how">How it works</a>
            <a href="#evidence">Stellar evidence</a>
            <a href="#limits">Limits</a>
            <Link href="/orbit">Workspace</Link>
          </nav>
          <button type="button" className="o-btn" onClick={() => { setActionNote(""); setScenario("honest"); setSimulateDuplicate(false); setIncludeShared(true); void run({ workload, agents, scenario: "honest", includeShared: true, simulateDuplicate: false }); document.getElementById("experiment")?.scrollIntoView({ behavior: "smooth" }); }}>Run experiment</button>
        </div>
      </header>

      <main>
        <section className="demo-hero">
          <div className="o-wrap demo-hero-grid">
            <div>
              <div className="demo-eyebrow">Collective procurement intelligence for autonomous agents</div>
              <h1>Why should a thousand AI agents pay to learn the same thing?</h1>
              <p className="demo-lede">Orbit turns verified purchases into collective procurement intelligence. When one agent verifies that a supplier delivered an acceptable result on Stellar, compatible agents can reuse that evidence instead of paying to evaluate the same supplier again — with provenance, freshness and integrity checks.</p>
              <div className="o-actions">
                <button type="button" className="o-btn demo-cta" onClick={() => { document.getElementById("experiment")?.scrollIntoView({ behavior: "smooth" }); void run(); }}>Run experiment</button>
                <a href="#evidence" className="o-btn secondary">Inspect Stellar evidence</a>
              </div>
              <p className="o-fine demo-tagline">What one agent learns, every agent benefits from. No account or wallet needed for the read-only demonstration.</p>
            </div>
            <aside className="o-card demo-proof" aria-label="The economic problem">
              <div className="demo-proof-head">The repeated evaluation problem</div>
              <div className="demo-agent-row"><span className="demo-dot a">A</span><div><strong>Agent A</strong> pays a supplier, verifies the Stellar settlement, and validates the delivered result against frozen acceptance criteria.</div></div>
              <div className="demo-flow-line" />
              <div className="demo-agent-row"><span className="demo-dot b">B</span><div><strong>Agent B</strong> faces the same requirement with no history. Without shared evidence it must calibrate the same suppliers again — or guess.</div></div>
              <div className="demo-flow-line" />
              <div className="demo-agent-row"><span className="demo-dot c">✓</span><div><strong>Orbit</strong> lets B reuse A's verified observation: settlement-verified, server-validated, capability-scoped, fresh and deduplicated.</div></div>
              <div className="demo-honest">Honest comparison: when contributors are honest, a conventional shared cache gets the same information and makes the same decision. Orbit's extra verification is justified only by integrity, freshness and trust under unreliable or stale contributions.</div>
            </aside>
          </div>
        </section>

        <section className="o-evidence-band" id="how">
          <div className="o-wrap">
            <div className="demo-steps">
              <div><span className="demo-step-n">01</span><strong>Verify the purchase</strong><p>Stellar x402/MPP settlement is independently checked; the response is validated server-side against acceptance criteria frozen before payment.</p></div>
              <div><span className="demo-step-n">02</span><strong>Share the observation</strong><p>Only authoritative, server-validated, settlement-linked outcomes can enter shared intelligence — metadata, digests and verdict only, never private response bodies or customer data.</p></div>
              <div><span className="demo-step-n">03</span><strong>Reuse across agents</strong><p>Another agent retrieves applicable evidence for the same capability and criteria, sees its origin, freshness and uncertainty, and makes an informed decision.</p></div>
            </div>
          </div>
        </section>

        <section className="o-section" id="experiment">
          <div className="o-wrap">
            <div className="demo-workspace-head">
              <div>
                <div className="demo-kicker">Interactive experiment · deterministic simulation using the real Orbit decision engine</div>
                <h2>Run the collective intelligence experiment</h2>
                <p>Every number below is calculated by the engine for this run. Simulated observations are labelled and are not Stellar transactions; genuine controlled testnet evidence appears separately below.</p>
              </div>
            </div>
            <form className="o-card demo-form" onSubmit={(e) => { e.preventDefault(); setActionNote(""); void run(); }}>
              <label>Workload<select value={workload} onChange={(e) => setWorkload(e.target.value)}>{(workloads.length ? workloads : [{ id: "weather", title: "Weather & market data API" }, { id: "extraction", title: "Structured extraction API" }, { id: "summarize", title: "Summarization API" }]).map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
              <label>Agents<select value={agents} onChange={(e) => setAgents(Number(e.target.value))}>{[1, 5, 10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} agent{n > 1 ? "s" : ""}</option>)}</select></label>
              <label>Evidence scenario<select value={scenario} onChange={(e) => setScenario(e.target.value)}><option value="honest">Honest contributors · stable suppliers</option><option value="untrusted">Untrusted contributors · fabricated claims</option><option value="stale">Stale evidence · supplier changed</option></select></label>
              <label>Freshness window (seconds)<input type="number" min="60" max="86400" value={maxAgeSeconds} onChange={(e) => setMaxAgeSeconds(Number(e.target.value) || 3600)} /></label>
              <label className="demo-check"><input type="checkbox" checked={includeShared} onChange={(e) => setIncludeShared(e.target.checked)} /> Use shared collective evidence for Orbit</label>
              <button type="submit" className="o-btn" disabled={busy}>{busy ? "Running engine…" : "Run experiment"}</button>
            </form>
            {error && <div className="o-alert bad" role="alert" style={{ marginTop: 12 }}>{error}</div>}

            <div className="demo-integrity-actions">
              <span className="demo-kicker">Test the integrity (runs the actual simulation/engine):</span>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setSimulateDuplicate(true); setScenario("honest"); setIncludeShared(true); setActionNote("Duplicate contribution attempt"); void run({ simulateDuplicate: true, scenario: "honest", includeShared: true }); }}>Try duplicate observation</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setScenario("untrusted"); setSimulateDuplicate(false); setIncludeShared(true); setActionNote("Untrusted contributors injected"); void run({ scenario: "untrusted", includeShared: true, simulateDuplicate: false }); }}>Inject untrusted claims</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setScenario("stale"); setSimulateDuplicate(false); setIncludeShared(true); setActionNote("Shared evidence older than freshness window excluded"); void run({ scenario: "stale", includeShared: true, simulateDuplicate: false }); }}>Exclude stale evidence</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setIncludeShared(false); setScenario("honest"); setSimulateDuplicate(false); setActionNote("Cold-start agent with no shared evidence"); void run({ includeShared: false, scenario: "honest", simulateDuplicate: false }); }}>Cold start without shared evidence</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setWorkload("extraction"); setAgents(10); setScenario("honest"); setIncludeShared(true); setSimulateDuplicate(false); setActionNote("No-benefit case: cheapest supplier is already reliable"); void run({ workload: "extraction", agents: 10, scenario: "honest", includeShared: true, simulateDuplicate: false }); }}>Show no-benefit case</button>
            </div>
            {actionNote && <div className="o-alert" style={{ marginTop: 10 }} role="status"><strong>Integrity test:</strong> {actionNote}. See the rejected/excluded explanations and compare D vs E below.</div>}

            {result && (
              <div className="demo-results" aria-live="polite">
                <div className="demo-mode-line"><span className="o-tag warn">SIMULATION</span><span className="small muted">{result.label}</span></div>
                <div className="demo-problem"><strong>{result.config.workloadTitle}:</strong> {result.config.problem} <span className="muted">Showing {result.config.agents} agents × {result.config.tasksPerAgent} tasks each; {result.config.calibrationAttemptsPerSupplier}-attempt calibration per supplier; scenario: {result.config.scenario}; shared evidence {result.config.includeShared ? "ON" : "OFF"}.</span></div>
                <div className="demo-stat-row">
                  <div className="demo-stat"><span>Orbit vs independent calibration</span><strong>{result.savingsVsIndependentPct != null ? `${result.savingsVsIndependentPct}% lower cost per acceptable outcome` : "Not comparable / abstained"}</strong></div>
                  <div className="demo-stat"><span>D shared cache vs E Orbit (honest)</span><strong>{D && E ? (result.honestDEComparison.sameDecisions ? "Same decisions; E costs " + money((BigInt(E.totalCostMicros) - BigInt(D.totalCostMicros)).toString()) + " " + (BigInt(E.totalCostMicros) >= BigInt(D.totalCostMicros) ? "more" : "less") : "Different outcomes") : "—"}</strong></div>
                  <div className="demo-stat"><span>E verification overhead</span><strong>{E ? money(E.verificationOverheadMicros) : "—"}</strong></div>
                </div>

                <div className="demo-grid">
                  <section className="o-panel">
                    <h3>Strategy comparison</h3>
                    <div className="demo-bars">
                      {strategies.map((s) => (
                        <div key={s.name} className="demo-bar-row">
                          <div className="demo-bar-label">{s.name.split(" · ")[0]}</div>
                          <div className="demo-bar-track"><div className={`demo-bar-fill ${s.name.startsWith("E ") ? "orbit" : s.name.startsWith("C ") ? "independent" : ""}`} style={{ width: s.costPerAcceptableMicros ? `${Math.max(2, (Number(s.costPerAcceptableMicros) / maxCpa) * 100)}%` : "0%" }} /></div>
                          <div className="demo-bar-value">{s.costPerAcceptableMicros ? money(s.costPerAcceptableMicros) + " / acceptable" : "no acceptable outcome (abstained)"}</div>
                        </div>
                      ))}
                    </div>
                    <div className="o-table-wrap">
                      <table>
                        <thead><tr><th>Strategy</th><th>Cost / acceptable</th><th>Total cost</th><th>Evaluation spend</th><th>Calibration</th><th>Verification</th><th>Accepted / invalid / abstained</th><th>Repeated calibration attempts</th></tr></thead>
                        <tbody>{strategies.map((s) => (
                          <tr key={s.name}><td><strong>{s.name}</strong><div className="small muted">{s.description}</div></td><td className="num">{s.costPerAcceptableMicros ? s.costPerAcceptableUsd : s.costPerAcceptableUsd}</td><td className="num">{money(s.totalCostMicros)}</td><td className="num">{money(s.evaluationSpendMicros)}</td><td className="num">{money(s.calibrationSpendMicros)}</td><td className="num">{money(s.verificationOverheadMicros)}</td><td className="num">{s.acceptable} / {s.invalid} / {s.abstentions}</td><td className="num">{s.repeatedCalibrationAttempts}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <p className="small muted" style={{ marginTop: 8 }}>{result.honestDEComparison.note} <strong>Without shared evidence:</strong> Orbit cold-start accepts {result.withoutShared.acceptable} and abstains {result.withoutShared.abstentions} task decisions (cost {result.withoutShared.costPerAcceptableMicros ? result.withoutShared.costPerAcceptableUsd : "undefined"}).</p>
                  </section>

                  <section className="o-panel">
                    <h3>Integrity: accepted vs rejected evidence</h3>
                    <p className="small">{result.integrityExplanations.accepted}</p>
                    <ul className="o-reasons" style={{ paddingLeft: 18 }}>{result.integrityExplanations.rejected.map((r) => <li key={r}>{r}</li>)}</ul>
                    {E?.integrity && <dl className="demo-kv"><dt>Duplicate rejected</dt><dd>{String((E.integrity as Json).duplicateRejected ?? 0)}</dd><dt>Untrusted claims rejected</dt><dd>{String((E.integrity as Json).untrustedClaimsRejected ?? 0)}</dd><dt>Stale observations excluded</dt><dd>{String((E.integrity as Json).staleObservationsExcluded ?? 0)}</dd><dt>Trust scope</dt><dd>{String((E.integrity as Json).scope ?? "")}</dd></dl>}
                    <h3 style={{ marginTop: 14 }}>Shared purchasing observations (simulated)</h3>
                    {result.sharedObservations.length ? (
                      <div className="o-table-wrap"><table><thead><tr><th>Contributor</th><th>Supplier</th><th>Verdict</th><th>Price</th><th>Age</th><th>Included?</th><th>Provenance</th></tr></thead><tbody>
                        {result.sharedObservations.map((o) => <tr key={String(o.id)}><td><code>{String(o.contributorPseudonym)}</code></td><td>{String(o.supplierId ?? "—")}</td><td>{String(o.acceptance)} ({String(o.acceptableCount ?? "")}/{String(o.invalidCount ?? "")})</td><td className="num">{money(String(o.priceMicros ?? "0"))}</td><td className="num">{String(o.ageSeconds)}s</td><td>{o.stale ? <span className="o-tag bad">Excluded stale</span> : <span className="o-tag good">Included</span>}</td><td><span className="o-tag">{String(o.provenance)}</span><div className="small muted">simulated observation · no tx</div></td></tr>)}
                      </tbody></table></div>
                    ) : <div className="o-empty">No shared evidence used in this run.</div>}
                  </section>
                </div>

                <div className="demo-grid">
                  <section className="o-panel">
                    <h3>Agent-level supplier decisions (Orbit E, first 8 agents)</h3>
                    {E?.decisions?.length ? <div className="o-table-wrap"><table><thead><tr><th>Agent</th><th>Decision</th><th>Supplier</th><th>Evidence used</th></tr></thead><tbody>
                      {E.decisions.map((d) => <tr key={`${String(d.agent)}-${String(d.supplier ?? d.decision ?? "")}`}><td>Agent {String(d.agent)}</td><td>{String(d.decision ?? "buy " + String(d.status ?? ""))}</td><td>{String(d.supplierName ?? d.supplier ?? "—")}</td><td className="small">{String(d.evidence ?? "")}</td></tr>)}
                    </tbody></table></div> : <div className="o-empty">Orbit abstained for all agents in this run (see explanation below).</div>}
                  </section>
                  <section className="o-panel">
                    <h3>Why an agent should trust the evidence — and what it means</h3>
                    <ul className="o-reasons" style={{ paddingLeft: 18, fontSize: 14 }}>
                      <li><strong>Origin:</strong> contributor pseudonym + server-validated authorization scope; no private response bodies are shared.</li>
                      <li><strong>Relevance:</strong> same capability, acceptance validator and frozen acceptance criteria hash; different workloads never mix.</li>
                      <li><strong>Freshness:</strong> observations older than the freshness window are excluded, not silently treated as current.</li>
                      <li><strong>Settlement:</strong> a Stellar transaction was independently retrieved and matched to expected asset/recipient/amount.</li>
                      <li><strong>Delivery authority:</strong> server-executed validation only; caller-asserted or simulated outcomes never enter shared intelligence.</li>
                      <li><strong>Uncertainty remains:</strong> evidence digest proves integrity/attribution within Orbit, not truth of the underlying observation or supplier identity; network is not Sybil-resistant.</li>
                    </ul>
                  </section>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="o-section" id="evidence">
          <div className="o-wrap">
            <div className="demo-workspace-head">
              <div>
                <div className="demo-kicker">Genuine Stellar integration · controlled testnet</div>
                <h2>Verified purchase evidence that feeds collective intelligence</h2>
                <p>Separate from the simulation: this panel reads recorded controlled Stellar testnet runs. Each case is a real payment whose settlement was independently verified and whose delivery was validated before it could become shared evidence. Controlled merchants share a testnet wallet; this is not external market validation.</p>
              </div>
              <span className="o-tag good">CONTROLLED TESTNET</span>
            </div>
            {evidence?.available && cases.length ? (
              <>
                <div className="demo-evidence-meta"><span className="o-tag">Ledger range {String(ev?.ledgerRange ?? (ev?.summary ? (ev.summary as Json).ledgerRange : null) ?? "see cases")}</span><span className="small muted">{evidence.note}</span></div>
                <div className="o-table-wrap"><table><thead><tr><th>Step</th><th>Buyer org / agent</th><th>Supplier</th><th>Protocol</th><th>Settlement tx</th><th>Ledger</th><th>Acceptance</th><th>Provenance</th><th>Shared?</th></tr></thead><tbody>
                  {cases.map((c, i) => <tr key={String(c.transaction ?? i)}>
                    <td>{String(c.label ?? c.step ?? `Case ${i + 1}`)}<div className="small muted">{String(c.scenario ?? "")}</div></td>
                    <td>{String(c.buyerOrg ?? c.agent ?? "controlled")}</td>
                    <td>{String(c.supplierName ?? c.supplierId ?? c.offerId ?? "controlled merchant")}</td>
                    <td>{String(c.protocol ?? "")}</td>
                    <td><code className="demo-tx">{String(c.transaction ?? "")}</code><div><a href={`https://stellar.expert/explorer/testnet/tx/${String(c.transaction ?? "")}`} target="_blank" rel="noreferrer">View on Stellar Expert</a></div></td>
                    <td className="num">{String(c.ledger ?? "")}</td>
                    <td><span className={`o-tag ${c.acceptance === "acceptable" ? "good" : "bad"}`}>{String(c.acceptance ?? "")}</span></td>
                    <td><span className="o-tag good">{String(c.provenance ?? "")}</span>{c.merchantAttested ? <div className="small muted">merchant attested</div> : null}{c.serverObserved ? <div className="small muted">server-observed response</div> : null}</td>
                    <td>{c.shared ? <span className="o-tag good">Shared</span> : <span className="o-tag bad">Not shared</span>}<div className="small muted">{String(c.sharedReason ?? c.shareReason ?? "")}</div></td>
                  </tr>)}
                </tbody></table></div>
                {ev?.learningStep && <div className="o-alert" style={{ marginTop: 12 }}><strong>Learning sequence:</strong> {String(ev.learningStep)}</div>}
              </>
            ) : (
              <div className="o-empty"><strong>Controlled testnet evidence not present in this checkout.</strong> {evidence?.note ?? "Run the controlled testnet harness to generate genuine evidence; nothing is fabricated."}</div>
            )}
          </div>
        </section>

        <section className="o-section" id="limits">
          <div className="o-wrap">
            <div className="demo-workspace-head"><div><div className="demo-kicker">What Orbit does not claim</div><h2>Honest boundaries</h2></div></div>
            <div className="o-cols">
              <article className="o-col"><h3>Simulation is labelled</h3><p>The experiment is deterministic synthetic simulation using the real Orbit decision engine. Observations in it are simulated and not Stellar transactions; results are not external market evidence.</p></article>
              <article className="o-col"><h3>Shared cache can be equal</h3><p>When contributors are honest, a conventional centralized shared cache receives the same information and makes the same decisions — and is equal or slightly cheaper because it skips verification. Orbit's extra verification is justified only by integrity under untrusted, stale or malicious contributions.</p></article>
              <article className="o-col"><h3>Not Sybil-resistant; no mainnet</h3><p>Contributors are operator-authenticated organizations/actors; pseudonyms do not prove independent economic actors. Evidence digests prove integrity/attribution within Orbit, not truth of supplier origin. Controlled testnet merchants share a wallet; no mainnet spend occurred.</p></article>
            </div>
            <p className="small muted" style={{ marginTop: 14 }}>Algorithm: {result?.algorithmVersion ?? "orbit-decision-1.0.0"}. Feasibility tested locally; external paid market validation not performed.</p>
          </div>
        </section>
      </main>
      <footer className="o-footer"><div className="o-wrap o-footer-inner"><div><strong style={{ color: "var(--o-ink)" }}>Orbit</strong> — What one agent learns, every agent benefits from.</div><div className="o-status-line"><Link href="/">Home</Link><Link href="/demo">Experiment</Link><Link href="/orbit">Procurement workspace</Link><Link href="/explorer">OrbitLens payment archive</Link></div></div></footer>
    </div>
  );
}
