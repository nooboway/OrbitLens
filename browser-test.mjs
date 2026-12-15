import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.ORBIT_BROWSER ?? "chrome",
  headless: true,
});
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(pathToFileURL(resolve("public/index.html")).href);
    await page.getByRole("button", { name: "Reconciliation" }).click();
    await page.getByLabel("Payment protocol").selectOption("x402");
    await page.getByLabel("Search traces").fill("/x402/invalid");
    const cards = page.locator("main details");
    assert.equal(await cards.count(), 1);
    await cards.locator("summary").click();
    assert.match(
      await cards.innerText(),
      /Payment settled. The forecast failed client validation/,
    );
    assert.match(await cards.innerText(), /ledger [0-9]+/);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Passed historical investigation at " + width + "px");
  }
} finally {
  await browser.close();
}
