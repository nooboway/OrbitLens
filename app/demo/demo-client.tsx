"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { OrbitNav } from "../orbit/orbit-nav";
import type { ExperimentEvent, ExperimentStreamBundle, StressScenarioId } from "../orbit-lib/experiment-stream";
import "../orbit/orbit.css";
import "./demo.css";

type Json = Record<string, unknown>;

type EvidenceCase = {
  label: string;
  buyerOrg: string;
  agent: string;
  payer?: string;
  supplierId: string;
  protocol: string;
  settlementTxHash: string;
  settlementLedger: number;
  acceptance: string;
  evidenceClass: string;
  serverObserved?: boolean;
  merchantSigned?: boolean;
  evidenceDigest: string;
  sorobanTxHash?: string;
  sorobanLedger?: number;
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
      verificationDemo?: {
        activeCommitment?: string;
        revocation?: { commitment: string; txHash: string; ledger: number; verifiedState: string };
        supersession?: { oldCommitment: string; newCommitment: string; txHash: string; ledger: number; oldState: string; newRevision: number };
      };
    };
    cases?: EvidenceCase[];
  };
};

type SorobanVerifyResp = {
  verified?: boolean;
  error?: string;
  label?: string;
  latencyMs?: number;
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
    return `${neg ? "-" : ""}$${w}${f ? `.${f}` : ""}`;
  } catch {
    return String(micros);
  }
};

const STRESS_SCENARIOS: Array<{ id: StressScenarioId; label: string }> = [
  { id: "unreliable_supplier", label: "Unreliable supplier" },
  { id: "reputation_manipulation", label: "Reputation manipulation" },
  { id: "expired_intelligence", label: "Expired intelligence" },
  { id: "tampered_evidence", label: "Tampered evidence" },
  { id: "revoked_attestation", label: "Revoked attestation" },
  { id: "reliable_cheapest", label: "Reliable cheapest supplier" },
];

function NetworkSvg({
  arm,
  bundle,
  currentEvent,
}: {
  arm: "independent" | "orbit";
  bundle: ExperimentStreamBundle;
  currentEvent: ExperimentEvent | null;
}) {
  const count = bundle.visibleAgents;
  const sups = bundle.suppliers.slice(0, 2);
  const cheap = sups[0];
  const reliable = sups[1] ?? sups[0];
  const activeHere = currentEvent && (currentEvent.arm === arm || currentEvent.arm === "both");
  const activeAgent = activeHere ? currentEvent.agentIndex : 0;
  const evType = activeHere ? currentEvent.type : null;
  const completed = currentEvent?.type === "EXPERIMENT_COMPLETED";
  const abstained = arm === "orbit" && (evType === "AGENT_ABSTAINED" || (completed && bundle.benchmark.strategies.find((s) => s.key === "F")?.acceptable === 0));
  const rejected = arm === "orbit" && evType === "EVIDENCE_REJECTED";

  return (
    <svg
      className="exp-svg"
      viewBox="0 0 460 225"
      role="img"
      aria-label={arm === "independent" ? "Independent agents calibrating suppliers separately" : "Agents sharing verified purchasing intelligence via Orbit"}
    >
      <text x="52" y="18" textAnchor="middle" fill="#42536b" fontSize="10.5" fontWeight="600">Agents</text>
      {arm === "orbit" && (
        <text x="225" y="18" textAnchor="middle" fill="#164bb8" fontSize="10.5" fontWeight="600">Orbit memory</text>
      )}
      <text x="386" y="18" textAnchor="middle" fill="#42536b" fontSize="10.5" fontWeight="600">Suppliers</text>

      {/* Connections */}
      {Array.from({ length: count }, (_, idx) => {
        const i = idx + 1;
        const y = 34 + idx * 36;
        const isCurrent = activeAgent === i;
        const reached = completed || (currentEvent != null && i <= currentEvent.agentIndex);

        if (arm === "independent") {
          return (
            <g key={i}>
              <line
                x1="92"
                y1={y + 12}
                x2="318"
                y2="66"
                stroke={isCurrent && evType === "DELIVERY_REJECTED" ? "#9b1c2c" : reached ? "#d7a79f" : "#dbe3ee"}
                strokeWidth={isCurrent && (evType === "PURCHASE_ATTEMPTED" || evType === "DELIVERY_REJECTED") ? 2.4 : 1.2}
                strokeDasharray="4 3"
              />
              <line
                x1="92"
                y1={y + 14}
                x2="318"
                y2="162"
                stroke={isCurrent && evType === "DELIVERY_ACCEPTED" ? "#08614a" : reached ? "#8fc4b2" : "#dbe3ee"}
                strokeWidth={isCurrent && evType === "DELIVERY_ACCEPTED" ? 2.4 : 1.2}
              />
            </g>
          );
        }

        // Orbit arm: Agent 1 calibrates; Agents 2..N verify through Orbit hub
        return (
          <g key={i}>
            <line
              x1="92"
              y1={y + 13}
              x2="176"
              y2="112"
              stroke={isCurrent ? "#164bb8" : reached ? "#8fb0e3" : "#dbe3ee"}
              strokeWidth={isCurrent ? 2.5 : 1.3}
            />
          </g>
        );
      })}

      {/* Orbit Hub to Suppliers */}
      {arm === "orbit" && (
        <>
          <line
            x1="274"
            y1="96"
            x2="318"
            y2="66"
            stroke={rejected ? "#9b1c2c" : "#d7a79f"}
            strokeWidth={rejected ? 2.6 : 1.2}
            strokeDasharray="4 3"
          />
          <line
            x1="274"
            y1="126"
            x2="318"
            y2="162"
            stroke={abstained ? "#9fb1c7" : "#08614a"}
            strokeWidth={abstained ? 1.2 : 2.6}
          />
          <rect
            x="176"
            y="78"
            width="98"
            height="68"
            rx="10"
            fill={rejected ? "#9b1c2c" : abstained ? "#1e3a5f" : "#0e1a2b"}
          />
          <text x="225" y="103" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="600">Orbit</text>
          <text x="225" y="120" textAnchor="middle" fill="#dbe7f7" fontSize="9.5">
            {rejected ? "Attack blocked" : abstained ? "Abstained safely" : "Verified memory"}
          </text>
          <text x="225" y="134" textAnchor="middle" fill="#8fc4b2" fontSize="9">
            Soroban anchor
          </text>
        </>
      )}

      {/* Agent Nodes */}
      {Array.from({ length: count }, (_, idx) => {
        const i = idx + 1;
        const y = 34 + idx * 36;
        const isCurrent = activeAgent === i;
        return (
          <g key={i}>
            <rect
              x="12"
              y={y}
              width="80"
              height="26"
              rx="6"
              fill={isCurrent ? "#e4edfb" : "#ffffff"}
              stroke={isCurrent ? "#164bb8" : "#9fb1c7"}
              strokeWidth={isCurrent ? 1.8 : 1.2}
            />
            <text x="52" y={y + 17} textAnchor="middle" fill="#0e1a2b" fontSize="11" fontWeight="600">
              Agent {i}
            </text>
          </g>
        );
      })}

      {/* Supplier Nodes */}
      {cheap && (
        <g>
          <rect x="318" y="38" width="130" height="54" rx="8" fill={cheap.reliabilityPct < 60 ? "#fbeeeb" : "#eaf5f1"} stroke={cheap.reliabilityPct < 60 ? "#d7a79f" : "#8fc4b2"} strokeWidth="1.4" />
          <text x="383" y="57" textAnchor="middle" fill="#0e1a2b" fontSize="11" fontWeight="600">
            {cheap.name.split(" (")[0]}
          </text>
          <text x="383" y="73" textAnchor="middle" fill={cheap.reliabilityPct < 60 ? "#9b1c2c" : "#08614a"} fontSize="10">
            {cheap.priceUsd} / {cheap.reliabilityPct}% valid
          </text>
        </g>
      )}
      {reliable && reliable.id !== cheap?.id && (
        <g>
          <rect x="318" y="134" width="130" height="54" rx="8" fill="#eaf5f1" stroke="#8fc4b2" strokeWidth="1.5" />
          <text x="383" y="153" textAnchor="middle" fill="#0e1a2b" fontSize="11" fontWeight="600">
            {reliable.name.split(" (")[0]}
          </text>
          <text x="383" y="169" textAnchor="middle" fill="#08614a" fontSize="10">
            {reliable.priceUsd} / {reliable.reliabilityPct}% valid
          </text>
        </g>
      )}
    </svg>
  );
}

export default function DemoClient() {
  const [scenarioId, setScenarioId] = useState<StressScenarioId>("unreliable_supplier");
  const [workload, setWorkload] = useState("weather");
  const [agents, setAgents] = useState(10);
  const [includeShared, setIncludeShared] = useState(true);
  const [maxAgeSeconds, setMaxAgeSeconds] = useState(3600);
  const [simulateDuplicate, setSimulateDuplicate] = useState(false);

  const [bundle, setBundle] = useState<ExperimentStreamBundle | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(320);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [evidence, setEvidence] = useState<EvidencePayload | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(true);
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(2); // Active Northstar x402 case by default
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<SorobanVerifyResp | null>(null);

  const runTokenRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const loadExperiment = useCallback(
    async (opts: {
      scenarioId?: StressScenarioId;
      workload?: string;
      agents?: number;
      includeShared?: boolean;
      maxAgeSeconds?: number;
      simulateDuplicate?: boolean;
      autoPlay?: boolean;
    } = {}) => {
      clearTimer();
      const token = ++runTokenRef.current;
      setBusy(true);
      setError("");

      const payload: Record<string, unknown> = {
        includeStream: true,
        scenarioId: opts.scenarioId ?? scenarioId,
        agents: opts.agents ?? agents,
        maxAgeSeconds: opts.maxAgeSeconds ?? maxAgeSeconds,
        simulateDuplicate: opts.simulateDuplicate ?? simulateDuplicate,
      };
      if (opts.workload) payload.workload = opts.workload;
      if (opts.includeShared !== undefined) payload.includeShared = opts.includeShared;

      try {
        const res = await fetch("/api/demo/experiment", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (token !== runTokenRef.current) return; // Cancelled by newer interaction
        if (!res.ok) throw Error(json.error || "Experiment failed");
        const stream = json.stream as ExperimentStreamBundle;
        setBundle(stream);
        setWorkload(stream.workload);
        const prefersReduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        if (prefersReduced || speedMs === 0) {
          setStepIdx(Math.max(0, stream.events.length - 1));
          setPlaying(false);
        } else {
          setStepIdx(0);
          setPlaying(opts.autoPlay !== false);
        }
      } catch (e) {
        if (token !== runTokenRef.current) return;
        setError(e instanceof Error ? e.message : "Experiment failed");
      } finally {
        if (token === runTokenRef.current) setBusy(false);
      }
    },
    [scenarioId, agents, maxAgeSeconds, simulateDuplicate, speedMs, clearTimer],
  );

  // Initial load on mount
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => {
    void fetch("/api/demo/evidence")
      .then((r) => r.json())
      .then((j) => setEvidence(j as EvidencePayload))
      .catch(() => setEvidence({ available: false, note: "Controlled evidence endpoint unavailable." }))
      .finally(() => setEvidenceLoading(false));
    void loadExperiment({ scenarioId: "unreliable_supplier", agents: 10, autoPlay: true });
    return () => clearTimer();
  }, []);

  // Deterministic playback timer with strict cleanup
  useEffect(() => {
    clearTimer();
    if (!playing || !bundle || !bundle.events.length) return;
    if (stepIdx >= bundle.events.length - 1) {
      setPlaying(false);
      return;
    }
    if (speedMs === 0) {
      setStepIdx(bundle.events.length - 1);
      setPlaying(false);
      return;
    }
    timerRef.current = setTimeout(() => {
      setStepIdx((prev) => Math.min(bundle.events.length - 1, prev + 1));
    }, speedMs);
    return () => clearTimer();
  }, [playing, stepIdx, bundle, speedMs, clearTimer]);

  async function verifyOnSoroban(contractId: string, commitment: string, label: string) {
    setVerifyBusy(true);
    setVerifyResult(null);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/demo/verify-soroban?contractId=${encodeURIComponent(contractId)}&commitment=${encodeURIComponent(commitment)}`);
      const json = (await res.json()) as SorobanVerifyResp;
      setVerifyResult({ ...json, label, latencyMs: Math.round(performance.now() - t0) });
    } catch {
      setVerifyResult({ error: "Stellar Testnet Soroban RPC is currently unreachable.", label });
    } finally {
      setVerifyBusy(false);
    }
  }

  const events = bundle?.events ?? [];
  const currentEvent = events[Math.min(stepIdx, Math.max(0, events.length - 1))] ?? null;
  const isComplete = Boolean(bundle && stepIdx >= events.length - 1);
  const progressPct = events.length > 1 ? Math.round((stepIdx / (events.length - 1)) * 100) : 0;

  const strategies = bundle?.benchmark.strategies ?? [];
  const maxCpa = Math.max(1, ...strategies.filter((s) => s.costPerAcceptableMicros).map((s) => Number(s.costPerAcceptableMicros)));

  const cases = evidence?.hardened?.cases ?? [];
  const selectedCase = cases[selectedCaseIdx] ?? cases[0] ?? null;
  const sorobanContractId = evidence?.hardened?.soroban?.contractId ?? null;
  const revDemo = evidence?.hardened?.soroban?.verificationDemo?.revocation;
  const supDemo = evidence?.hardened?.soroban?.verificationDemo?.supersession;

  return (
    <div className="orbit-site">
      <OrbitNav current="experiment" />

      <main className="exp-main">
        <div className="o-wrap">
          <div className="exp-top">
            <div>
              <h1>Interactive procurement network</h1>
              <p>Compare independent calibration against Orbit&apos;s verified shared memory using the real decision engine.</p>
            </div>
            <span className="o-tag warn">Deterministic engine replay</span>
          </div>

          {/* Essential controls */}
          <section className="exp-controls" aria-label="Experiment controls">
            <label className="exp-field">
              Purchasing task
              <select
                value={workload}
                onChange={(e) => {
                  const nextW = e.target.value;
                  const nextScen: StressScenarioId = nextW === "extraction" ? "reliable_cheapest" : "unreliable_supplier";
                  setWorkload(nextW);
                  setScenarioId(nextScen);
                  void loadExperiment({ scenarioId: nextScen, workload: nextW, agents, includeShared });
                }}
              >
                <option value="weather">Weather and market data API</option>
                <option value="extraction">Structured extraction API</option>
                <option value="summarize">Summarization API</option>
              </select>
            </label>

            <label className="exp-field" style={{ maxWidth: 180 }}>
              Participating agents
              <select
                value={agents}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setAgents(n);
                  void loadExperiment({ scenarioId, workload, agents: n, includeShared });
                }}
              >
                {[5, 10, 25, 100].map((n) => (
                  <option key={n} value={n}>{n} agents</option>
                ))}
              </select>
            </label>

            <label className="exp-field" style={{ maxWidth: 160 }}>
              Playback speed
              <select value={speedMs} onChange={(e) => setSpeedMs(Number(e.target.value))}>
                <option value={480}>1x (Detailed)</option>
                <option value={260}>2x (Balanced)</option>
                <option value={110}>4x (Fast)</option>
                <option value={0}>Instant</option>
              </select>
            </label>

            <div className="exp-playback">
              <button
                type="button"
                className="o-btn"
                disabled={busy || !bundle}
                onClick={() => {
                  if (!bundle) return;
                  if (isComplete) {
                    setStepIdx(0);
                    setPlaying(true);
                  } else {
                    setPlaying((p) => !p);
                  }
                }}
              >
                {playing ? "Pause" : isComplete ? "Replay experiment" : "Resume"}
              </button>
              <button
                type="button"
                className="o-btn secondary"
                disabled={busy || !bundle}
                onClick={() => {
                  if (!bundle) return;
                  clearTimer();
                  setStepIdx(bundle.events.length - 1);
                  setPlaying(false);
                }}
              >
                Skip to result
              </button>
            </div>
          </section>

          {error && <div className="o-alert bad" role="alert">{error}</div>}

          {/* Side-by-side Procurement Network Visualization */}
          {bundle && currentEvent && (
            <>
              <div className="exp-split">
                <section className="exp-arm" aria-label="Independent agents">
                  <div className="exp-arm-head">
                    <h2>Independent agents</h2>
                    <span className="o-tag">Baseline C</span>
                  </div>
                  <p className="exp-arm-sub">
                    Each agent pays to calibrate every supplier on its own.
                    {bundle.totalAgents > bundle.visibleAgents ? ` Showing ${bundle.visibleAgents} representative agents of ${bundle.totalAgents} participants.` : ""}
                  </p>
                  <NetworkSvg arm="independent" bundle={bundle} currentEvent={currentEvent} />
                  <div className="exp-metrics">
                    <div className="exp-metric"><span>Total spend</span><strong>{money(currentEvent.independent.totalSpendMicros)}</strong></div>
                    <div className="exp-metric"><span>Calibration spend</span><strong>{money(currentEvent.independent.calibrationMicros)}</strong></div>
                    <div className="exp-metric"><span>Cost / acceptable</span><strong>{currentEvent.independent.costPerAcceptableUsd}</strong></div>
                    <div className="exp-metric is-good"><span>Successful</span><strong>{currentEvent.independent.acceptable}</strong></div>
                    <div className="exp-metric is-bad"><span>Failed</span><strong>{currentEvent.independent.failed}</strong></div>
                    <div className="exp-metric"><span>Shared reused</span><strong>0</strong></div>
                  </div>
                </section>

                <section className="exp-arm is-orbit" aria-label="Agents using Orbit">
                  <div className="exp-arm-head">
                    <h2>Agents using Orbit</h2>
                    <span className="o-tag good">Baseline F</span>
                  </div>
                  <p className="exp-arm-sub">
                    Agents reuse verified, fresh, non-revoked purchasing observations.
                    {bundle.totalAgents > bundle.visibleAgents ? ` Showing ${bundle.visibleAgents} representative agents of ${bundle.totalAgents} participants.` : ""}
                  </p>
                  <NetworkSvg arm="orbit" bundle={bundle} currentEvent={currentEvent} />
                  <div className="exp-metrics">
                    <div className="exp-metric"><span>Total spend</span><strong>{money(currentEvent.orbit.totalSpendMicros)}</strong></div>
                    <div className="exp-metric"><span>Calibration spend</span><strong>{money(currentEvent.orbit.calibrationMicros)}</strong></div>
                    <div className="exp-metric is-good"><span>Cost / acceptable</span><strong>{currentEvent.orbit.costPerAcceptableUsd}</strong></div>
                    <div className="exp-metric is-good"><span>Successful</span><strong>{currentEvent.orbit.acceptable}</strong></div>
                    <div className="exp-metric is-bad"><span>Failed</span><strong>{currentEvent.orbit.failed}</strong></div>
                    <div className="exp-metric"><span>Shared reused</span><strong>{currentEvent.orbit.sharedReused}</strong></div>
                  </div>
                </section>
              </div>

              {/* Engine Event Readout & Progress */}
              <div className="exp-status-bar" aria-live="polite">
                <div className="exp-status-top">
                  <div>
                    <span className="o-tag" style={{ marginRight: 8 }}>{currentEvent.type}</span>
                    <span>{currentEvent.summary}</span>
                  </div>
                  <span className="o-fine">Event {stepIdx + 1} of {events.length} ({progressPct}%)</span>
                </div>
                <div className="exp-progress-track">
                  <div className="exp-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              {/* Result Takeaway */}
              {isComplete && (
                <div className="exp-takeaway" role="status">
                  <strong>Result:</strong> {bundle.takeaway}
                </div>
              )}

              {/* Phase E: Intuitive Adversarial Stress-Testing */}
              <section className="exp-section" id="stress-test" aria-labelledby="stress-title">
                <div className="exp-section-head">
                  <div>
                    <h2 id="stress-title">Stress-test Orbit&apos;s resilience</h2>
                    <p>Introduce real failure modes, Sybil manipulation, expired or revoked attestations, and no-benefit workloads.</p>
                  </div>
                </div>
                <div className="exp-scenario-strip">
                  {STRESS_SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="exp-scenario-btn"
                      aria-pressed={scenarioId === s.id}
                      disabled={busy}
                      onClick={() => {
                        setScenarioId(s.id);
                        void loadExperiment({ scenarioId: s.id, agents, autoPlay: true });
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="exp-impact-grid">
                  <div className="exp-impact-item"><strong>What changed</strong><p>{bundle.impact.whatChanged}</p></div>
                  <div className="exp-impact-item"><strong>Affected agents</strong><p>{bundle.impact.affectedAgents}</p></div>
                  <div className="exp-impact-item"><strong>What Orbit detected</strong><p>{bundle.impact.whatOrbitDetected}</p></div>
                  <div className="exp-impact-item"><strong>Ineligible evidence</strong><p>{bundle.impact.ineligibleEvidence}</p></div>
                  <div className="exp-impact-item"><strong>Decision response</strong><p>{bundle.impact.decisionResponse}</p></div>
                  <div className="exp-impact-item"><strong>Economic and operational trade-off</strong><p>{bundle.impact.tradeOff}</p></div>
                </div>
              </section>

              {/* Phase D: Progressive Disclosure — Advanced Settings & Six-Baseline Benchmark (A-F) */}
              <details className="exp-advanced">
                <summary>Advanced comparison (all six baselines A through F) and configuration</summary>
                <div className="exp-advanced-body">
                  <div className="exp-adv-controls">
                    <label className="exp-field">
                      Evidence freshness window (seconds)
                      <input
                        type="number"
                        min={60}
                        max={86400}
                        value={maxAgeSeconds}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 3600;
                          setMaxAgeSeconds(v);
                          void loadExperiment({ scenarioId, workload, agents, includeShared, maxAgeSeconds: v, simulateDuplicate });
                        }}
                      />
                    </label>
                    <label className="exp-check-label">
                      <input
                        type="checkbox"
                        checked={includeShared}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setIncludeShared(next);
                          void loadExperiment({ scenarioId, workload, agents, includeShared: next, maxAgeSeconds, simulateDuplicate });
                        }}
                      />
                      Enable shared intelligence for Orbit
                    </label>
                    <label className="exp-check-label">
                      <input
                        type="checkbox"
                        checked={simulateDuplicate}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setSimulateDuplicate(next);
                          void loadExperiment({ scenarioId, workload, agents, includeShared, maxAgeSeconds, simulateDuplicate: next });
                        }}
                      />
                      Inject duplicate settlement replay
                    </label>
                  </div>

                  <div>
                    <h3 style={{ marginBottom: 8 }}>Six-baseline benchmark (A through F)</h3>
                    <p className="o-fine" style={{ marginBottom: 12 }}>
                      {bundle.benchmark.honestEFComparison.note} Soroban anchors tamper-evident commitments and revocation state; it does not prove truthfulness of arbitrary off-chain responses.
                    </p>
                    <div className="exp-bars" style={{ marginBottom: 14 }}>
                      {strategies.map((s) => (
                        <div key={s.name} className="exp-bar-row">
                          <div>{s.name.split(":")[0]} ({s.key})</div>
                          <div className="exp-bar-track">
                            <div
                              className={`exp-bar-fill ${s.key === "F" ? "is-f" : s.key === "E" ? "is-e" : s.key === "C" ? "is-c" : ""}`}
                              style={{ width: s.costPerAcceptableMicros ? `${Math.max(2, (Number(s.costPerAcceptableMicros) / maxCpa) * 100)}%` : "0%" }}
                            />
                          </div>
                          <div className="exp-bar-val">{s.costPerAcceptableUsd}</div>
                        </div>
                      ))}
                    </div>
                    <div className="exp-table-wrap">
                      <table className="exp-table">
                        <thead>
                          <tr>
                            <th>Strategy</th>
                            <th>Total cost</th>
                            <th>Cost / acceptable</th>
                            <th>Verify + Registry</th>
                            <th>Accepted / Abstained</th>
                            <th>Operator dependence</th>
                            <th>Portable verify</th>
                          </tr>
                        </thead>
                        <tbody>
                          {strategies.map((s) => (
                            <tr key={s.name} className={s.key === "F" || s.key === "E" ? "is-highlight" : ""}>
                              <td><strong>{s.name}</strong><div className="o-fine">{s.description}</div></td>
                              <td>{money(s.totalCostMicros)}</td>
                              <td>{s.costPerAcceptableUsd}</td>
                              <td>{money((BigInt(s.verificationOverheadMicros || "0") + BigInt(s.registryOverheadMicros || "0")).toString())}</td>
                              <td>{s.acceptable} / {s.abstentions}</td>
                              <td>{s.trustedOperatorDependence ?? "—"}</td>
                              <td>{s.independentVerification ? <span className="o-tag good">Yes (Soroban)</span> : <span className="o-tag">No</span>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </details>
            </>
          )}
        </div>

        {/* Phase F: Genuine Stellar Testnet Evidence Lifecycle & One-Click Live Soroban Verification */}
        <section className="exp-evidence-band" id="evidence" aria-labelledby="stellar-evidence-title">
          <div className="o-wrap">
            <div className="exp-section-head">
              <div>
                <h2 id="stellar-evidence-title">Genuine Stellar Testnet and Soroban verification</h2>
                <p>
                  Separate from the deterministic replay above: inspect real controlled Stellar Testnet purchases (x402 and MPP) and query our deployed Soroban contract directly on live Testnet RPC with zero wallet required.
                </p>
              </div>
              <span className="o-tag good">Recorded Testnet + Live RPC</span>
            </div>

            <ol className="o-lifecycle-row" style={{ listStyle: "none", padding: 0 }} aria-label="Evidence verification lifecycle">
              <li className="o-lifecycle-step"><strong>1. Request</strong><span>Frozen acceptance criteria</span></li>
              <li className="o-lifecycle-step"><strong>2. Payment</strong><span>x402 / MPP native XLM transfer</span></li>
              <li className="o-lifecycle-step"><strong>3. Response</strong><span>Server-observed raw bytes</span></li>
              <li className="o-lifecycle-step"><strong>4. Validation</strong><span>Deterministic delivery verdict</span></li>
              <li className="o-lifecycle-step"><strong>5. Soroban</strong><span>Commitment on Testnet ledger</span></li>
              <li className="o-lifecycle-step"><strong>6. Reuse</strong><span>Portable across organizations</span></li>
            </ol>

            {evidenceLoading ? (
              <div className="o-empty" role="status">
                <strong>Loading verified Stellar Testnet evidence…</strong> Fetching recorded x402/MPP settlements and Soroban contract metadata.
              </div>
            ) : evidence?.available && cases.length > 0 && selectedCase ? (
              <>
                <div className="exp-case-list">
                  {cases.map((c, idx) => (
                    <button
                      key={c.settlementTxHash}
                      type="button"
                      className="exp-case-btn"
                      aria-pressed={selectedCaseIdx === idx}
                      onClick={() => {
                        setSelectedCaseIdx(idx);
                        setVerifyResult(null);
                      }}
                    >
                      <strong>{c.buyerOrg === "org-alpha" ? "Agent A" : "Agent B"} ({c.protocol.toUpperCase()})</strong>
                      <span>{c.supplierId}</span>
                      <span className={`o-tag ${c.acceptance === "acceptable" ? "good" : "bad"}`} style={{ width: "fit-content", marginTop: 2 }}>
                        {c.acceptance}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="exp-inspector">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <strong>{selectedCase.label}</strong>
                    <span className="o-tag good">{selectedCase.evidenceClass}</span>
                  </div>

                  <dl className="exp-kv-grid">
                    <div>
                      <dt>Settlement transaction (Stellar Testnet)</dt>
                      <dd>
                        <code>{selectedCase.settlementTxHash}</code>{" "}
                        <a href={`https://stellar.expert/explorer/testnet/tx/${selectedCase.settlementTxHash}`} target="_blank" rel="noreferrer">View on Stellar Expert</a>
                      </dd>
                    </div>
                    <div>
                      <dt>Settlement ledger and native amount</dt>
                      <dd>
                        Ledger {selectedCase.settlementLedger} ({selectedCase.protocol === "mpp" ? "20,000 stroops = 0.002 XLM" : "30,000 stroops = 0.003 XLM"}; native testnet XLM, not USD)
                      </dd>
                    </div>
                    <div>
                      <dt>Evidence commitment digest (SHA-256)</dt>
                      <dd><code>{selectedCase.evidenceDigest}</code></dd>
                    </div>
                    <div>
                      <dt>Soroban registry contract and anchor</dt>
                      <dd>
                        {sorobanContractId && (
                          <a href={`https://stellar.expert/explorer/testnet/contract/${sorobanContractId}`} target="_blank" rel="noreferrer">
                            <code>{sorobanContractId}</code>
                          </a>
                        )}
                        {selectedCase.sorobanLedger ? ` (Anchored at ledger ${selectedCase.sorobanLedger})` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt>Authenticity classification</dt>
                      <dd>Server-observed: {selectedCase.serverObserved ? "Yes" : "No"} | Ed25519 merchant signed: {selectedCase.merchantSigned ? "Yes" : "No"}</dd>
                    </div>
                    <div>
                      <dt>Lifecycle state notes</dt>
                      <dd>
                        {revDemo && selectedCase.evidenceDigest === revDemo.commitment
                          ? `Revoked on-chain at ledger ${revDemo.ledger} (tx ${revDemo.txHash.slice(0, 14)}…)`
                          : supDemo && selectedCase.evidenceDigest === supDemo.oldCommitment
                            ? `Superseded on-chain at ledger ${supDemo.ledger} -> revision ${supDemo.newRevision}`
                            : "Active on Stellar Testnet Soroban registry"}
                      </dd>
                    </div>
                  </dl>

                  {sorobanContractId && (
                    <div className="exp-verify-panel">
                      <strong>One-click independent Soroban verification (live Testnet RPC)</strong>
                      <p className="o-fine" style={{ margin: 0 }}>
                        Queries <code>https://soroban-testnet.stellar.org</code> directly without trusting Orbit&apos;s database. Confirms on-chain registration, attester, and active/revoked/superseded state.
                      </p>
                      <div className="exp-verify-actions">
                        <button
                          type="button"
                          className="o-btn small"
                          disabled={verifyBusy}
                          onClick={() => void verifyOnSoroban(sorobanContractId, selectedCase.evidenceDigest, "Selected observation commitment")}
                        >
                          {verifyBusy ? "Querying Testnet RPC…" : "Verify selected commitment on Soroban"}
                        </button>
                        <button
                          type="button"
                          className="o-btn secondary small"
                          disabled={verifyBusy}
                          onClick={() => void verifyOnSoroban(sorobanContractId, "f".repeat(64), "Altered commitment (tamper test)")}
                        >
                          Test altered commitment
                        </button>
                      </div>
                      {verifyResult && (
                        <div className={`o-alert ${verifyResult.verified ? "good" : "bad"}`} role="status" style={{ margin: 0 }}>
                          <strong>{verifyResult.label}:</strong>{" "}
                          {verifyResult.error
                            ? verifyResult.error
                            : verifyResult.verified
                              ? `VERIFIED ACTIVE on live Stellar Testnet RPC (state: ${verifyResult.status?.state}, ledger: ${verifyResult.status?.ledgerSequence}, revision: ${verifyResult.status?.revision}, attester: ${verifyResult.status?.attester?.slice(0, 14)}…, ${verifyResult.latencyMs ?? 0}ms)`
                              : `NOT ACTIVE / REJECTED by Soroban registry (exists: ${String(verifyResult.status?.exists)}, state: ${verifyResult.status?.state}, ${verifyResult.latencyMs ?? 0}ms)`}
                        </div>
                      )}
                      <details>
                        <summary style={{ cursor: "pointer", fontSize: 13, color: "var(--o-muted)" }}>Independent CLI verification command</summary>
                        <pre style={{ marginTop: 8, background: "#0e1a2b", color: "#eef4fb", padding: 10, borderRadius: 6, fontSize: 12, overflowX: "auto" }}>
                          node scripts/orbit-verify-soroban.mjs docs/orbit/final-hardening/evidence/sample-evidence-bundle.json
                        </pre>
                      </details>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="o-empty">
                <strong>Controlled testnet evidence is unavailable in this checkout.</strong> {evidence?.note}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="o-footer">
        <div className="o-wrap o-footer-inner">
          <div><strong style={{ color: "var(--o-ink)" }}>Orbit</strong> — One agent learns. Every agent benefits.</div>
          <div className="o-status-line">
            <Link href="/">Home</Link>
            <Link href="/demo">Experiment</Link>
            <Link href="/orbit">Workspace</Link>
            <Link href="/about">About</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
