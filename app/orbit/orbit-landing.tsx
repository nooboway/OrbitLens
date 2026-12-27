"use client";
import Link from "next/link";
import { useState } from "react";
import "./orbit.css";

function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.6">
      <circle cx="22" cy="22" r="13" />
      <ellipse cx="22" cy="22" rx="20" ry="7" transform="rotate(-35 22 22)" />
      <circle cx="22" cy="22" r="3" fill="currentColor" />
    </svg>
  );
}

export default function OrbitLanding() {
  const [step, setStep] = useState(3);
  const steps = [
    ["Request", "The buyer requested /mpp/invalid from the weather service."],
    ["Challenge", "The service requested 0.001 XLM for a forecast."],
    ["Settlement", "Stellar ledger 6270219 confirms the exact transfer."],
    ["Delivery", "The client received a response, but it failed the forecast check."],
  ];
  return (
    <div className="orbit-site">
      <header className="o-header">
        <div className="o-wrap o-header-inner">
          <Link href="/" className="o-brand" aria-label="Orbit home">
            <Mark /> Orbit
          </Link>
          <nav className="o-nav" aria-label="Primary">
            <Link href="/demo">Experiment</Link>
            <a href="#how">How it works</a>
            <a href="#economics">Economics</a>
            <a href="#evidence">Evidence</a>
            <Link href="/orbit">Workspace</Link>
            <Link href="/explorer">Payment archive</Link>
          </nav>
          <Link href="/demo" className="o-btn">
            Run experiment
          </Link>
        </div>
      </header>

      <main>
        <section className="o-hero">
          <div className="o-wrap o-hero-grid">
            <div>
              <h1>Why should a thousand AI agents pay to learn the same thing?</h1>
              <p className="o-lede">
                Orbit turns verified purchases into collective procurement intelligence. When one agent verifies that a supplier delivered an acceptable result on Stellar, compatible agents can reuse that evidence instead of paying to evaluate the same supplier again. What one agent learns, every agent benefits from.
              </p>
              <div className="o-actions">
                <Link href="/demo" className="o-btn">
                  Run experiment
                </Link>
                <Link href="/orbit" className="o-btn secondary">
                  Open the procurement workspace
                </Link>
              </div>
              <p className="o-fine" style={{ marginTop: 18 }}>
                Stellar settlement evidence + server-side delivery validation. Collective evidence is scoped, fresh, deduplicated and provenance-labelled. No wallet custody. No invented supplier scores.
              </p>
            </div>
            <aside className="o-card o-example" id="economics" aria-labelledby="example-title">
              <h2 id="example-title">Why the cheapest call can cost more</h2>
              <p className="o-example-note">Illustrative calculation from Orbit&apos;s decision model. Not a live supplier quote.</p>
              <dl className="o-calc">
                <div>
                  <dt>Offer price</dt>
                  <dd>$0.005 per attempt</dd>
                </div>
                <div>
                  <dt>Observed outcomes</dt>
                  <dd>8 acceptable, 2 invalid</dd>
                </div>
                <div>
                  <dt>Conservative acceptable probability (95% Wilson lower bound)</dt>
                  <dd>0.490</dd>
                </div>
                <div>
                  <dt>Unproven offer at $0.001</dt>
                  <dd>INSUFFICIENT_EVIDENCE</dd>
                </div>
                <div>
                  <dt>Estimated cost per acceptable outcome</dt>
                  <dd className="emphasis">about $0.0102</dd>
                </div>
              </dl>
              <p className="o-fine" style={{ margin: "14px 0 0" }}>
                A supplier with no server-validated outcome evidence receives no performance percentage. Orbit reports the gap and only uses unproven suppliers under an explicit, capped exploration policy and approval. This example is illustrative, not a measured saving.
              </p>
            </aside>
          </div>
        </section>

        <section className="o-section" aria-labelledby="problem-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="problem-title">A settled payment is not a successful purchase.</h2>
              <p>
                Agents buy machine services such as page extraction, document processing, search and structured data. A call can settle on-chain and still return invalid or unusable output. Retrying a cheap but unreliable supplier can cost more than paying a reliable one once. Orbit makes that trade-off explicit and measurable.
              </p>
            </div>
            <div className="o-cols">
              <article className="o-col">
                <h3>Which supplier?</h3>
                <p>Compare eligible offers by expected cost per acceptable outcome, using capability-specific delivery evidence and uncertainty intervals.</p>
              </article>
              <article className="o-col">
                <h3>How much may be spent?</h3>
                <p>Turn a requirement into an authorized purchase order with budgets, approval thresholds, retry limits and supplier constraints enforced before payment.</p>
              </article>
              <article className="o-col">
                <h3>Did it actually work?</h3>
                <p>Link each purchase to independent Stellar settlement evidence and a delivery acceptance verdict, then update supplier performance and savings.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="o-section" aria-labelledby="users-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="users-title">Who uses Orbit, and what it buys</h2>
              <p>
                Orbit is for teams that let autonomous agents buy digital services on their behalf and need to know that the money produced a usable result. It buys machine-readable services such as current weather data, structured web or document extraction, search, and summarization.
              </p>
            </div>
            <div className="o-cols">
              <article className="o-col">
                <h3>Autonomous buying agents</h3>
                <p>Agents get a requirement, a budget and a policy instead of a list of unvetted endpoints. Orbit returns eligible offers, the evidence behind a recommendation, and a purchase order the agent can execute within limits.</p>
              </article>
              <article className="o-col">
                <h3>Operations and procurement teams</h3>
                <p>Teams set per-purchase ceilings, daily organization and supplier budgets, approval thresholds and accepted suppliers. They can inspect why each offer was chosen or rejected and what a purchase actually delivered.</p>
              </article>
              <article className="o-col">
                <h3>What counts as success</h3>
                <p>Not a settled payment. Orbit independently verifies the Stellar transfer, then runs the acceptance criteria frozen before authorization against the returned response. Only server-validated outcomes count toward future supplier rankings.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="o-section" id="how" aria-labelledby="how-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="how-title">From a purchasing requirement to a verified outcome</h2>
              <p>Orbit keeps payment execution, settlement verification and delivery evaluation as separate facts. A valid transfer does not prove the purchased service was acceptable.</p>
            </div>
            <ol className="o-steps-list">
              <li>
                <div>
                  <h3>State the requirement</h3>
                  <p>Define the capability, input, budget, acceptance criteria and policy constraints.</p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Find and filter offers</h3>
                  <p>Discover candidate suppliers, normalize prices and fees, and reject ineligible offers before ranking them.</p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Evaluate the economics</h3>
                  <p>Estimate expected cost per acceptable outcome with observed outcomes, confirmed refunds, retry limits and statistical uncertainty.</p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Authorize and execute</h3>
                  <p>Create a scoped purchase order, require approval when policy demands it, validate payment terms and reserve budget atomically.</p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Verify and learn</h3>
                  <p>Independently verify settlement on Stellar and run the frozen acceptance criteria through Orbit&apos;s bounded server-side validator, recording response digests, status, content type, size and latency. Only server-validated outcomes update authoritative supplier performance; savings are claimed only from observed comparable outcomes.</p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="o-evidence-band" id="evidence" aria-labelledby="evidence-title">
          <div className="o-wrap o-evidence-grid">
            <div>
              <h2 id="evidence-title">Evidence you can inspect</h2>
              <p>
                Orbit builds on the OrbitLens payment evidence model: a payment request, a protocol challenge, a Stellar settlement and a client delivery verdict are recorded separately. Payment DNA remains available as supporting evidence, not as the product&apos;s central identity.
              </p>
              <div className="o-actions">
                <Link href="/payments/2cfd9c64-5482-4107-baad-6d7335532455" className="o-btn">
                  Explore a real payment
                </Link>
                <Link href="/explorer" className="o-btn secondary">
                  Explore payments
                </Link>
              </div>
            </div>
            <section className="o-card o-replay" aria-label="Historical payment evidence replay">
              <h3 style={{ margin: 0 }}>One MPP purchase, two verdicts</h3>
              <p className="o-fine" style={{ margin: 0 }}>Historical testnet record, /mpp/invalid. Payment settled on Stellar; the buyer rejected the forecast.</p>
              <div className="o-replay-buttons">
                {steps.map(([title], i) => (
                  <button key={title} type="button" aria-pressed={step === i} onClick={() => setStep(i)}>
                    {title}
                  </button>
                ))}
              </div>
              <p aria-live="polite">{steps[step][1]}</p>
              <p className="o-fine" style={{ margin: 0 }}>
                Settlement: matched on ledger 6270219. Delivery: invalid. The two facts are intentionally separate.
              </p>
            </section>
          </div>
        </section>

        <section className="o-section" aria-labelledby="limits-title">
          <div className="o-wrap">
            <div className="o-section-head">
              <h2 id="limits-title">What Orbit does not claim</h2>
              <p>
                Orbit does not claim commercial savings without executed external comparative evidence. Controlled testnet demonstrations and simulated evaluations are labelled as such; they are not market proof. Cold-start suppliers are not given invented reliability scores. Caller-asserted delivery results remain available as supplemental evidence but never become authoritative performance. Agent402 discovery, freshness warnings, provider health and ranking are shown as external metadata, not as Orbit&apos;s own measurements. External supplier experiments require explicit expenditure authorization.
              </p>
            </div>
            <div className="o-actions">
              <Link href="/orbit" className="o-btn">
                Open Orbit
              </Link>
              <Link href="/developers" className="o-btn secondary">
                Developer guide
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="o-footer">
        <div className="o-wrap o-footer-inner">
          <div>
            <strong style={{ color: "var(--o-ink)" }}>Orbit</strong> — Procurement intelligence for autonomous agents.
          </div>
          <div className="o-status-line">
            <Link href="/orbit">Procurement workspace</Link>
            <Link href="/explorer">Payment evidence archive</Link>
            <Link href="/about">About</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
