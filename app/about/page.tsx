import Link from "next/link";
import archive from "../../public/evidence.json";
import "./about.css";

export const metadata = {
	title: "About OrbitLens | Observability for Stellar machine payments",
	description:
		"See how Payment DNA connects machine-payment requests, Stellar settlements and client-reported delivery.",
};

const payment = archive.find(
	(r) => r.trace === "2cfd9c64-5482-4107-baad-6d7335532455",
);
const areas = [
	[
		"01",
		"Agentic Payments",
		"Unified observability for x402 and MPP payment interactions.",
		"/explorer",
	],
	[
		"02",
		"Developer Tooling",
		"Reusable instrumentation, command-line checkout and payment investigation tools.",
		"/developers",
	],
	[
		"03",
		"Payment Infrastructure & Analytics",
		"Independent settlement verification, operational analytics and evidence-based reconciliation.",
		"/reconciliation",
	],
];

export default function About() {
	if (
		!payment?.evidence ||
		!payment.allocation ||
		payment.integrity.financial !== "matched" ||
		payment.integrity.delivery !== "invalid"
	)
		throw Error("Historical example unavailable");
	const event = (kind: string) =>
		payment.events.find((e) => e.observation.kind === kind)?.observation;
	const receipt = event("receipt")?.transaction;
	if (
		!receipt ||
		receipt !== payment.evidence.transaction ||
		event("challenge")?.atomic !== payment.allocation.atomic ||
		payment.allocation.atomic !== "10000"
	)
		throw Error("Unexpected archive example");
	const dna = "/playground/" + payment.trace;
	return (
		<article className="about">
			<section className="opening">
				<div className="pair">
					<h1>About OrbitLens</h1>
					<small>Built for Stellar Hacks: Full Orbit 2026</small>
				</div>
				<h2>
					Observability infrastructure for
					<br /> <em>Stellar’s machine economy.</em>
				</h2>
				<div className="split">
					<div>
						<p>
							As autonomous agents increasingly transact with digital services,
							a successful blockchain transaction is no longer sufficient
							evidence of a successful purchase.
						</p>
						<h3>
							The payment succeeded.
							<br />
							Did the purchase?
						</h3>
					</div>
					<p>
						OrbitLens is unified observability and reconciliation infrastructure
						for Stellar’s machine-payment economy. Supporting x402 and MPP, it
						connects payment requests, independently verified on-chain
						settlements and client-observed resource delivery, helping
						developers understand not only whether a payment settled, but
						whether the purchase succeeded.
					</p>
				</div>
			</section>
			<div className="light">
				<section className="split">
					<div>
						<h2>
							Built for Stellar.
							<br />
							Designed for the machine economy.
						</h2>
						<p>
							OrbitLens draws inspiration from two project ideas proposed for
							Stellar Hacks: Full Orbit.
						</p>
						<p>
							Rather than treating these as separate applications, OrbitLens
							brings them together into a unified payment intelligence platform
							and introduces an additional innovation:{" "}
							<strong>Payment DNA</strong>.
						</p>
					</div>
					<div className="merge">
						<div>
							<Link href="/explorer">Agent Payments Dashboard ↗</Link>
							<p>
								Making x402 and MPP payment activity observable and measurable.
							</p>
						</div>
						<div>
							<Link href="/developers">Checkout for the CLI ↗</Link>
							<p>
								Enabling developers to execute machine payments directly from
								the command line.
							</p>
						</div>
						<svg
							aria-hidden="true"
							viewBox="0 0 480 98"
							fill="none"
							stroke="#124fbc"
							strokeWidth="1.8"
						>
							<path d="M115 6 C115 70 240 24 240 93 M365 6 C365 70 240 24 240 93" />
							<circle cx="115" cy="6" r="4" />
							<circle cx="365" cy="6" r="4" />
							<ellipse
								cx="240"
								cy="68"
								rx="27"
								ry="10"
								transform="rotate(-35 240 68)"
							/>
						</svg>
						<b>OrbitLens</b>
						<Link className="join" href={dna}>
							Payment DNA →
						</Link>
					</div>
				</section>
				<section className="split integrity">
					<div>
						<h2>Beyond the blockchain explorer</h2>
						<p>
							Traditional blockchain explorers answer one fundamental question:
							did the transaction succeed?
						</p>
						<p>
							OrbitLens goes further by examining three distinct dimensions of a
							machine payment. Together, they provide a more complete
							understanding of a payment’s commercial outcome.
						</p>
					</div>
					<div>
						<small>Recorded MPP purchase on Stellar testnet</small>
						<dl>
							{[
								[
									"Financial Integrity",
									"Did the expected payment settle on Stellar?",
									"✓ Matched",
									"good",
								],
								[
									"Protocol Integrity",
									"Does the available protocol evidence support the relationship between the request, payment and settlement?",
									"Receipt reported",
									"",
								],
								[
									"Delivery Integrity",
									"Did the client successfully validate the resource it purchased?",
									"× Invalid",
									"bad",
								],
							].map(([name, question, result, tone]) => (
								<div key={name}>
									<dt className="pair">
										{name}
										<span className={tone}>{result}</span>
									</dt>
									<dd>{question}</dd>
								</div>
							))}
						</dl>
					</div>
				</section>
			</div>
			<section className="split specimen">
				<div>
					<h2>
						Introducing
						<br />
						<em>Payment DNA</em>
					</h2>
					<p>
						Payment DNA reconstructs the observable lifecycle of a machine
						payment, connecting off-chain interactions with independently
						retrieved on-chain settlement evidence.
					</p>
					<p>
						It makes visible what a successful transaction alone cannot reveal:
						invalid resource delivery, missing evidence, conflicting
						observations and unresolved payment outcomes.
					</p>
					<p>
						Every conclusion is accompanied by its supporting evidence,
						provenance and limitations.
					</p>
				</div>
				<div className="sample">
					<small>MPP Charge / Stellar testnet</small>
					<h3>
						Payment settled.
						<br />
						Delivery invalid.
					</h3>
					<ol>
						{[
							["Request", event("request")?.resource],
							["Payment challenge", "0.001 XLM"],
							["Client receipt", receipt.slice(0, 8) + "…" + receipt.slice(-6)],
							["Stellar settlement", "✓ Ledger " + payment.evidence.ledger],
							["Client delivery check", "× Invalid"],
						].map(([name, value]) => (
							<li key={name}>
								<span>{name}</span>
								<b>{value}</b>
							</li>
						))}
					</ol>
					<small>
						Evidence order only. The client and ledger clocks disagree. Stellar
						confirms the transfer. The client reports the receipt and delivery
						result.
					</small>
					<Link href={dna}>Explore Payment DNA →</Link>
				</div>
			</section>
			<div className="light">
				<section className="areas">
					<h2>
						One infrastructure layer.
						<br />
						Multiple possibilities.
					</h2>
					<p>
						OrbitLens sits at the intersection of three important areas of the
						Stellar ecosystem.
					</p>
					{areas.map(([n, title, copy, href]) => (
						<div className="area" key={n}>
							<span>{n}</span>
							<h3>
								<Link href={href}>{title} ↗</Link>
							</h3>
							<p>{copy}</p>
						</div>
					))}
					<p className="scope">
						CLI checkout is limited to a controlled testnet merchant. Protocol
						correlation depends on available observations. External indexing is
						limited, and testnet results do not establish mainnet coverage.
					</p>
				</section>
			</div>
			<section className="closing">
				<h2>Building the trust layer for machine commerce.</h2>
				<p>
					As machines become economic participants, developers will need more
					than infrastructure that enables payments. They will need
					infrastructure that helps them understand, investigate and account for
					those payments.
				</p>
				<p>OrbitLens is designed to become that infrastructure.</p>
				<strong>
					Non-custodial. Evidence-driven. Protocol-aware. Built on Stellar.
				</strong>
				<div className="ctas">
					<Link className="primary" href={dna}>
						Explore a real payment →
					</Link>
					<Link href="/developers">Integrate OrbitLens →</Link>
				</div>
			</section>
		</article>
	);
}
