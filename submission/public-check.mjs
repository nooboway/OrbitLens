import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const base = process.env.ORBIT_URL ?? "http://127.0.0.1:3483";
const rows = JSON.parse(readFileSync("docs/sprint-testnet.json"));
const browser = await chromium.launch({ channel: "chrome" });
try {
	for (const width of [1280, 390]) {
		const page = await browser.newPage({ viewport: { width, height: 900 } });
		page.setDefaultTimeout(45000);
		await page.goto(base, { waitUntil: "networkidle" });
		await page.getByRole("link", { name: /x402 .*Valid forecast/i }).click();
		for (const row of rows) {
			await page.getByText(row.evidence.transaction, { exact: true }).waitFor();
			assert.equal(new URL(page.url()).pathname, "/payments/" + row.trace);
			const body = await page.innerText("main");
			assert(body.includes("Response digest: matched"));
			assert(body.includes("Client validation: " + row.integrity.delivery));
			await page.getByText("Merchant observation and digest").click();
			assert(
				(await page.innerText("main")).includes(
					row.responses[0].record.observation.proof.sha256,
				),
			);
			assert(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			await page.getByRole("link", { name: /Compare the .* forecast/ }).click();
		}
		await page.goto(base + "/about", { waitUntil: "networkidle" });
		assert(
			(await page.innerText("body")).includes(
				"Built for Stellar's 2026 Evolution",
			),
		);
		assert(
			(await page.innerText("body")).includes(
				"Stellar enables machines to pay. OrbitLens helps developers understand what happened when they did.",
			),
		);
		console.log("Public pair and About passed", width);
		await page.close();
	}
} finally {
	await browser.close();
}
