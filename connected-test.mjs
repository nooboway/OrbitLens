import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const base = process.env.ORBIT_URL;
const token = process.env.ORBIT_TOKEN;
if (!token || !base) throw Error("Configure ORBIT_URL and ORBIT_TOKEN");
const records = await (
  await fetch(base + "/api/v1/traces", {
    headers: { authorization: "Bearer " + token },
    redirect: "error",
  })
).json();
assert.equal(records.length, 2);
assert.deepEqual(records.map((r) => r.integrity.delivery).sort(), [
  "invalid",
  "validated",
]);
assert.ok(records.every((r) => r.integrity.financial === "matched"));
const invalid = records.find((r) => r.integrity.delivery === "invalid");
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(8000);
    await page.goto(base + "/payments/" + invalid.trace, {
      waitUntil: "networkidle",
    });
    assert.ok(
      !(await page.innerText("main")).includes(invalid.evidence.transaction),
    );
    await page.getByLabel("Source token").fill(token);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page
      .getByText(invalid.evidence.transaction, { exact: true })
      .waitFor();
    await page.getByRole("link", { name: "Explorer", exact: true }).click();
    await page.getByText(/2 observed interactions/).waitFor();
    await page.getByText("0.005 XLM", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Refresh" }).click();
    await page.getByText(/2 observed interactions/).waitFor();
    await page.getByRole("link", { name: "Reconciliation" }).click();
    await page
      .getByText(invalid.trace.slice(0, 8), { exact: false })
      .first()
      .click();
    await page
      .getByText(invalid.evidence.transaction, { exact: true })
      .waitFor();
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByText(/Trace unavailable/).waitFor();
    console.log("Private investigation passed", width);
  }
} finally {
  await browser.close();
}
