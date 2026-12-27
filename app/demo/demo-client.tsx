"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import "../orbit/orbit.css";
import "./demo.css";

type Json = Record<string, unknown>;
type Strategy = {
  key: string;
  name: string;
  totalCostMicros: string;
  totalCostUsd: string;
  costPerAcceptableMicros: string | null;
  costPerAcceptableUsd: string;
  acceptable: number;
  invalid: number;
  attempts: number;
  abstentions: number;
  acceptableRate: number | null;
  completionRate: number;
  calibrationSpendMicros: string;
  verificationOverheadMicros: string;
  coordinationOverheadMicros?: string;
  registryOverheadMicros?: string;
  storageOverheadMicros: string;
  evaluationSpendMicros: string;
  repeatedCalibrationAttempts: number;
  contributions: number;
  independentVerification?: boolean;
  crossOrgPortability?: boolean;
  trustedOperatorDependence?: string;
  decisions: Array<Record<string, unknown>>;
  description?: string;
  integrity?: Record<string, unknown>;
};

type DemoResult = {
  mode: string;
  label: string;
  config: {
    workload: string;
    workloadTitle: string;
    problem: string;
    agents: number;
    scenario: string;
    includeShared: boolean;
    maxAgeSeconds: number;
    tasksPerAgent: number;
    calibrationAttemptsPerSupplier: number;
  };
  strategies: Strategy[];
  withoutShared: Strategy;
  savingsVsIndependentPct: string | null;
  honestEFComparison: { sameDecisions: boolean; deltaMicros: string; deltaUsd: string; note: string };
  sharedObservations: Array<Record<string, unknown>>;
  integrityExplanations: { accepted: string; rejected: string[] };
  algorithmVersion: string;
};

type EvidencePayload = {
  available: boolean;
  mode?: string;
  note: string;
  hardened?: {
    soroban?: {
      contractId?: string;
      deployTxHash?: string;
      deployLedger?: number;
      contractExplorerUrl?: string;
      verificationDemo?: Record<string, unknown>;
    };
    cases?: Array<Record<string, unknown>>;
    summary?: Record<string, unknown>;
    disclosure?: string;
  };
  evidence?: { cases?: Array<Record<string, unknown>>; summary?: Record<string, unknown>; learningStep?: string; ledgerRange?: unknown };
};

type SorobanVerifyResp = {
  verified?: boolean;
  error?: string;
  label?: string;
  status?: {
    exists: boolean;
    active: boolean;
    state: string;
    attester: string | null;
    ledgerSequence: number;
    revision: number;
    contractId: string;
  };
};

const money = (micros: string | null | undefined) => {
  if (micros == null) return "—";
  try {
    const v = BigInt(micros);
    const neg = v < 0n;
    const abs = neg ? -v : v;
    const w = abs / 1_000_000n;
    const f = (abs % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
    return `${neg ? "-" : ""}$${w}${f ? "." + f : ""}`;
  } catch {
    return String(micros);
  }
};

function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.6">
      <circle cx="22" cy="22" r="13" />
      <ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-35 22 22)" />
      <circle cx="22" cy="22" r="3" fill="currentColor" />
    </svg>
  );
}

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
  const [evidence, setEvidence] = useState<EvidencePayload | null>(null);
  const [actionNote, setActionNote] = useState("");
  const [workloads, setWorkloads] = useState<Array<{ id: string; title: string }>>([]);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<SorobanVerifyResp | null>(null);

  const run = useCallback(
    async (over: Partial<{ workload: string; agents: number; scenario: string; includeShared: boolean; simulateDuplicate: boolean; maxAgeSeconds: number }> = {}) => {
      setBusy(true);
      setError("");
      const cfg = {
        workload: over.workload ?? workload,
        agents: over.agents ?? agents,
        scenario: over.scenario ?? scenario,
        includeShared: over.includeShared ?? includeShared,
        simulateDuplicate: over.simulateDuplicate ?? simulateDuplicate,
        maxAgeSeconds: over.maxAgeSeconds ?? maxAgeSeconds,
      };
      try {
        const res = await fetch("/api/demo/experiment", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(cfg),
        });
        const json = await res.json();
        if (!res.ok) throw Error(json.error || "Experiment failed");
        setResult(json as DemoResult);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Experiment failed");
      } finally {
        setBusy(false);
      }
    },
    [workload, agents, scenario, includeShared, simulateDuplicate, maxAgeSeconds],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: initial experiment load
  useEffect(() => {
    void fetch("/api/demo/experiment").then((r) => r.json()).then((j) => setWorkloads(j.workloads ?? [])).catch(() => {});
    void fetch("/api/demo/evidence").then((r) => r.json()).then((j) => setEvidence(j)).catch(() => setEvidence({ available: false, note: "Controlled evidence endpoint unavailable." }));
    void run({ workload: "weather", agents: 10, scenario: "honest", includeShared: true, simulateDuplicate: false });
  }, []);

  async function verifyOnSoroban(contractId: string, commitment: string, label: string) {
    setVerifyBusy(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/demo/verify-soroban?contractId=${encodeURIComponent(contractId)}&commitment=${encodeURIComponent(commitment)}`);
      const json = (await res.json()) as SorobanVerifyResp;
      setVerifyResult({ ...json, label });
    } catch {
      setVerifyResult({ error: "Soroban Testnet RPC unavailable.", label });
    } finally {
      setVerifyBusy(false);
    }
  }

  const strategies = result?.strategies ?? [];
  const F = strategies.find((s) => s.key === "F");
  const E = strategies.find((s) => s.key === "E");
  const maxCpa = Math.max(1, ...strategies.filter((s) => s.costPerAcceptableMicros).map((s) => Number(s.costPerAcceptableMicros)));
  const hardened = evidence?.hardened;
  const cases = (hardened?.cases ?? evidence?.evidence?.cases ?? []) as Array<Record<string, unknown>>;
  const sorobanContractId = hardened?.soroban?.contractId ?? null;
  const activeCommitment = (hardened?.soroban?.verificationDemo as Json | undefined)?.activeCommitment as string | undefined;

  return (
    <div className="orbit-site demo-site">
      <header className="o-header">
        <div className="o-wrap o-header-inner">
          <Link href="/" className="o-brand" aria-label="Orbit home"><Mark /> Orbit</Link>
          <nav className="o-nav" aria-label="Primary">
            <a href="#experiment" aria-current="page">Experiment</a>
            <a href="#how">How it works</a>
            <a href="#evidence">Stellar evidence</a>
            <a href="#limits">Boundaries</a>
            <Link href="/orbit">Workspace</Link>
          </nav>
          <button
            type="button"
            className="o-btn"
            onClick={() => {
              setActionNote("");
              setScenario("honest");
              setSimulateDuplicate(false);
              setIncludeShared(true);
              void run({ workload, agents, scenario: "honest", includeShared: true, simulateDuplicate: false });
              document.getElementById("experiment")?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            Run experiment
          </button>
        </div>
      </header>

      <main>
        <section className="demo-hero">
          <div className="o-wrap demo-hero-grid">
            <div>
              <h1>Why should a thousand AI agents pay to learn the same thing?</h1>
              <p className="demo-lede">
                Orbit turns verified purchases into collective procurement intelligence. When one agent verifies a supplier delivery on Stellar, other organizations can reuse that evidence without paying to calibrate the same supplier again—backed by server-observed validation and a portable Soroban commitment registry.
              </p>
              <div className="o-actions">
                <button type="button" className="o-btn demo-cta" onClick={() => { document.getElementById("experiment")?.scrollIntoView({ behavior: "smooth" }); void run(); }}>
                  Run experiment
                </button>
                <a href="#evidence" className="o-btn secondary">Inspect Stellar evidence</a>
              </div>
              <p className="o-fine demo-tagline">One agent learns. Every agent benefits. No wallet, account, or testnet funding required to test.</p>
            </div>
            <aside className="o-card demo-proof" aria-label="How collective procurement intelligence works">
              <div className="demo-proof-head">The repeated calibration problem</div>
              <div className="demo-agent-row"><span className="demo-dot a">A</span><div><strong>Agent A</strong> pays a supplier on Stellar (x402 or MPP). Orbit observes the supplier response directly, verifies settlement, and runs frozen acceptance criteria.</div></div>
              <div className="demo-flow-line" />
              <div className="demo-agent-row"><span className="demo-dot b">B</span><div><strong>Agent B</strong> starts cold with no supplier history. Without shared evidence it must pay to calibrate every supplier again or risk an unreliable endpoint.</div></div>
              <div className="demo-flow-line" />
              <div className="demo-agent-row"><span className="demo-dot c">✓</span><div><strong>Orbit</strong> anchors a commitment on Soroban so Agent B can verify freshness, integrity, and revocation status independently before buying.</div></div>
              <div className="demo-honest">
                Honest trade-off: a hardened centralized cache with identical validation controls is slightly cheaper than Orbit. Orbit adds cross-organization portability and independent verification without trusting a single database operator.
              </div>
            </aside>
          </div>
        </section>

        <section className="o-evidence-band" id="how">
          <div className="o-wrap">
            <div className="demo-steps">
              <div><strong>Observe and validate</strong><p>Orbit sends the paid request directly to the supplier, verifies Stellar settlement on RPC, checks Ed25519 merchant signatures when present, and validates delivery against frozen criteria.</p></div>
              <div><strong>Anchor portable commitments</strong><p>Only metadata digests and verdicts enter shared intelligence. A Soroban contract anchors commitments and revocation state while keeping private payloads off-chain.</p></div>
              <div><strong>Harden cross-agent reuse</strong><p>Correlated payer detection, self-purchase blocking, per-contributor caps, freshness cutoffs, and conflict detection protect downstream agents from reputation manipulation.</p></div>
            </div>
          </div>
        </section>

        <section className="o-section" id="experiment">
          <div className="o-wrap">
            <div className="demo-workspace-head">
              <div>
                <h2>Run the collective procurement experiment</h2>
                <p>Deterministic simulation powered by the real Orbit decision engine across all six baselines (A through F). Simulated observations are clearly labelled and kept separate from genuine Stellar Testnet transactions below.</p>
              </div>
            </div>

            <form className="o-card demo-form" onSubmit={(e) => { e.preventDefault(); setActionNote(""); void run(); }}>
              <label>
                Purchasing task
                <select value={workload} onChange={(e) => setWorkload(e.target.value)}>
                  {(workloads.length ? workloads : [{ id: "weather", title: "Weather & market data API" }, { id: "extraction", title: "Structured extraction API" }, { id: "summarize", title: "Summarization API" }]).map((w) => (
                    <option key={w.id} value={w.id}>{w.title}</option>
                  ))}
                </select>
              </label>
              <label>
                Participating agents
                <select value={agents} onChange={(e) => setAgents(Number(e.target.value))}>
                  {[1, 5, 10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} agent{n > 1 ? "s" : ""}</option>)}
                </select>
              </label>
              <label>
                Adversarial scenario
                <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
                  <option value="honest">Honest contributors and stable suppliers</option>
                  <option value="untrusted">Untrusted contributors injecting fake claims</option>
                  <option value="sybil">Sybil burst from correlated identities</option>
                  <option value="stale">Stale history after supplier degradation</option>
                  <option value="degrading">Live supplier quality degradation</option>
                </select>
              </label>
              <button type="submit" className="o-btn" disabled={busy}>{busy ? "Running engine…" : "Run experiment"}</button>

              <label className="demo-check">
                <input type="checkbox" checked={includeShared} onChange={(e) => setIncludeShared(e.target.checked)} />
                Enable shared collective intelligence for Orbit
              </label>

              <details className="demo-advanced">
                <summary>Advanced parameters</summary>
                <div className="demo-advanced-grid">
                  <label>
                    Freshness window (seconds)
                    <input type="number" min="60" max="86400" value={maxAgeSeconds} onChange={(e) => setMaxAgeSeconds(Number(e.target.value) || 3600)} />
                  </label>
                  <label className="demo-check" style={{ paddingTop: 22 }}>
                    <input type="checkbox" checked={simulateDuplicate} onChange={(e) => setSimulateDuplicate(e.target.checked)} />
                    Inject duplicate settlement replay attempt
                  </label>
                </div>
              </details>
            </form>

            {error && <div className="o-alert bad" role="alert" style={{ marginTop: 12 }}>{error}</div>}

            <div className="demo-integrity-actions">
              <span className="demo-integrity-label">Stress-test integrity:</span>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setSimulateDuplicate(true); setScenario("honest"); setIncludeShared(true); setActionNote("Duplicate settlement contribution attempted"); void run({ simulateDuplicate: true, scenario: "honest", includeShared: true }); }}>Try duplicate observation</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setScenario("untrusted"); setSimulateDuplicate(false); setIncludeShared(true); setActionNote("Untrusted fabricated claims injected"); void run({ scenario: "untrusted", includeShared: true, simulateDuplicate: false }); }}>Inject untrusted claims</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setScenario("sybil"); setSimulateDuplicate(false); setIncludeShared(true); setActionNote("Sybil identity burst injected"); void run({ scenario: "sybil", includeShared: true, simulateDuplicate: false }); }}>Simulate Sybil burst</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setScenario("stale"); setSimulateDuplicate(false); setIncludeShared(true); setActionNote("Expired observations excluded by freshness cutoff"); void run({ scenario: "stale", includeShared: true, simulateDuplicate: false }); }}>Exclude stale evidence</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setIncludeShared(false); setScenario("honest"); setSimulateDuplicate(false); setActionNote("Cold-start agent with shared intelligence disabled"); void run({ includeShared: false, scenario: "honest", simulateDuplicate: false }); }}>Cold start without shared evidence</button>
              <button type="button" className="o-btn secondary small" disabled={busy} onClick={() => { setWorkload("extraction"); setAgents(10); setScenario("honest"); setIncludeShared(true); setSimulateDuplicate(false); setActionNote("No-benefit workload where cheapest supplier is already reliable"); void run({ workload: "extraction", agents: 10, scenario: "honest", includeShared: true, simulateDuplicate: false }); }}>Show no-benefit case</button>
            </div>
            {actionNote && <div className="o-alert" style={{ marginTop: 10 }} role="status"><strong>Active test:</strong> {actionNote}. Compare Baselines D, E, and F below.</div>}

            {result && (
              <div className="demo-results" aria-live="polite">
                <div className="demo-mode-line">
                  <span className="o-tag warn">SIMULATION</span>
                  <span className="small muted">{result.label}</span>
                </div>
                <div className="demo-problem">
                  <strong>{result.config.workloadTitle}:</strong> {result.config.problem}{" "}
                  <span className="muted">
                    {result.config.agents} agents × {result.config.tasksPerAgent} tasks each; {result.config.calibrationAttemptsPerSupplier}-attempt calibration per supplier; scenario: {result.config.scenario}; shared intelligence {result.config.includeShared ? "enabled" : "disabled"}.
                  </span>
                </div>

                <div className="demo-stat-row">
                  <div className="demo-stat">
                    <span>Orbit (F) vs independent calibration (C)</span>
                    <strong>{result.savingsVsIndependentPct != null ? `${result.savingsVsIndependentPct}% lower cost per acceptable outcome` : "Abstained (insufficient fresh evidence)"}</strong>
                  </div>
                  <div className="demo-stat">
                    <span>Hardened central cache (E) vs Orbit (F)</span>
                    <strong>{E && F ? (result.honestEFComparison.sameDecisions ? `Same decisions; Orbit adds ${result.honestEFComparison.deltaUsd} for Soroban portability` : "Different outcomes") : "—"}</strong>
                  </div>
                  <div className="demo-stat">
                    <span>Orbit Soroban registry overhead</span>
                    <strong>{F ? money(F.registryOverheadMicros ?? "0") : "—"}</strong>
                  </div>
                </div>

                <div className="demo-grid">
                  <section className="o-panel">
                    <h3>Six-baseline comparison (A through F)</h3>
                    <div className="demo-bars">
                      {strategies.map((s) => (
                        <div key={s.name} className="demo-bar-row">
                          <div className="demo-bar-label">{s.name.split(":")[0]} ({s.key})</div>
                          <div className="demo-bar-track">
                            <div
                              className={`demo-bar-fill ${s.key === "F" ? "orbit" : s.key === "E" ? "hardened" : s.key === "C" ? "independent" : ""}`}
                              style={{ width: s.costPerAcceptableMicros ? `${Math.max(2, (Number(s.costPerAcceptableMicros) / maxCpa) * 100)}%` : "0%" }}
                            />
                          </div>
                          <div className="demo-bar-value">{s.costPerAcceptableMicros ? `${money(s.costPerAcceptableMicros)} / acceptable` : "abstained"}</div>
                        </div>
                      ))}
                    </div>
                    <div className="o-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Strategy</th>
                            <th>Cost / acceptable</th>
                            <th>Total cost</th>
                            <th>Calibration</th>
                            <th>Verification + Registry</th>
                            <th>Accepted / invalid / abstained</th>
                            <th>Independent verify</th>
                          </tr>
                        </thead>
                        <tbody>
                          {strategies.map((s) => (
                            <tr key={s.name}>
                              <td><strong>{s.name}</strong><div className="small muted">{s.description}</div></td>
                              <td className="num">{s.costPerAcceptableUsd}</td>
                              <td className="num">{money(s.totalCostMicros)}</td>
                              <td className="num">{money(s.calibrationSpendMicros)}</td>
                              <td className="num">{money((BigInt(s.verificationOverheadMicros || "0") + BigInt(s.registryOverheadMicros || "0")).toString())}</td>
                              <td className="num">{s.acceptable} / {s.invalid} / {s.abstentions}</td>
                              <td>{s.independentVerification ? <span className="o-tag good">Yes (Soroban)</span> : <span className="o-tag">No</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="small muted" style={{ marginTop: 10 }}>
                      {result.honestEFComparison.note} Without shared evidence, cold-start Orbit abstains {result.withoutShared.abstentions} task decisions.
                    </p>
                  </section>

                  <section className="o-panel">
                    <h3>Integrity filter: accepted vs rejected</h3>
                    <p className="small">{result.integrityExplanations.accepted}</p>
                    <ul className="o-reasons" style={{ paddingLeft: 18 }}>
                      {result.integrityExplanations.rejected.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                    {F?.integrity && (
                      <dl className="demo-kv">
                        <dt>Duplicate rejected</dt><dd>{String((F.integrity as Json).duplicateRejected ?? 0)}</dd>
                        <dt>Untrusted claims rejected</dt><dd>{String((F.integrity as Json).untrustedClaimsRejected ?? 0)}</dd>
                        <dt>Sybil burst capped</dt><dd>{String((F.integrity as Json).sybilBurstCapped ?? 0)}</dd>
                        <dt>Stale excluded</dt><dd>{String((F.integrity as Json).staleObservationsExcluded ?? 0)}</dd>
                        <dt>Trust scope</dt><dd>{String((F.integrity as Json).scope ?? "")}</dd>
                      </dl>
                    )}
                  </section>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="o-section o-band-alt" id="evidence">
          <div className="o-wrap">
            <div className="demo-workspace-head">
              <div>
                <h2>Genuine Stellar Testnet and Soroban registry evidence</h2>
                <p>Separate from the simulation above: every row below is a real Stellar Testnet transaction executed through Orbit&apos;s server-observed path (x402 and MPP), signed by the merchant with Ed25519, and anchored in our deployed Soroban commitment registry.</p>
              </div>
              <span className="o-tag good">CONTROLLED TESTNET</span>
            </div>

            {evidence?.available && cases.length ? (
              <>
                <div className="demo-evidence-meta">
                  {sorobanContractId && (
                    <a className="o-tag good" href={`https://stellar.expert/explorer/testnet/contract/${sorobanContractId}`} target="_blank" rel="noreferrer">
                      Soroban Contract: {sorobanContractId.slice(0, 12)}…{sorobanContractId.slice(-6)}
                    </a>
                  )}
                  <span className="small muted">{evidence.note}</span>
                </div>

                <div className="o-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Execution step</th>
                        <th>Buyer org</th>
                        <th>Protocol</th>
                        <th>Settlement tx</th>
                        <th>Ledger</th>
                        <th>Verdict</th>
                        <th>Trust class</th>
                        <th>Soroban anchor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cases.map((c, i) => {
                        const tx = String(c.settlementTxHash ?? c.transaction ?? "");
                        const stx = String(c.sorobanTxHash ?? "");
                        return (
                          <tr key={tx || i}>
                            <td>{String(c.label ?? `Case ${i + 1}`)}</td>
                            <td>{String(c.buyerOrg ?? "controlled")}</td>
                            <td>{String(c.protocol ?? "")}</td>
                            <td>
                              <code className="demo-tx">{tx.slice(0, 16)}…</code>
                              <div><a href={`https://stellar.expert/explorer/testnet/tx/${tx}`} target="_blank" rel="noreferrer">Stellar Expert</a></div>
                            </td>
                            <td className="num">{String(c.settlementLedger ?? c.ledger ?? "")}</td>
                            <td><span className={`o-tag ${c.acceptance === "acceptable" ? "good" : "bad"}`}>{String(c.acceptance ?? "")}</span></td>
                            <td>
                              <span className="o-tag good">{String(c.evidenceClass ?? c.provenance ?? "")}</span>
                              {c.serverObserved === true && <div className="small muted">server-observed</div>}
                              {c.merchantSigned === true && <div className="small muted">Ed25519 merchant signed</div>}
                            </td>
                            <td>
                              {stx ? (
                                <>
                                  <code className="demo-tx">{stx.slice(0, 14)}…</code>
                                  <div><a href={`https://stellar.expert/explorer/testnet/tx/${stx}`} target="_blank" rel="noreferrer">Ledger {String(c.sorobanLedger ?? "")}</a></div>
                                </>
                              ) : (
                                <span className="small muted">off-chain only</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {sorobanContractId && activeCommitment && (
                  <div className="demo-verify-box">
                    <strong>Live independent Soroban verification (queries Stellar Testnet RPC directly)</strong>
                    <p className="small muted" style={{ margin: 0 }}>
                      Verify a recorded commitment directly against the deployed Soroban contract without trusting Orbit&apos;s database, or test a tampered hash to confirm rejection.
                    </p>
                    <div className="demo-verify-actions">
                      <button
                        type="button"
                        className="o-btn small"
                        disabled={verifyBusy}
                        onClick={() => void verifyOnSoroban(sorobanContractId, activeCommitment, "Genuine active commitment")}
                      >
                        {verifyBusy ? "Querying Testnet RPC…" : "Verify genuine commitment on Soroban"}
                      </button>
                      <button
                        type="button"
                        className="o-btn secondary small"
                        disabled={verifyBusy}
                        onClick={() => void verifyOnSoroban(sorobanContractId, "f".repeat(64), "Tampered commitment")}
                      >
                        Test tampered commitment
                      </button>
                    </div>
                    {verifyResult && (
                      <div className={`o-alert ${verifyResult.verified ? "good" : "bad"}`} role="status" style={{ margin: 0 }}>
                        <strong>{verifyResult.label}:</strong>{" "}
                        {verifyResult.error
                          ? verifyResult.error
                          : verifyResult.verified
                            ? `VERIFIED ACTIVE on Stellar Testnet (state: ${verifyResult.status?.state}, ledger: ${verifyResult.status?.ledgerSequence}, revision: ${verifyResult.status?.revision}, attester: ${verifyResult.status?.attester?.slice(0, 12)}…)`
                            : `NOT ACTIVE / REJECTED (exists: ${String(verifyResult.status?.exists)}, state: ${verifyResult.status?.state})`}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="o-empty">
                <strong>Controlled testnet evidence is not present in this checkout.</strong> {evidence?.note}
              </div>
            )}
          </div>
        </section>

        <section className="o-section" id="limits">
          <div className="o-wrap">
            <div className="demo-workspace-head">
              <div>
                <h2>Honest boundaries</h2>
                <p>Orbit separates demonstrated capabilities from unproven assumptions.</p>
              </div>
            </div>
            <div className="o-cols">
              <article className="o-col">
                <h3>Hardened central cache vs Orbit</h3>
                <p>When all participants trust a single operator, a hardened centralized cache (Baseline E) achieves the same purchasing decisions at slightly lower cost. Orbit (Baseline F) justifies its small Soroban fee only when organizations require independent verification and tamper-evident revocation.</p>
              </article>
              <article className="o-col">
                <h3>Defense-in-depth, not Sybil immunity</h3>
                <p>Correlated payer detection, self-purchase blocking, per-contributor caps, and concentration penalties bound manipulation, but wallet addresses and org accounts cannot prove independent real-world ownership.</p>
              </article>
              <article className="o-col">
                <h3>Controlled testnet, not commercial proof</h3>
                <p>All live transactions run on Stellar Testnet using team-operated test accounts and $0 mainnet funds. External paid supplier pilots require explicit owner authorization before execution.</p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="o-footer">
        <div className="o-wrap o-footer-inner">
          <div><strong style={{ color: "var(--o-ink)" }}>Orbit</strong> — One agent learns. Every agent benefits.</div>
          <div className="o-status-line">
            <Link href="/">Home</Link>
            <Link href="/demo">Experiment</Link>
            <Link href="/orbit">Procurement workspace</Link>
            <Link href="/explorer">Payment archive</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
