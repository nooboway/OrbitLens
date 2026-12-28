"use client";
import Link from "next/link";
import { OrbitNav } from "./orbit-nav";
import "./orbit.css";

function HeroCollectiveDiagram() {
  return (
    <aside className="o-hero-visual" aria-label="Collective procurement intelligence diagram">
      <div className="o-visual-head">
        <span className="o-visual-title">Shared procurement memory (Benchmark replay)</span>
        <span className="o-tag">Weather workload, 100 agents</span>
      </div>

      <svg
        className="o-visual-svg"
        viewBox="0 0 560 300"
        role="img"
        aria-label="Agent A calibrates Atlas Weather and Northstar Weather, shares verified Stellar outcomes into Orbit, and Agents B through D route directly to Northstar Weather."
      >
        {/* Subtle column headers */}
        <text x="58" y="22" textAnchor="middle" fill="#42536b" fontSize="11.5" fontWeight="600">Autonomous agents</text>
        <text x="275" y="22" textAnchor="middle" fill="#164bb8" fontSize="11.5" fontWeight="600">Orbit verified memory</text>
        <text x="478" y="22" textAnchor="middle" fill="#42536b" fontSize="11.5" fontWeight="600">Service endpoints</text>

        {/* Agent A calibration edges */}
        <path d="M 102 68 C 195 68, 300 72, 396 84" fill="none" stroke="#9b1c2c" strokeWidth="2" strokeDasharray="5 4" />
        <path d="M 102 74 C 155 74, 175 128, 212 138" fill="none" stroke="#164bb8" strokeWidth="2.2" />

        {/* Orbit to reliable supplier */}
        <path d="M 338 148 C 365 148, 372 214, 396 214" fill="none" stroke="#08614a" strokeWidth="2.6" />

        {/* Agents B, C, D reusing Orbit intelligence */}
        <path d="M 102 138 L 212 146" fill="none" stroke="#164bb8" strokeWidth="2.2" />
        <path d="M 102 204 C 155 204, 172 162, 212 156" fill="none" stroke="#164bb8" strokeWidth="2.2" />
        <path d="M 102 266 C 165 266, 182 172, 212 166" fill="none" stroke="#164bb8" strokeWidth="2.2" />

        {/* Agent nodes */}
        {[
          { y: 48, label: "Agent A", sub: "Calibrates once", fill: "#e4edfb", stroke: "#164bb8" },
          { y: 116, label: "Agent B", sub: "Reuses evidence", fill: "#ffffff", stroke: "#9fb1c7" },
          { y: 184, label: "Agent C", sub: "Reuses evidence", fill: "#ffffff", stroke: "#9fb1c7" },
          { y: 246, label: "Agent D", sub: "Reuses evidence", fill: "#ffffff", stroke: "#9fb1c7" },
        ].map((a) => (
          <g key={a.label}>
            <rect x="12" y={a.y} width="90" height="42" rx="8" fill={a.fill} stroke={a.stroke} strokeWidth="1.4" />
            <text x="57" y={a.y + 18} textAnchor="middle" fill="#0e1a2b" fontSize="12" fontWeight="600">{a.label}</text>
            <text x="57" y={a.y + 33} textAnchor="middle" fill="#42536b" fontSize="10">{a.sub}</text>
          </g>
        ))}

        {/* Central Orbit Hub */}
        <rect x="212" y="106" width="126" height="84" rx="12" fill="#0e1a2b" />
        <text x="275" y="132" textAnchor="middle" fill="#ffffff" fontSize="13.5" fontWeight="600">Orbit Registry</text>
        <text x="275" y="151" textAnchor="middle" fill="#c9d5e4" fontSize="10.5">Server-observed</text>
        <text x="275" y="166" textAnchor="middle" fill="#c9d5e4" fontSize="10.5">Soroban anchored</text>
        <text x="275" y="181" textAnchor="middle" fill="#8fc4b2" fontSize="10">CDOOJJ…SOH</text>

        {/* Supplier 1: Flaky cheap */}
        <rect x="396" y="54" width="152" height="62" rx="8" fill="#fbeeeb" stroke="#d7a79f" strokeWidth="1.4" />
        <text x="472" y="75" textAnchor="middle" fill="#0e1a2b" fontSize="12" fontWeight="600">Atlas Weather</text>
        <text x="472" y="92" textAnchor="middle" fill="#9b1c2c" fontSize="10.5">$0.001 — 30% valid</text>
        <text x="472" y="107" textAnchor="middle" fill="#9b1c2c" fontSize="10">Avoided by Agents B–D</text>

        {/* Supplier 2: Reliable */}
        <rect x="396" y="182" width="152" height="68" rx="8" fill="#eaf5f1" stroke="#8fc4b2" strokeWidth="1.6" />
        <text x="472" y="204" textAnchor="middle" fill="#0e1a2b" fontSize="12" fontWeight="600">Northstar Weather</text>
        <text x="472" y="221" textAnchor="middle" fill="#08614a" fontSize="10.5">$0.0015 — 95% valid</text>
        <text x="472" y="238" textAnchor="middle" fill="#08614a" fontSize="10">Selected via shared memory</text>
      </svg>

      <div className="o-visual-metrics">
        <div className="o-visual-metric">
          <span>Deterministic 100-agent weather benchmark</span>
          <strong>87.6% lower cost per acceptable outcome</strong>
        </div>
        <div className="o-visual-metric">
          <span>Break-even point</span>
          <strong>2 agents</strong>
        </div>
        <div className="o-visual-metric">
          <span>Stellar Testnet proof</span>
          <strong>5 signed txs + Soroban</strong>
        </div>
      </div>
    </aside>
  );
}

export default function OrbitLanding() {
  return (
    <div className="orbit-site">
      <OrbitNav current="home" />

      <main>
        {/* 1. Hero and interactive entry point */}
        <section className="o-hero o-hero-compact">
          <div className="o-wrap o-hero-grid">
            <div>
              <h1>One agent learns. Every agent benefits.</h1>
              <p className="o-lede">
                Give autonomous agents a shared memory of verified purchases, so they can buy smarter without paying to rediscover the same suppliers.
              </p>
              <div className="o-actions">
                <Link href="/demo" className="o-btn">
                  Launch experiment
                </Link>
                <Link href="/orbit" className="o-btn secondary">
                  Try procurement workspace
                </Link>
                <Link href="/demo#evidence" className="o-btn secondary">
                  Verify Stellar evidence
                </Link>
              </div>
              <p className="o-fine" style={{ marginTop: 14 }}>
                Launch experiment runs the public benchmark network; Try procurement workspace exercises the operational approval and validation lifecycle; Verify Stellar evidence queries Soroban Testnet live.
              </p>
            </div>
            <HeroCollectiveDiagram />
          </div>
        </section>

        {/* 2. The problem of repeated supplier calibration */}
        <section className="o-section o-band-alt" aria-labelledby="problem-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="problem-title">A settled payment does not prove a usable delivery.</h2>
              <p>
                Machine-payable APIs settle on Stellar in seconds, but cheap endpoints frequently return broken or incomplete data. Without shared verified history, every autonomous agent pays the same calibration tax.
              </p>
            </div>
            <div className="o-compare-two">
              <article className="o-compare-card">
                <h3>Independent agents</h3>
                <p>Each agent probes every supplier on its own, absorbs repeated failed deliveries, and keeps its findings locked inside a private silo.</p>
                <p className="o-fine" style={{ margin: 0 }}>100-agent synthetic weather benchmark: $23.04 total spend ($0.013756 per acceptable outcome).</p>
              </article>
              <article className="o-compare-card is-orbit">
                <h3>Agents using Orbit</h3>
                <p>Verified server-observed outcomes enter shared intelligence with Soroban commitment anchors, letting downstream agents route straight to reliable suppliers or safely abstain when history is stale.</p>
                <p className="o-fine" style={{ margin: 0 }}>Same benchmark: $3.24 total spend ($0.001706 per acceptable outcome). Hardened central cache is ~0.78% cheaper; Orbit adds cross-org portability.</p>
              </article>
            </div>
          </div>
        </section>

        {/* 3. How Orbit changes purchasing decisions */}
        <section className="o-section" id="how" aria-labelledby="how-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="how-title">How Orbit turns purchases into portable intelligence</h2>
              <p>Payment execution, delivery validation, and on-chain commitment remain cleanly separated.</p>
            </div>
            <div className="o-cols">
              <article className="o-col">
                <h3>Observe without custody</h3>
                <p>Buyers sign x402 or MPP payment credentials locally while Orbit fetches the supplier response directly, verifies Stellar settlement on RPC, and runs frozen acceptance criteria.</p>
              </article>
              <article className="o-col">
                <h3>Anchor commitments on Soroban</h3>
                <p>Private payloads stay off-chain. Only canonical evidence commitments, attester keys, and revocation state are registered on Stellar Testnet for independent verification.</p>
              </article>
              <article className="o-col">
                <h3>Protect downstream decisions</h3>
                <p>Correlated-payer clustering, self-purchase blocking, per-contributor caps, freshness cutoffs, and conflict detection keep manipulated or expired history out of supplier rankings.</p>
              </article>
            </div>
          </div>
        </section>

        {/* 4. Genuine Stellar evidence */}
        <section className="o-section o-band-alt" id="evidence" aria-labelledby="evidence-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="evidence-title">Genuine Stellar Testnet and Soroban verification</h2>
              <p>
                Five controlled Testnet purchases (x402 and MPP, ledgers 6468039–6468053) executed through Orbit&apos;s server-observed path, signed with Ed25519 merchant keys, and anchored in Soroban contract <code>CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH</code>.
              </p>
            </div>
            <ol className="o-lifecycle-row" style={{ listStyle: "none", padding: 0 }} aria-label="Purchasing verification lifecycle">
              <li className="o-lifecycle-step"><strong>Request</strong><span>Requisition and frozen criteria</span></li>
              <li className="o-lifecycle-step"><strong>Payment</strong><span>x402 or MPP Stellar transfer</span></li>
              <li className="o-lifecycle-step"><strong>Response</strong><span>Direct server-observed bytes</span></li>
              <li className="o-lifecycle-step"><strong>Validation</strong><span>Deterministic acceptance check</span></li>
              <li className="o-lifecycle-step"><strong>Soroban</strong><span>On-chain commitment and TTL</span></li>
              <li className="o-lifecycle-step"><strong>Reuse</strong><span>Eligible for other org agents</span></li>
            </ol>
            <div className="o-actions">
              <Link href="/demo#evidence" className="o-btn">
                Verify live on Stellar Testnet
              </Link>
              <Link href="/demo" className="o-btn secondary">
                Launch experiment
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Developer integration */}
        <section className="o-section" id="developers" aria-labelledby="dev-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="dev-title">Verify or integrate in minutes</h2>
              <p>Every benchmark, adversarial test, and Soroban verification check runs locally with no funded wallet.</p>
            </div>
            <div className="o-code-grid">
              <div className="o-code-box">
                <strong>Independently verify a Soroban commitment (zero database)</strong>
                <pre>{`node scripts/orbit-verify-soroban.mjs \\
  docs/orbit/final-hardening/evidence/sample-evidence-bundle.json`}</pre>
              </div>
              <div className="o-code-box">
                <strong>Run the local interactive demo and full test suite</strong>
                <pre>{`npm ci && npm run build && npm start
node --test orbit-hardening-test.mjs`}</pre>
              </div>
            </div>
            <div className="o-actions" style={{ marginTop: 18 }}>
              <a href="https://github.com/nooboway/OrbitLens" target="_blank" rel="noreferrer" className="o-btn">
                View source on GitHub
              </a>
              <a href="https://github.com/nooboway/OrbitLens/releases/tag/orbit-v1.0.0-rc1" target="_blank" rel="noreferrer" className="o-btn secondary">
                Release tag (orbit-v1.0.0-rc1)
              </a>
              <Link href="/orbit" className="o-btn secondary">
                Try procurement workspace
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="o-footer">
        <div className="o-wrap o-footer-inner">
          <div><strong style={{ color: "var(--o-ink)" }}>Orbit</strong> — Collective procurement intelligence for autonomous agents.</div>
          <div className="o-status-line">
            <Link href="/demo">Experiment</Link>
            <Link href="/demo#evidence">Stellar evidence</Link>
            <Link href="/orbit">Workspace</Link>
            <Link href="/about">About</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
