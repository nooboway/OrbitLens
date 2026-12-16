"use client";
import { useState, useContext, useEffect } from "react";
import Link from "next/link";
import { Access } from "./session";
import paired from "../docs/sprint-testnet.json";
import cli from "../docs/cli-evidence.json";
import original from "../public/evidence.json";
import network from "../public/network.json";
type Report = {
	merchant: string;
	association: string;
	content: string;
	record: { observation: { transaction: string } };
};
type Row = (typeof original)[number] & { responses?: Report[] };
const archive: Row[] = [...original, ...(cli as Row[])];
const path = (r: Row) =>
	r.events.find((e) => e.observation.kind === "request")?.observation.resource;
const rail = (r: Row) => r.events[0].protocol;
const issue = (r: Row) =>
	r.responses?.some(
		(x) =>
			x.association === "conflicting" ||
			["mismatched", "ambiguous"].includes(x.content),
	)
		? "Response conflict"
		: r.integrity.protocol === "conflicting"
			? "Protocol conflict"
			: r.integrity.financial === "ambiguous"
				? "Ambiguous"
				: r.integrity.financial === "mismatch"
					? "Financial mismatch"
					: r.integrity.financial === "failed"
						? "Failed settlement"
						: r.integrity.delivery === "failed"
							? "Delivery failed"
							: r.reasons.financial === "NO_RPC_RECORD"
								? "Pending verification"
								: r.integrity.financial !== "matched"
									? "Missing settlement"
									: r.integrity.delivery === "invalid"
										? "Invalid delivery"
										: r.integrity.delivery === "validated"
											? "Validated"
											: "Delivery unknown";
const native = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const money = (digits?: string, asset?: string) =>
	asset && asset !== native
		? `${digits} units · ${asset}`
		: digits
			? (BigInt(digits) / 10000000n).toString() +
				"." +
				(BigInt(digits) % 10000000n)
					.toString()
					.padStart(7, "0")
					.replace(/0+$/, "")
					.padEnd(1, "0") +
				" XLM"
			: "—";
const color = (value: string) =>
	["matched", "validated"].includes(value)
		? "good"
		: value === "invalid"
			? "bad"
			: "warn";
const selected =
	archive.find((r) => issue(r) === "Invalid delivery") ?? archive[0];
const terms = (r: Row) =>
	r.events.find((e) => e.observation.kind === "challenge")?.observation;
const fee = (r: Row) => money(terms(r)?.atomic, terms(r)?.asset);
const proto = (r: Row) => (rail(r) === "mpp" ? "MPP Charge" : "x402 Exact");
const settled = (r: Row) => r.integrity.financial === "matched";
const finance = (r: Row) =>
	settled(r)
		? "Settled"
		: r.integrity.financial === "unknown"
			? "Awaiting evidence"
			: r.integrity.financial;
const delivery = (r: Row) => `Delivery ${r.integrity.delivery}`;
const diagnose = (r: Row) =>
	!settled(r)
		? `${issue(r)}. A matching Stellar transfer has not been established.`
		: "Stellar confirmed " +
			money(r.allocation?.atomic, r.allocation?.asset) +
			". " +
			(r.integrity.delivery === "invalid"
				? "The buyer received a response that failed its checks."
				: r.integrity.delivery === "validated"
					? "The buyer reported a valid response."
					: r.integrity.delivery === "failed"
						? "The buyer reported a delivery failure."
						: "The buyer did not report whether the response was usable.");
function Signal({ value, label }: { value: string; label: string }) {
	const c = color(value);
	return (
		<span className={`signal ${c}`}>
			{c === "good" ? "✓ " : c === "bad" ? "× " : "○ "}
			{label}
		</span>
	);
}
function Home() {
	const r = selected;
	const [step, pick] = useState(3);
	const href =
		(useContext(Access).token ? "/playground/" : "/payments/") + r.trace;
	const steps = [
		["Request", `The buyer requested ${path(r)} from the weather service.`],
		["Challenge", `The service requested ${fee(r)} for a forecast.`],
		[
			"Settlement",
			`Stellar ledger ${r.evidence?.ledger} confirms the exact transfer.`,
		],
		[
			"Delivery",
			"The client received a response, but it failed the forecast check.",
		],
	];
	return (
		<>
			<div className="hero">
				<section>
					<h1>
						The payment succeeded.
						<br />
						<em>Did the purchase?</em>
					</h1>
					<p>
						Trace a machine payment on Stellar from the API request to
						settlement and see whether the buyer got what it paid for.
					</p>
					<div className="ctas">
						<Link className="primary" href={href}>
							Explore a real payment <span aria-hidden="true">→</span>
						</Link>
						<Link href="/developers">Integrate OrbitLens</Link>
					</div>
					<small>Built for x402 and MPP on Stellar.</small>
				</section>
				<figure>
					<div className="pair">
						<b>{path(r)}</b>
						<span>Testnet replay</span>
					</div>
					<svg
						className="orbit"
						viewBox="0 0 500 258"
						role="img"
						aria-label="Buyer and service exchange a request and a response. Stellar independently records the payment."
					>
						<g fill="none" stroke="#3e5064">
							{Array.from({ length: 12 }, (_, i) => (
								<ellipse
									key={String(180 + i * 4)}
									cx="250"
									cy="130"
									rx={180 + i * 4}
									ry={38 + i * 6}
									transform={`rotate(${-15 + i * 2.5} 250 130)`}
								/>
							))}
						</g>
						<g className="route" fill="none" strokeWidth="2" stroke="#8fcaff">
							<path
								className={step === 0 ? "on" : ""}
								d="M55 130Q250 -74 445 130m-14 -3l14 3 -2 -15"
							/>
							<path
								className={step === 1 ? "on" : ""}
								d="M445 130Q250 32 55 130l13 -14"
							/>
							<path
								stroke="#6de6bf"
								className={step === 2 ? "on" : ""}
								d="M55 130Q250 316 445 130"
							/>
							<path
								stroke="#ff947e"
								className={step === 3 ? "on" : ""}
								d="M445 130H55l12 -10m-12 10l12 10"
							/>
						</g>
						{[
							[55, 130, "Buyer"],
							[445, 130, "Service"],
							[250, 221, "Stellar"],
						].map(([x, y, n]) => (
							<g key={n} transform={`translate(${x} ${y})`}>
								<circle r="26" fill="#111b29" stroke="#9bb1ca" />
								<g fill="none" stroke="white" strokeWidth="2">
									{n === "Buyer" ? (
										<path d="M-12 -8l9 8 -9 8M0 8h12" />
									) : n === "Service" ? (
										<path d="M-11 -10h22v7h-22zM-11 3h22v7h-22z" />
									) : (
										<>
											<circle r="10" />
											<path d="M-15 5l30 -15M-15 10l30 -15" />
										</>
									)}
								</g>
								<text
									y={n === "Stellar" ? -35 : 49}
									textAnchor="middle"
									fill="white"
									fontSize="16"
								>
									{n}
								</text>
							</g>
						))}
						<circle cx="250" cy="130" r="16" fill="#ff947e" />
						<path
							stroke="#0c1621"
							strokeWidth="3"
							d="M244 124l12 12m0 -12l-12 12"
						/>
					</svg>
					<div className="pair results">
						<Signal value="matched" label={`${fee(r)} settled`} />
						<Signal value="invalid" label="Delivery invalid" />
					</div>
					<div className="steps">
						{steps.map(([title], i) => (
							<button
								key={title}
								type="button"
								aria-pressed={step === i}
								onClick={() => pick(i)}
							>
								{title}
							</button>
						))}
					</div>
					<p aria-live="polite" key={steps[step][0]}>
						{steps[step][1]}
					</p>
					<Link href={href}>Open Payment DNA ↗</Link>
				</figure>
			</div>
			<div className="paper">
				<section>
					<h2>One purchase, two verdicts.</h2>
					<div>
						<p>
							The ledger tells you where the XLM went. The buyer knows whether
							the forecast was usable. Payment DNA puts both accounts next to
							the original request.
						</p>
						<Link href={href}>Inspect the transfer →</Link>
						{"　"}
						<Link href="/about">Why OrbitLens exists →</Link>
					</div>
				</section>
				<section>
					<h2>Find the purchases that need a second look.</h2>
					<div>
						<p>
							In this controlled demo,{" "}
							{
								archive.filter(
									(x) => settled(x) && x.integrity.delivery === "invalid",
								).length
							}{" "}
							settled purchases failed client validation. Reconciliation
							separates these from missing evidence and unreported outcomes.
						</p>
						<p>
							Compare two archived testnet purchases with matching buyer and
							merchant fingerprints.
						</p>
						{paired.map((r) => (
							<p key={r.trace}>
								<Link href={`/payments/${r.trace}`}>
									{r.events[0].protocol === "mpp"
										? "MPP · Invalid forecast"
										: "x402 · Valid forecast"}{" "}
									→
								</Link>
							</p>
						))}
						<Link href="/explorer">Explore payments</Link>　
						<Link href="/reconciliation">Review exceptions →</Link>
					</div>
				</section>
				<section>
					<h2>Follow your own requests.</h2>
					<div>
						<p>
							Keep your x402 Exact or MPP Charge buyer. Send observations from
							Node and investigate them in a private workspace.
						</p>
						<Link href="/developers">Read the integration guide →</Link>
					</div>
				</section>
			</div>
		</>
	);
}
function DNA({ row: r }: { row: Row }) {
	const ledger = r.evidence,
		request = r.events.find((e) => e.observation.kind === "request");
	const offset =
		ledger && request
			? Date.parse(request.at) - Date.parse(ledger.closedAt)
			: 0;
	const other =
		paired.find((x) => x.trace === r.trace) &&
		paired.find((x) => x.trace !== r.trace);
	const stages = ["request", "challenge", "receipt", "settlement", "delivery"];
	return (
		<>
			<Link href="/payments">← All payments</Link>
			<h1>Payment DNA</h1>
			{other && (
				<p>
					Archived testnet checkout ·{" "}
					<Link href={`/payments/${other.trace}`}>
						Compare the{" "}
						{other.integrity.delivery === "invalid"
							? "invalid MPP"
							: "valid x402"}{" "}
						forecast →
					</Link>
				</p>
			)}
			<div className="meta">
				{proto(r)} / {path(r)} / {r.source} / Testnet
			</div>
			<section className="verdict">
				<div>
					<Signal value={r.integrity.financial} label={finance(r)} />
					<Signal value={r.integrity.delivery} label={delivery(r)} />
				</div>
				<h2>{diagnose(r)}</h2>
				<p>
					Protocol evidence: {r.integrity.protocol}. Stellar verifies transfers
					only. The client supplies any receipt link.
				</p>
				{r.responses?.map((report) => (
					<div key={report.merchant}>
						<h3>Merchant response</h3>
						<p>
							{report.merchant} reported a response. Receipt and request
							association: <strong>{report.association}</strong>. Response
							digest: <strong>{report.content}</strong>. Client validation:{" "}
							<strong>{r.integrity.delivery}</strong>.
						</p>
						<p>
							Matching bytes can still contain an unusable result. These are
							separate authenticated reports, not proof of quality or
							independent ownership.
						</p>
						<details>
							<summary>Merchant observation and digest</summary>
							<pre>{JSON.stringify(report.record, null, 2)}</pre>
						</details>
					</div>
				))}
			</section>
			<div className="investigate">
				<section>
					<h2>Purchase lifecycle</h2>
					<p>
						Follow the evidence in logical order. Spacing does not measure time.
					</p>
					<ol className="timeline">
						{stages.map((k) => {
							const e = r.events.find((x) => x.observation.kind === k);
							const financial = k === "settlement";
							const data = financial ? ledger : e;
							const caption = financial
								? finance(r)
								: !e
									? "Not reported"
									: k === "challenge"
										? fee(r)
										: k === "request"
											? path(r)
											: k === "receipt"
												? "Transaction reported"
												: delivery(r);
							return (
								<li
									key={k}
									className={
										financial
											? color(r.integrity.financial)
											: k === "delivery"
												? color(r.integrity.delivery)
												: data
													? ""
													: "warn"
									}
								>
									<b>{financial ? "Stellar transfer" : k}</b>
									<strong>{caption}</strong>
									<small>
										{financial
											? "Independent ledger lookup"
											: "Client observation"}{" "}
										{data ? "" : "unavailable"}
									</small>
									{data && (
										<details>
											<summary>
												{financial
													? "Transfer event and XDR"
													: `Original ${k} fields`}
											</summary>
											<pre>
												{JSON.stringify(
													financial ? ledger?.transfers : e,
													null,
													2,
												)}
											</pre>
										</details>
									)}
								</li>
							);
						})}
					</ol>
				</section>
				<aside>
					<h2>Transfer comparison</h2>
					<p className="pair">
						Requested <b>{fee(r)}</b>
					</p>
					<p className="pair">
						Matched <b>{money(r.allocation?.atomic, r.allocation?.asset)}</b>
					</p>
					{ledger ? (
						<>
							<a
								href={
									"https://stellar.expert/explorer/testnet/tx/" +
									ledger.transaction
								}
							>
								View ledger {ledger.ledger} on Stellar Expert ↗
							</a>
							<p>Transaction</p>
							<code>{ledger.transaction}</code>
						</>
					) : (
						<p>No independent transaction record is available.</p>
					)}
					{offset > 0 && (
						<p className="warn">
							Clock discrepancy: the ledger closed {(offset / 1000).toFixed(3)}{" "}
							seconds before the client recorded its request. Settlement latency
							is unknown.
						</p>
					)}
					<details>
						<summary>Amounts, recipient and asset</summary>
						<pre>
							{JSON.stringify(
								{ requested: terms(r), matched: r.allocation },
								null,
								2,
							)}
						</pre>
					</details>
					<details>
						<summary>Timing and assessment reasons</summary>
						<pre>
							{JSON.stringify(
								{
									trace: r.trace,
									closed: ledger?.closedAt,
									retrieved: r.retrieved,
									reasons: r.reasons,
								},
								null,
								2,
							)}
						</pre>
					</details>
					<p>Payment credentials are not retained.</p>
				</aside>
			</div>
		</>
	);
}
function Activity({ rows }: { rows: Row[] }) {
	const paid = rows.filter(settled),
		valid = paid.filter((r) => r.integrity.delivery === "validated").length,
		bad = paid.filter((r) =>
			["invalid", "failed"].includes(r.integrity.delivery),
		).length,
		unknown = paid.length - valid - bad;
	const total = paid.reduce(
		(a, r) =>
			a + (r.allocation?.asset === native ? BigInt(r.allocation.atomic) : 0n),
		0n,
	);
	return (
		<section className="activity">
			<div>
				<h2>
					{paid.length} of {rows.length} settled
				</h2>
				<p>
					Matched native transfers: <b>{money(String(total), native)}</b>
				</p>
				<div className="distribution">
					{[valid, bad, unknown, rows.length - paid.length].map((n, i) => (
						<span
							key={["valid", "invalid", "unknown", "pending"][i]}
							style={{ flex: n }}
						/>
					))}
				</div>
				<div className="legend">
					<span>✓ {valid} validated</span>
					<span>× {bad} invalid or failed</span>
					<span>○ {unknown} delivery unknown</span>
					<span>{rows.length - paid.length} without a match</span>
				</div>
			</div>
			<div>
				<b>Protocols observed</b>
				{["mpp", "x402"].map((k) => (
					<p key={k} className="pair">
						{k === "mpp" ? "MPP Charge" : "x402 Exact"}
						<b>{rows.filter((r) => rail(r) === k).length}</b>
					</p>
				))}
				<small>Delivery counts cover settled purchases only.</small>
			</div>
		</section>
	);
}
function Snippet({ text }: { text: string }) {
	const [label, update] = useState("Copy");
	return (
		<div className="snippet">
			<button
				type="button"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(text);
						update("Copied");
					} catch {
						update("Select code to copy");
					}
					setTimeout(() => update("Copy"), 2200);
				}}
			>
				{label}
			</button>
			<pre>{text}</pre>
		</div>
	);
}
function Guide({ example }: { example: string }) {
	return (
		<article className="guide">
			<h1>Integrate OrbitLens</h1>
			<p>
				Follow a Node buyer from its first request through the client’s delivery
				check.
			</p>
			<h2>Observe the purchase</h2>
			<p>
				Use Node 24 in the OrbitLens source checkout. Build the package locally,
				then install the tarball in your buyer project.
			</p>
			<Snippet
				text={
					"npm ci\nnpm run build\nnpm pack\n# From the buyer project\nnpm install /path/to/orbitlens-1.0.0.tgz"
				}
			/>
			<h2>Send observations</h2>
			<p>
				Ask the workspace operator for a private source token. Set ORBIT_URL to
				the HTTPS collector origin and ORBIT_TOKEN to that token in your server
				environment. Keep signing keys out of observations.
			</p>
			<Snippet
				text={
					'import { observer } from "orbitlens"\nconst emit = observer(crypto.randomUUID(), "x402")\nawait emit({kind:"request", resource:"/forecast"})'
				}
			/>
			<p>
				Use “mpp” for Charge. The complete repository client below validates the
				challenge, executes the testnet payment, records the receipt and checks
				the forecast. Run it only with its controlled demo merchant and
				authorized disposable accounts.
			</p>
			<details>
				<summary>Full x402 Exact and MPP Charge client</summary>
				<Snippet text={example} />
			</details>
			<h2>Investigate the result</h2>
			<p>
				Enter your source token in <Link href="/explorer">Explorer</Link> and
				choose Connect. Refresh after ingestion. Open a payment to compare the
				reported receipt with the independent transfer. Sign out to clear the
				in-memory session.
			</p>
			<details>
				<summary>Collector configuration and API</summary>
				<p>
					Operators configure DATABASE_URL with verified TLS. Set ORBIT_SOURCE
					to a private- prefixed name and ORBIT_SOURCE_TOKEN to a random secret
					of at least 32 characters when running node migrate.mjs on the
					dedicated database. Distribute tokens privately.
				</p>
				<p>
					Under /api/v1, health and public are open. Use source bearer
					authentication for POST events, GET traces?page=0, payments, analytics
					or evidence/UUID and POST reconcile/UUID. Telemetry retries never
					retry payment.
				</p>
			</details>
			<details>
				<summary>Controlled testnet CLI</summary>
				<p>
					For a configured testnet merchant, approve an exact URL, protocol,
					recipient, native XLM asset and maximum in stroops in a policy file.
					Use a local payer only.
				</p>
				<Snippet text="orbitlens pay https://merchant.example/forecast --policy checkout.json --approve" />
				<p>
					For optional response comparison use merchantObserver with a separate
					seller token paired by the collector operator. Hash the decoded
					response bytes using responseDigest. The original examples below
					remain supported.
				</p>
				<p>
					Configure DEMO_PAYER and DEMO_RECIPIENT for the local merchant. Pay
					commands spend test XLM. Limits are in stroops. No mainnet checkout or
					MPP Sessions.
				</p>
				<Snippet
					text={
						"orbitlens doctor\norbitlens pay http://127.0.0.1:4319/x402/forecast --protocol x402 --max 30000 --approve\norbitlens pay http://127.0.0.1:4319/mpp/forecast --protocol mpp --max 20000 --approve"
					}
				/>
			</details>
		</article>
	);
}
export default function Workspace({
	view,
	id,
	example,
}: {
	view: string;
	id?: string;
	example: string;
}) {
	const [q, search] = useState(""),
		[filters, set] = useState<Record<string, string>>({});
	const access = useContext(Access);
	const connected =
		access.token !== "" &&
		view !== "playground" &&
		view !== "home" &&
		view !== "developers";
	const [loaded, load] = useState<{
		version: number;
		data: Row[];
		message: string;
	}>({ version: -1, data: [], message: "" });
	useEffect(() => {
		if (!connected) return;
		const controller = new AbortController();
		async function read() {
			const data: Row[] = [];
			try {
				for (let page = 0; page < 100; page++) {
					const res = await fetch(
						"/api/v1/traces" +
							(id ? `/${encodeURIComponent(id)}` : `?page=${page}`),
						{
							headers: { authorization: `Bearer ${access.token}` },
							signal: controller.signal,
							cache: "no-store",
							redirect: "error",
						},
					);
					if (!res.ok)
						throw Error(
							res.status === 401
								? "Access denied. Sign out and check your source token."
								: res.status === 404
									? "Trace unavailable for this source."
									: "Collector unavailable. Refresh to retry.",
						);
					const batch = await res.json();
					if (id) {
						data.push(batch);
						break;
					}
					data.push(...batch);
					if (batch.length < 50) break;
					if (page === 99)
						throw Error(
							"Workspace exceeds 5,000 traces. Use the paginated API.",
						);
				}
				if (!controller.signal.aborted)
					load({
						version: access.version,
						data,
						message: `Private source · Last refresh ${new Date().toISOString()}`,
					});
			} catch (e) {
				if (!controller.signal.aborted)
					load({
						version: access.version,
						data: [],
						message: e instanceof Error ? e.message : "Unable to load records",
					});
			}
		}
		void read();
		return () => controller.abort();
	}, [connected, access.token, access.version, id]);
	const records = connected ? loaded.data : archive;
	if (connected && loaded.version !== access.version)
		return <p role="status">Loading private workspace…</p>;
	if (connected && !records.length)
		return <p role="status">{loaded.message} · No records available</p>;

	if (view === "home") return <Home />;
	if (id) {
		const r =
			records.find((x) => x.trace === id) ??
			(!connected && view === "payments"
				? (paired as Row[]).find((x) => x.trace === id)
				: undefined);
		return r ? (
			<DNA row={r} />
		) : (
			<p>
				Trace unavailable. <Link href="/payments">Return to payments</Link>
			</p>
		);
	}
	if (view === "developers") return <Guide example={example} />;
	const queue = view === "reconciliation";
	const base = records.filter((r) => !queue || issue(r) !== "Validated");
	const rows = base
		.filter(
			(r) =>
				(!filters.Protocol || rail(r) === filters.Protocol) &&
				(!filters.Source || r.source === filters.Source) &&
				(!filters.Outcome || issue(r) === filters.Outcome) &&
				JSON.stringify(r).toLowerCase().includes(q.toLowerCase()),
		)
		.sort((a, b) => b.events[0].at.localeCompare(a.events[0].at));
	const mainnet = !connected && filters.Network === "Mainnet";
	const demo = view === "playground";
	const reasons: Record<string, string> = {
		"Response conflict":
			"Compare the authenticated merchant report with the buyer receipt and response bytes.",
		"Invalid delivery": "The client rejected the response after settlement.",
		"Delivery unknown":
			"Settlement matched. Ask the buyer for its delivery result.",
		"Missing settlement":
			"No matching transfer is recorded. Check for a receipt.",
		"Pending verification":
			"No ledger record was found yet. Retry reconciliation.",
		"Protocol conflict": "Compare the reported challenge with the receipt.",
		Ambiguous: "Multiple candidate transfers need review.",
		"Financial mismatch": "Compare the requested asset, amount and recipient.",
		"Failed settlement": "Inspect the ledger result before retrying.",
		"Delivery failed": "Check the client’s delivery report.",
	};
	const groups = queue ? [...new Set(rows.map(issue))] : [""];
	return (
		<>
			<h1>
				{queue
					? "Reconciliation"
					: demo
						? "Playground"
						: view === "explorer"
							? "Explorer"
							: "Payments"}
			</h1>
			<p>
				{mainnet
					? "External mainnet snapshot. Separate from the testnet workspace."
					: connected
						? loaded.message
						: demo
							? "Replay a historical purchase. Choose an outcome and open a trace. No wallet or live payment needed."
							: "Controlled Stellar testnet examples. These outcomes do not measure network-wide failure rates."}
			</p>
			{queue && !mainnet && (
				<p>
					Review exceptions by reason. Missing evidence alone does not establish
					a failure.
				</p>
			)}
			{view === "explorer" && !mainnet && <Activity rows={rows} />}
			<div className="filters">
				<input
					type="search"
					aria-label="Search payments"
					placeholder="Resource, trace or hash"
					value={q}
					onChange={(e) => search(e.target.value)}
				/>
				{Object.entries({
					Network: connected ? ["Testnet"] : ["Testnet", "Mainnet"],
					Protocol: ["x402", "mpp"],
					Source: [...new Set(base.map((r) => r.source))],
					Outcome: [...new Set(base.map(issue))],
				})
					.filter(([n]) => !mainnet || n === "Network")
					.map(([n, values]) => (
						<label key={n}>
							{n}
							<select
								aria-label={n}
								value={filters[n] ?? (n === "Network" ? "Testnet" : "")}
								onChange={(e) => {
									if (n === "Network") {
										search("");
										set({ Network: e.target.value });
									} else set({ ...filters, [n]: e.target.value });
								}}
							>
								{n !== "Network" && <option value="">All</option>}
								{values.map((v) => (
									<option key={v} value={v}>
										{v === "mpp" ? "MPP" : v}
									</option>
								))}
							</select>
						</label>
					))}
				<button
					type="button"
					onClick={() => {
						set({});
						search("");
					}}
				>
					Reset
				</button>
			</div>
			{mainnet ? (
				<PublicNetwork query={q} />
			) : (
				<>
					<p role="status">{rows.length} observed interactions</p>
					{!rows.length ? (
						<h2>
							{queue && !base.length
								? "All caught up. No exceptions in this source."
								: "No matching traces. Reset filters to see all records."}
						</h2>
					) : (
						groups.map((g) => (
							<section key={g} className="ledger">
								{queue && (
									<>
										<h2>{g}</h2>
										<p>{reasons[g]}</p>
									</>
								)}
								<table>
									<thead>
										<tr>
											{[
												"Resource",
												"Protocol",
												"Requested",
												"Settlement",
												"Delivery",
												"Observed UTC",
											].map((n) => (
												<th key={n}>{n}</th>
											))}
										</tr>
									</thead>
									<tbody>
										{rows
											.filter((r) => !g || issue(r) === g)
											.map((r) => (
												<tr key={r.trace}>
													<td>
														<Link
															href={
																(demo ? "/playground/" : "/payments/") + r.trace
															}
														>
															{path(r) || "Open payment"} ↗
															<small>{r.trace.slice(0, 8)}</small>
														</Link>
													</td>
													<td>{proto(r)}</td>
													<td>{fee(r)}</td>
													<td>
														<Signal
															value={r.integrity.financial}
															label={finance(r)}
														/>
													</td>
													<td>
														<Signal
															value={r.integrity.delivery}
															label={delivery(r)}
														/>
													</td>
													<td>
														{new Date(r.events[0].at)
															.toISOString()
															.slice(0, 16)
															.replace("T", " ")}{" "}
														UTC
													</td>
												</tr>
											))}
									</tbody>
								</table>
							</section>
						))
					)}
				</>
			)}
		</>
	);
}

function PublicNetwork({ query }: { query: string }) {
	const [now, setNow] = useState(0);
	useEffect(() => {
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), 60000);
		return () => clearInterval(timer);
	}, []);
	const rows = network.rows.filter((r) =>
		JSON.stringify(r).toLowerCase().includes(query.toLowerCase()),
	);
	const credits = network.rows.reduce((n, r) => n + r.credits.length, 0);
	return (
		<section className="ledger">
			<h2>Stellar mainnet observations</h2>
			<p>
				<a href={network.source}>Agent402</a> reports USD {network.externalUsd}{" "}
				in external Stellar payments in its current reporting window. This is a
				provider estimate, separate from the wallet sample.
			</p>
			<p>
				Provider as of {network.asOf}. Last successful sync {network.synced}.{" "}
				{now > 0 &&
				now - Math.min(Date.parse(network.synced), Date.parse(network.asOf)) >
					86400000 ? (
					<strong className="warn">
						Stale snapshot. Refresh the index before drawing conclusions.
					</strong>
				) : (
					"Manual snapshot."
				)}
			</p>
			<details>
				<summary>Daily provider totals and scope</summary>
				<p>
					Data from <a href={`${network.source}/daily`}>Stellar daily rows</a>.
					USD estimates exclude other networks. MPP columns are provider
					aggregates only.
				</p>
				<pre>{JSON.stringify(network.daily, null, 2)}</pre>
			</details>
			<h3>
				{network.rows.length} transactions checked · {credits} incoming credits
			</h3>
			<p>
				Horizon confirmed ledger inclusion. Credits to{" "}
				<code>{network.wallet}</code> may be unrelated to a purchase. Protocol
				and delivery are unknown unless explicitly attributed. No individual
				Stellar MPP payment was identified.
			</p>
			{rows.length === 0 && <p>No matching traces. Reset your search.</p>}
			{rows.map((r) => (
				<details key={r.hash}>
					<summary>
						{r.kind} / Ledger {r.ledger} /{" "}
						{r.credits.map((c) => `${c.amount} ${c.code}`).join(", ") ||
							"No credit found"}
					</summary>
					<p>
						Protocol: {r.protocol}. Delivery: {r.delivery}. Closed {r.closedAt}.
						Checked {r.checkedAt}.
					</p>
					{r.matched && (
						<p>
							USDC issuer, destination and nominal amount agree with the
							provider reference. No commercial outcome inferred.
						</p>
					)}
					{r.partial && <p>Inspection limited to the first 200 effects.</p>}
					<a href={r.verification}>{r.hash} ↗</a>
					<p>
						<a href={`${r.verification}/effects?limit=200`}>
							Review Horizon effects ↗
						</a>
					</p>
					<pre>{JSON.stringify(r.credits, null, 2)}</pre>
				</details>
			))}
		</section>
	);
}
