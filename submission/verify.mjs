import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { xdr, humanizeEvents } from "stellar-ledger-sdk";
import { reconcile } from "../dist/core.js";
import { retrieve } from "../dist/verify.js";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const seen = new Set(),
	hashes = new Set(),
	events = new Set(),
	counts = {},
	matched = [];
let sum = 0n;
function add(k) {
	counts[k] = (counts[k] ?? 0) + 1;
}
for (const d of read("docs/evidence-manifest.json").datasets) {
	const rows = read(d.path);
	assert.equal(rows.length, d.traces);
	assert.equal(rows.filter((r) => r.evidence).length, d.transactions.length);
	for (const r of rows) {
		assert(!seen.has(r.trace));
		seen.add(r.trace);
		for (const e of r.events) {
			assert.equal(e.trace, r.trace);
			assert(!events.has(e.id));
			events.add(e.id);
		}
		const l = r.evidence;
		assert.deepEqual(reconcile(r.events, l, false), r.integrity);
		if (!l) {
			assert.deepEqual(
				r.events.map((e) => e.observation.kind),
				["request", "challenge"],
			);
			add("challenge only");
			continue;
		}
		const a = r.allocation,
			h = l.transaction;
		assert.equal(l.network, "stellar:testnet");
		assert.equal(l.status, "SUCCESS");
		assert(!hashes.has(h));
		hashes.add(h);
		assert(
			d.transactions.some(
				(t) => t.hash === h && t.trace === r.trace && t.ledger === l.ledger,
			),
		);
		assert.equal(a.transaction, h);
		const t = l.transfers.find(
			(t) =>
				t.operationIndex === a.operationIndex && t.eventIndex === a.eventIndex,
		);
		const [raw] = humanizeEvents([
			xdr.ContractEvent.fromXDR(t.eventXdr, "base64"),
		]);
		assert.deepEqual(
			[
				raw.contractId,
				...raw.topics.slice(0, 3),
				String(raw.data?.amount ?? raw.data),
			],
			[a.asset, "transfer", t.payer, a.recipient, a.atomic],
		);
		assert.equal(
			a.asset,
			"CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
		);
		sum += BigInt(a.atomic);
		add(r.integrity.financial);
		add(r.integrity.delivery);
		add(r.events[0].protocol);
		matched.push(l);
	}
	console.log(d.mode, rows.length, d.transactions.length);
}
assert.equal(seen.size, 23);
assert.equal(hashes.size, 18);
assert.equal(sum, 380000n);
assert.deepEqual(counts, {
	matched: 18,
	validated: 9,
	invalid: 7,
	unknown: 2,
	"challenge only": 5,
	mpp: 9,
	x402: 9,
});
console.log(seen.size, counts, String(sum), "stroops");
if (process.argv.includes("--live"))
	for (const l of matched) {
		let fresh;
		try {
			fresh = await retrieve(l.transaction);
		} catch (e) {
			console.log(l.ledger, "RPC unavailable", e.code ?? e.name);
			continue;
		}
		if (!fresh) {
			console.log(l.ledger, "not returned");
			continue;
		}
		assert.deepEqual(fresh, l);
		console.log(l.ledger, "RPC match");
	}
