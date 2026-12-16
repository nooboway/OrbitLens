import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authorize, checkTerms } from "./examples/payment-policy.mjs";
import { compareResponse } from "./postgres.mjs";
import { dailyRows, sync } from "./external-index.mjs";
const [x, m] = JSON.parse(readFileSync("docs/sprint-testnet.json"));
test("agreement does not imply useful delivery", () => {
	for (const row of [x, m])
		assert.equal(
			compareResponse(row.events, "seller", row.responses[0].record).content,
			"matched",
		);
	assert.equal(m.integrity.delivery, "invalid");
});
test("absent, contradictory and incomplete observations", () => {
	const report = structuredClone(x.responses[0].record);
	const compare = (events) => compareResponse(events, "seller", report);
	assert.equal(compareResponse(x.events, "seller"), undefined);
	assert.equal(compare([]).association, "unresolved");
	const legacy = structuredClone(x.events);
	for (const e of legacy) delete e.observation.proof;
	assert.equal(compare(legacy).content, "unavailable");
	report.observation.proof.sha256 = "0".repeat(64);
	assert.equal(compare(x.events).content, "mismatched");
	report.observation.transaction = "0".repeat(64);
	assert.equal(compare(x.events).association, "conflicting");
	assert.equal(compare(x.events).content, "unavailable");
});
test("approval and challenge boundaries", () => {
	const { recipient, asset } = x.allocation,
		url = "https://example.org/resource",
		network = "stellar:testnet";
	const policy = {
		recipient,
		asset,
		url,
		network,
		max: "23000",
		protocol: "x402",
	};
	authorize(policy, url, "--approve");
	assert.throws(() => authorize(policy, url));
	assert.throws(() => authorize(policy, url + "2", "--approve"));
	for (const patch of [
		{ network: "stellar:pubnet" },
		{ max: "-1" },
		{ asset: "USD" },
		{ url: "http://example.org/" },
	])
		assert.throws(() =>
			authorize({ ...policy, ...patch }, patch.url ?? url, "--approve"),
		);
	const verify = (patch) =>
		checkTerms(
			"x402",
			{
				network,
				asset,
				amount: "23000",
				scheme: "exact",
				payTo: recipient,
				...patch,
			},
			recipient,
			policy,
		);
	verify({});
	for (const patch of [
		{ amount: "23001" },
		{ payTo: "other" },
		{ amount: "0" },
		{ network: "stellar:pubnet" },
		{ asset: "USD" },
	])
		assert.throws(() => verify(patch));
});
test("sync fails closed with last snapshot intact", async () => {
	const last = JSON.parse(readFileSync("public/network.json")),
		before = structuredClone(last);
	await assert.rejects(
		sync(last, async () => {
			throw Error("unavailable");
		}),
		/unavailable/,
	);
	assert.deepEqual(last, before);
	assert.equal(new Set(last.rows.map((r) => r.hash)).size, last.rows.length);
	assert.throws(() =>
		dailyRows({ days: [{ chain: "stellar", day: "2026-12-16", extUsd: -1 }] }),
	);
});
