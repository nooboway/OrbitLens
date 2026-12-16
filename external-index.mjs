import {
	readFileSync,
	writeFileSync,
	renameSync,
	openSync,
	closeSync,
	unlinkSync,
} from "node:fs";
import { pathToFileURL } from "node:url";
const api = "https://agent402.tools/api/revenue",
	horizon = "https://horizon.stellar.org";
const wallet = "GDNJXCKW7ZM7GEEVP674TWPU26YJNBQ2FI4ZIPRKTPTNUEJMDHFJWWRL",
	issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const check = (v) => {
	if (!v) throw Error("Unexpected public data. Prior checkpoint retained.");
};
async function read(url) {
	const res = await fetch(url, {
		redirect: "error",
		signal: AbortSignal.timeout(20000),
	});
	if (!res.ok) throw Error("Public source HTTP " + res.status);
	return res.json();
}
export function stellarRail(report) {
	const row = report.rails.find((x) => x.rail === "Stellar");
	check(
		report.spec === "agent402-revenue/1" &&
			row?.wallet === wallet &&
			row.asset === "USDC" &&
			!row.error &&
			Number.isFinite(row.externalUsd) &&
			row.externalUsd >= 0 &&
			Number.isFinite(Date.parse(row.readAsOf)),
	);
	const hash = row.lastInbound?.tx?.match(
		/^https:\/\/stellar\.expert\/explorer\/public\/tx\/([a-f0-9]{64})$/,
	)?.[1];
	check(
		hash &&
			Number.isFinite(row.lastInbound.usd) &&
			typeof row.lastInbound.internal === "boolean",
	);
	return {
		hash,
		usd: row.lastInbound.usd,
		internal: row.lastInbound.internal,
		asOf: row.readAsOf,
		windowUsd: row.externalUsd,
	};
}
export function dailyRows(daily) {
	check(Array.isArray(daily.days));
	return daily.days
		.filter((r) => r.chain === "stellar")
		.map((r) => {
			check(
				/^\d{4}-\d\d-\d\d$/.test(r.day) &&
					[r.extUsd, r.intUsd, r.extMppUsd, r.intMppUsd].every(
						(v) => Number.isFinite(v) && v >= 0,
					),
			);
			return {
				date: r.day,
				externalUsd: r.extUsd,
				internalUsd: r.intUsd,
				externalMppUsd: r.extMppUsd,
				internalMppUsd: r.intMppUsd,
			};
		})
		.sort((a, b) => a.date.localeCompare(b.date))
		.slice(-30);
}
export async function sync(previous, get = read, limit = 6) {
	check(Number.isInteger(limit) && limit > 0 && limit <= 20);
	const rail = stellarRail(await get(api));
	const daily = dailyRows(await get(api + "/daily"));
	const cursor = previous?.cursor;
	check(
		!previous ||
			(previous.network === "stellar:pubnet" && previous.wallet === wallet),
	);
	if (previous) check(Date.parse(rail.asOf) >= Date.parse(previous.asOf));
	const page = (
		await get(
			horizon +
				"/accounts/" +
				wallet +
				"/payments?limit=" +
				limit +
				(cursor ? "&order=asc&cursor=" + cursor : "&order=desc"),
		)
	)._embedded.records;
	check(page.length <= limit);
	const old = JSON.parse(readFileSync("public/external.json", "utf8"))[0];
	let next = cursor;
	const hashes = new Set([old.hash, rail.hash]);
	for (const op of page) {
		check(/^\d+$/.test(op.paging_token));
		if (!next || BigInt(op.paging_token) > BigInt(next)) next = op.paging_token;
		hashes.add(op.transaction_hash);
	}
	const map = new Map((previous?.rows ?? []).map((r) => [r.hash, r]));
	const checkedAt = new Date().toISOString();
	await Promise.all(
		[...hashes].map(async (hash) => {
			check(/^[a-f0-9]{64}$/.test(hash));
			if (map.has(hash) && hash !== rail.hash) return;
			const verification = horizon + "/transactions/" + hash;
			const tx = await get(verification);
			check(
				tx.hash === hash &&
					tx.successful === true &&
					Number.isSafeInteger(tx.ledger) &&
					Number.isFinite(Date.parse(tx.created_at)),
			);
			const effects = (await get(verification + "/effects?limit=200"))._embedded
				.records;
			const credits = effects
				.filter((e) => e.type === "account_credited" && e.account === wallet)
				.map((e) => {
					check(/^\d+\.\d{7}$/.test(e.amount));
					if (e.asset_type !== "native")
						check(
							/^[A-Za-z0-9]{1,12}$/.test(e.asset_code) &&
								/^G[A-Z2-7]{55}$/.test(e.asset_issuer),
						);
					return {
						amount: e.amount,
						code: e.asset_type === "native" ? "XLM" : e.asset_code,
						issuer: e.asset_issuer ?? null,
						effect: e.id,
					};
				});
			const reported = hash === rail.hash;
			const kind = reported
				? rail.internal
					? "Provider internal"
					: "Provider external"
				: hash === old.hash
					? "Provider canary"
					: "Wallet candidate";
			const matched =
				reported &&
				credits.some(
					(c) =>
						c.code === "USDC" &&
						c.issuer === issuer &&
						c.amount.replace(/0+$/, "").replace(/\.$/, "") === String(rail.usd),
				);
			map.set(hash, {
				hash,
				ledger: tx.ledger,
				closedAt: tx.created_at,
				verification,
				credits,
				kind,
				protocol: hash === old.hash ? old.protocol : "Unknown",
				delivery: "Unknown",
				reportedUsd: reported ? rail.usd : null,
				matched,
				partial: effects.length === 200,
				checkedAt: map.get(hash)?.checkedAt ?? checkedAt,
			});
		}),
	);
	return {
		network: "stellar:pubnet",
		wallet,
		source: api,
		asOf: rail.asOf,
		externalUsd: rail.windowUsd,
		daily,
		cursor: next,
		synced: new Date().toISOString(),
		rows: [...map.values()]
			.sort((a, b) => b.ledger - a.ledger || a.hash.localeCompare(b.hash))
			.slice(0, 60),
	};
}
if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	const file = "public/network.json",
		lock = file + ".lock";
	const fd = openSync(lock, "wx");
	try {
		let old;
		try {
			old = JSON.parse(readFileSync(file, "utf8"));
		} catch (e) {
			if (e.code !== "ENOENT") throw e;
		}
		const data = await sync(old);
		writeFileSync(file + ".tmp", JSON.stringify(data, null, 2) + "\n");
		renameSync(file + ".tmp", file);
		console.log(data.synced, data.rows.length, data.cursor, data.daily.length);
	} finally {
		closeSync(fd);
		unlinkSync(lock);
	}
}
