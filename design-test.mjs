import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync("docs/hosted-evidence.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
try {
	const page = await browser.newPage({
		baseURL: "http://127.0.0.1:3483",
		reducedMotion: "reduce",
		permissions: ["clipboard-read", "clipboard-write"],
	});
	page.setDefaultTimeout(8000);
	await page.goto("/", { waitUntil: "networkidle" });
	for (const name of ["Request", "Challenge", "Settlement", "Delivery"]) {
		const button = page.getByRole("button", { name, exact: true });
		await button.press("Enter");
		assert.equal(await button.getAttribute("aria-pressed"), "true");
	}
	await page.getByText("Explore a real payment").click();
	await page.getByText(/View ledger 6270219/).waitFor();
	await page.goto("/developers", { waitUntil: "networkidle" });
	await page.getByText(/Full x402/).click();
	await page.getByRole("button", { name: "Copy" }).nth(2).click();
	assert.ok(
		(await page.evaluate(() => navigator.clipboard.readText())).includes(
			"createPaymentPayload",
		),
	);
	await page.goto("/payments", { waitUntil: "networkidle" });
	await page.getByLabel("Network").selectOption("Mainnet");
	await page.getByText(/Horizon confirmed/).waitFor();
	await page.getByText("Reset", { exact: true }).click();
	await page.getByText("17 observed interactions").waitFor();
	let count = 1;
	await page.route("**/api/v1/traces?*", (route) =>
		route.fulfill({ json: rows.slice(0, count) }),
	);
	await page.getByLabel("Source token").fill("fixture-only");
	await page.getByText("Connect", { exact: true }).click();
	await page.getByText("1 observed interactions").waitFor();
	count = 2;
	await page.getByText("Refresh", { exact: true }).click();
	await page.getByText("2 observed interactions").waitFor();
	await page.getByText("Sign out").click();
	await page.getByText("17 observed interactions").waitFor();
	console.log(
		"Replay, evidence link, clipboard, network reset, fixture refresh and sign-out passed",
	);
} finally {
	await browser.close();
}
