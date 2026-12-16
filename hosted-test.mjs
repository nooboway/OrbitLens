import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const base = process.env.ORBIT_URL;
assert.ok(base?.startsWith("https://"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 880 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const landing = await page.goto(base, { waitUntil: "networkidle" });
    assert.equal(landing.status(), 200);

    await page.getByText("Explore payments").click();
    await page.waitForSelector("table");
    await page.getByLabel("Protocol", { exact: true }).selectOption("x402");
    await page.getByLabel("Outcome").selectOption("Invalid delivery");
    await page.waitForFunction(
      () => document.querySelectorAll("tbody tr").length === 2,
    );
    await page.locator("td a").first().click();
    await page.getByText(/Clock discrepancy/).waitFor();
    await page.getByText("Transfer event and XDR").click();
    assert.match(await page.innerText("main"), /eventXdr/);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    for (const view of [
      "payments",
      "developers",
      "playground",
      "reconciliation",
    ]) {
      await page.goto(base + "/" + view, { waitUntil: "networkidle" });
      assert.equal(
        (await page.innerText("h1"))
          .toLowerCase()
          .includes(view === "developers" ? "integrate" : view),
        true,
      );
      if (view === "payments") {
        await page.getByRole("searchbox").fill("no-matching-payment");
        await page.getByText(/No matching traces/).waitFor();
      }
    }
    assert.deepEqual(errors, []);
    console.log("App passed", width);
  }
  const rows = JSON.parse(readFileSync("public/evidence.json"));
  assert.deepEqual(await (await fetch(base + "/api/v1/public")).json(), rows);
  assert.equal((await fetch(base + "/api/v1/traces")).status, 401);
} finally {
  await browser.close();
}
