import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
const base = "http://127.0.0.1:3299";
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3299"],
  { stdio: "inherit", env: { ...process.env, DATABASE_URL: "" } },
);
try {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(base + "/api/v1/health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 880 } });
      page.setDefaultTimeout(6000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base);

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
    assert.equal((await fetch(base + "/api/v1/traces")).status, 503);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
