import { assess, event } from "./dist/core.js";
import { createHash } from "node:crypto";
export const digest = (t) => createHash("sha256").update(t).digest("hex");
export async function transaction(db, fn) {
	await db.query("BEGIN");
	try {
		await db.query("LOCK TABLE orbit.traces IN SHARE ROW EXCLUSIVE MODE");
		const value = await fn();
		await db.query("COMMIT");
		return value;
	} catch (e) {
		await db.query("ROLLBACK");
		throw e;
	}
}
export async function put(db, source, input, published = false) {
	const e = event.parse(input);
	if (e.observation.check && !e.observation.check.startsWith(`${e.protocol}-`))
		throw Error("conflict");
	await db.query(
		"INSERT INTO orbit.traces(source,id,protocol,published) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
		[source, e.trace, e.protocol, published],
	);
	const { rows } = await db.query(
		"SELECT protocol,published FROM orbit.traces WHERE source=$1 AND id=$2",
		[source, e.trace],
	);
	if (rows[0].protocol !== e.protocol || rows[0].published !== published)
		throw Error("conflict");
	const params = [source, e.id, e.trace, JSON.stringify(e)];
	const added = await db.query(
		"INSERT INTO orbit.events(source,id,trace,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
		params,
	);
	if (
		!added.rows.length &&
		!(
			await db.query(
				"SELECT 1 FROM orbit.events WHERE source=$1 AND id=$2 AND trace=$3 AND body=$4",
				params,
			)
		).rows.length
	)
		throw Error("conflict");
	return !!added.rows.length;
}
export async function refresh(db, source, trace) {
	const read = async (s, t) =>
		(
			await db.query(
				"SELECT body FROM orbit.events WHERE source=$1 AND trace=$2 ORDER BY body->>'at',id",
				[s, t],
			)
		).rows.map((r) => r.body);
	const events = await read(source, trace);
	if (!events.length) throw Error("missing");
	const hashes = events
		.filter((e) => e.observation.transaction)
		.map((e) => e.observation.transaction);
	const group = [{ source, trace, events }];
	for (const hash of new Set(hashes)) {
		const peers = await db.query(
			"SELECT DISTINCT source,trace FROM orbit.events WHERE body->'observation'->>'transaction'=$1",
			[hash],
		);
		for (const p of peers.rows)
			if (!group.some((g) => g.source === p.source && g.trace === p.trace))
				group.push({ ...p, events: await read(p.source, p.trace) });
	}
	for (const g of group)
		await db.query(
			"DELETE FROM orbit.allocations WHERE source=$1 AND trace=$2",
			[g.source, g.trace],
		);
	for (const g of group) {
		const hash = g.events.find((e) => e.observation.transaction)?.observation
			.transaction;
		const row = hash
			? (await db.query("SELECT * FROM orbit.ledger WHERE hash=$1", [hash]))
					.rows[0]
			: null;
		const peers = hash
			? (
					await db.query(
						"SELECT DISTINCT source,trace FROM orbit.events WHERE body->'observation'->>'transaction'=$1 AND (source<>$2 OR trace<>$3)",
						[hash, g.source, g.trace],
					)
				).rows
			: [];
		const result = assess(
			g.source,
			g.trace,
			g.events,
			row?.body,
			row?.retrieved,
			await Promise.all(peers.map((p) => read(p.source, p.trace))),
		);
		const sellers = Object.keys(
			JSON.parse(process.env.ORBIT_MERCHANT_PAIRS ?? "{}"),
		).filter((m) => pairedBuyer(m) === g.source);
		if (sellers.length) {
			const reports = await db.query(
				"SELECT merchant,body FROM orbit.responses WHERE buyer=$1 AND trace=$2 ORDER BY merchant",
				[g.source, g.trace],
			);
			const valid = reports.rows.filter((r) => sellers.includes(r.merchant));
			if (valid.length)
				result.responses = valid.map((r) =>
					compareResponse(g.events, r.merchant, r.body),
				);
		}
		const a = result.allocation;
		if (a)
			await db.query("INSERT INTO orbit.allocations VALUES($1,$2,$3,$4,$5)", [
				hash,
				a.operationIndex,
				a.eventIndex,
				g.source,
				g.trace,
			]);
		const params = [g.source, g.trace, JSON.stringify(result)];
		const updated = await db.query(
			"UPDATE orbit.traces SET snapshot=$3 WHERE source=$1 AND id=$2 AND snapshot IS DISTINCT FROM $3 RETURNING id",
			params,
		);
		if (updated.rows.length)
			await db.query(
				"INSERT INTO orbit.history(source,trace,assessment) VALUES($1,$2,$3)",
				params,
			);
	}
}
export async function importArchive(db, rows, external) {
	return transaction(db, async () => {
		for (const r of rows) {
			await db.query(
				"INSERT INTO orbit.sources(name) VALUES($1) ON CONFLICT DO NOTHING",
				[r.source],
			);
			for (const e of r.events) await put(db, r.source, e, true);
			if (r.evidence)
				await db.query(
					"INSERT INTO orbit.ledger VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
					[r.evidence.transaction, JSON.stringify(r.evidence), r.retrieved],
				);
		}
		for (const r of rows) await refresh(db, r.source, r.trace);
		for (const r of rows) {
			const check = await db.query(
				"SELECT 1 FROM orbit.traces WHERE source=$1 AND id=$2 AND snapshot=$3",
				[r.source, r.trace, JSON.stringify(r)],
			);
			if (!check.rows.length) throw Error(`Archive mismatch ${r.trace}`);
		}
		for (const e of external)
			await db.query(
				"INSERT INTO orbit.external VALUES($1,$2) ON CONFLICT DO NOTHING",
				[e.hash, JSON.stringify(e)],
			);
	});
}

export function pairedBuyer(merchant) {
	if (!merchant.startsWith("private-seller-")) return null;
	const buyer = JSON.parse(process.env.ORBIT_MERCHANT_PAIRS ?? "{}")[merchant];
	return typeof buyer === "string" &&
		/^private-[a-z0-9-]{1,32}$/.test(buyer) &&
		!buyer.startsWith("private-seller-")
		? buyer
		: null;
}
export function compareResponse(events, merchant, record) {
	if (!record) return undefined;
	const claims = (k) => events.filter((e) => e.observation.kind === k);
	const receipt = claims("receipt"),
		delivery = claims("delivery"),
		requests = claims("request");
	const client = delivery[0]?.observation.proof;
	const { proof, transaction, resource } = record.observation;
	const conflict =
		events.some((e) => e.protocol !== record.protocol) ||
		requests.some((e) => e.observation.resource !== resource) ||
		receipt.some((e) => e.observation.transaction !== transaction);
	const association = conflict
		? "conflicting"
		: receipt.length && requests.length
			? "consistent"
			: "unresolved";
	const content =
		association !== "consistent" || !client
			? "unavailable"
			: delivery.length !== 1
				? "ambiguous"
				: client.bytes === proof.bytes &&
						client.sha256 === proof.sha256 &&
						client.media === proof.media
					? "matched"
					: "mismatched";
	return { merchant, role: "merchant", association, content, record };
}
export async function storeResponse(db, merchant, buyer, record) {
	const params = [merchant, buyer, record.trace, JSON.stringify(record)];
	const added = await db.query(
		"INSERT INTO orbit.responses(merchant,buyer,trace,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING trace",
		params,
	);
	if (
		!added.rows.length &&
		!(
			await db.query(
				"SELECT 1 FROM orbit.responses WHERE merchant=$1 AND buyer=$2 AND trace=$3 AND body=$4",
				params,
			)
		).rows.length
	)
		throw Error("conflict");
	if (
		added.rows.length &&
		(
			await db.query(
				"SELECT 1 FROM orbit.traces WHERE source=$1 AND id=$2 AND NOT published",
				[buyer, record.trace],
			)
		).rows.length
	)
		await refresh(db, buyer, record.trace);
	return !!added.rows.length;
}
