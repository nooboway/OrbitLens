import Link from "next/link";
import { OrbitNav } from "../orbit/orbit-nav";
import "../orbit/orbit.css";

export const metadata = {
  title: "About Orbit | Collective procurement intelligence for autonomous agents",
  description:
    "How Orbit turns server-observed Stellar purchases into portable, independently verifiable procurement intelligence.",
};

export default function About() {
  return (
    <div className="orbit-site">
      <OrbitNav current="home" />
      <main>
        <section className="o-hero o-hero-compact">
          <div className="o-wrap" style={{ maxWidth: 860 }}>
            <h1>About Orbit</h1>
            <p className="o-lede">
              Orbit is collective procurement intelligence for autonomous agents on Stellar. One agent learns; every agent benefits.
            </p>
            <div className="o-actions">
              <Link href="/demo" className="o-btn">Launch experiment</Link>
              <Link href="/demo#evidence" className="o-btn secondary">Explore Stellar evidence</Link>
            </div>
          </div>
        </section>

        <section className="o-section o-band-alt">
          <div className="o-wrap" style={{ maxWidth: 860, display: "grid", gap: 20 }}>
            <div>
              <h2>Why Orbit exists</h2>
              <p>
                Autonomous agents are beginning to pay for machine-readable APIs over HTTP 402 protocols such as x402 and MPP on Stellar. A settled transfer proves funds moved, not that the supplier returned acceptable output. Without shared verified memory, every agent pays to rediscover the same unreliable endpoints.
              </p>
            </div>
            <div>
              <h2>How Orbit works</h2>
              <p>
                Buyers freeze deterministic acceptance criteria before paying. Orbit executes a non-custodial, server-observed request to the supplier, independently verifies Stellar settlement on RPC, verifies optional Ed25519 merchant signatures, applies Sybil and freshness controls, and anchors minimal commitments in our Protocol 30 Soroban registry (<code>CDOOJJBOMZOAEMVPYAQO6VYKKFJFRHO53P4HGEYNFN7KUOC3XGQIJSOH</code>).
              </p>
            </div>
            <div>
              <h2>Honest trade-offs</h2>
              <p>
                Inside a single company that trusts its own database, a hardened centralized cache achieves the same purchasing decisions at slightly lower cost. Orbit is built for cross-organization portability, tamper-evident commitments, and public revocation without relying on a single database operator.
              </p>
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
            <Link href="/orbit">Workspace</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
