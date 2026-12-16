import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { XLM_SAC_TESTNET as asset } from "@stellar/mpp";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync, readFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const live = process.argv[2] === "--authorize-disposable-testnet",
	file = "docs/sprint-testnet.json";
if (live && existsSync(file))
	throw Error("Existing run. Replay without authorization instead.");
const db = new PGlite();
await db.waitReady;
const socket = new PGLiteSocketServer({
	db,
	host: "127.0.0.1",
	port: 55447,
	maxConnections: 5,
});
await socket.start();
const origin = "http://127.0.0.1:3498",
	url = origin + "/api/v1/",
	token = () => randomBytes(32).toString("hex"),
	buyer = token(),
	seller = token();
const env = { ...process.env };
for (const key of Object.keys(env))
	if (/^(ORBIT_|DEMO_|DATABASE_URL|VERCEL_)/.test(key)) delete env[key];
const run = (args, opts = {}, stdio = "inherit") =>
	spawn(process.execPath, args, { env: { ...env, ...opts }, stdio });
const exec = async (args, opts) =>
	assert.equal((await once(run(args, opts), "exit"))[0], 0);
const headers = (t) => ({
	authorization: "Bearer " + t,
	"content-type": "application/json",
});
const get = async (path = "traces", t = buyer) =>
	fetch(url + path, { headers: headers(t) });
const post = async (path, t, data) =>
	fetch(url + path, {
		headers: headers(t),
		method: "POST",
		body: JSON.stringify(data),
	});
const pause = (ms) => new Promise((r) => setTimeout(r, ms)),
	temp = mkdtempSync(join(tmpdir(), "sprint-"));
const database = {
	DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55447/postgres",
};
let api, merchant, browser;
try {
	for (const [name, key] of [
		["private-buyer", buyer],
		["private-seller-demo", seller],
	])
		await exec(["migrate.mjs"], {
			...database,
			ORBIT_SOURCE: name,
			ORBIT_SOURCE_TOKEN: key,
		});
	api = run(
		[
			"node_modules/next/dist/bin/next",
			"start",
			"-H",
			"127.0.0.1",
			"-p",
			"3498",
		],
		{
			...database,
			ORBIT_MERCHANT_PAIRS: JSON.stringify({
				"private-seller-demo": "private-buyer",
			}),
		},
	);
	for (let i = 0; i < 35; i++) {
		try {
			if ((await get("health")).ok) break;
		} catch {}
		await pause(300);
	}
	assert.equal((await get("traces", seller)).status, 403);
	assert.equal((await post("merchant", buyer, {})).status, 403);
	assert.equal((await post("events", seller, {})).status, 403);
	console.log("Role checks passed");
	if (live) {
		const recipient = Keypair.random(),
			payer = Keypair.random(),
			sponsor = Keypair.random();
		for (const k of [recipient, payer, sponsor]) {
			const r = await fetch(
				"https://friendbot.stellar.org/?addr=" + k.publicKey(),
				{ signal: AbortSignal.timeout(50000) },
			);
			if (!r.ok) throw Error("Friendbot HTTP " + r.status);
		}
		for (const protocol of ["x402", "mpp"]) {
			const mpp = protocol === "mpp",
				port = mpp ? 4432 : 4431,
				path = mpp ? "/mpp/weather/invalid" : "/x402/weather/current";
			const target = "http://127.0.0.1:" + port + path;
			merchant = run(
				["examples/merchant.mjs"],
				{
					DEMO_SPONSOR: sponsor.secret(),
					DEMO_RECIPIENT: recipient.publicKey(),
					DEMO_PORT: String(port),
					DEMO_RESOURCE: path,
					DEMO_MPP_AMOUNT: "0.0017",
					DEMO_X402_AMOUNT: "23000",
					ORBIT_URL: origin,
					ORBIT_MERCHANT_TOKEN: seller,
				},
				["ignore", "pipe", "inherit"],
			);
			await Promise.race([
				once(merchant.stdout, "data"),
				once(merchant, "exit").then(() => {
					throw Error("merchant exit");
				}),
			]);
			const policy = join(temp, protocol + ".json");
			writeFileSync(
				policy,
				JSON.stringify({
					url: target,
					network: "stellar:testnet",
					asset,
					recipient: recipient.publicKey(),
					protocol,
					max: mpp ? "18000" : "24000",
					validation: "forecast",
				}),
			);
			await exec(["cli.mjs", "pay", target, "--policy", policy, "--approve"], {
				DEMO_PAYER: payer.secret(),
				ORBIT_URL: origin,
				ORBIT_TOKEN: buyer,
			});
			await pause(1400);
			merchant.kill();
			merchant = null;
			const rows = await (await get()).json();
			writeFileSync(file, JSON.stringify(rows, null, 2) + "\n");
			console.log(rows.map((r) => [r.integrity, r.responses?.[0]?.content]));
		}
	} else {
		for (const r of JSON.parse(readFileSync(file))) {
			for (const e of r.events)
				assert.equal((await post("events", buyer, e)).status, 201);
			const report = r.responses[0].record;
			assert.equal((await post("merchant", seller, report)).status, 201);
			assert.equal((await post("merchant", seller, report)).status, 200);
		}
	}
	const rows = await (await get()).json();
	assert.equal(rows.length, 2);
	browser = await chromium.launch({ channel: "chrome" });
	const explorer = await browser.newPage();
	await explorer.goto(origin + "/explorer", { waitUntil: "networkidle" });
	await explorer
		.getByLabel("Network", { exact: true })
		.selectOption("Mainnet", { timeout: 8000 });
	await explorer
		.getByText("Stellar mainnet observations", { exact: true })
		.waitFor({ timeout: 8000 });
	if (process.argv.includes("--screens"))
		await explorer.screenshot({
			path: "submission/screenshots/sprint-mainnet.png",
			fullPage: true,
		});
	await explorer.close();
	for (const r of rows) {
		assert.equal(r.integrity.financial, "matched");
		assert.equal(
			r.integrity.delivery,
			r.events[0].protocol === "mpp" ? "invalid" : "validated",
		);
		assert.equal(r.responses[0].association, "consistent");
		assert.equal(r.responses[0].content, "matched");
		const page = await browser.newPage();
		await page.goto(origin + "/payments/" + r.trace, {
			waitUntil: "networkidle",
		});
		await page.getByLabel("Source token").fill(buyer);
		await page.getByRole("button", { name: "Connect", exact: true }).click();
		await page.getByText("Merchant response", { exact: true }).waitFor();
		assert((await page.innerText("main")).includes("Response digest: matched"));
		assert.equal(await page.getByLabel("Source token").count(), 0);
		assert(!(await page.innerText("body")).includes(buyer));
		if (process.argv.includes("--screens"))
			await page.screenshot({
				path: "submission/screenshots/sprint-" + r.events[0].protocol + ".png",
				fullPage: true,
			});
		await page.close();
		console.log("Payment DNA passed", r.trace, r.evidence.ledger);
	}
} finally {
	await browser?.close();
	merchant?.kill();
	if (api) {
		api.kill();
		await once(api, "exit");
	}
	await socket.stop();
	await db.close();
}
