// Final judge experience browser acceptance: landing headline, /demo interactive
// experiment, integrity actions, controlled Stellar evidence, mobile overflow.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const PORT = 3326, BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = "docs/orbit/final/evidence/screenshots";
mkdirSync(SHOTS, { recursive: true });
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
let browser;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {} await pause(250); }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/");
  await page.getByRole("heading", { level: 1, name: /Why should a thousand AI agents pay to learn the same thing/ }).waitFor();
  assert.match(await page.locator("body").innerText(), /What one agent learns, every agent benefits from/);
  await page.screenshot({ path: `${SHOTS}/01-landing-final-desktop.png`, fullPage: true });
  await page.getByRole("link", { name: "Run experiment" }).first().click();
  await page.waitForURL("**/demo");
  await page.getByRole("heading", { level: 1, name: /Why should a thousand AI agents pay to learn the same thing/ }).waitFor();
  await page.getByText("Strategy comparison").waitFor();
  await page.getByText("E · Orbit collective intelligence").waitFor();
  assert.match(await page.locator(".demo-results").innerText(), /SIMULATION/);
  assert.match(await page.locator(".demo-results").innerText(), /E · Orbit collective intelligence/);
  assert.match(await page.locator(".demo-results").innerText(), /D · Centralized shared cache/);
  assert.match(await page.locator(".demo-results").innerText(), /Agent-level supplier decisions/);
  assert.match(await page.locator(".demo-results").innerText(), /verification overhead/i);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "demo desktop overflow");
  await page.screenshot({ path: `${SHOTS}/02-demo-results-desktop.png`, fullPage: true });
  // Integrity actions exercise actual API/engine.
  await page.getByRole("button", { name: "Try duplicate observation" }).click();
  await page.getByText(/duplicate contribution\(s\) rejected/i).waitFor();
  await page.getByRole("button", { name: "Inject untrusted claims" }).click();
  await page.getByText(/unverified\/malicious claims rejected/i).waitFor();
  assert.equal(await page.getByLabel("Evidence scenario").inputValue(), "untrusted");
  await page.screenshot({ path: `${SHOTS}/03-demo-integrity-untrusted-desktop.png`, fullPage: true });
  await page.getByRole("button", { name: "Exclude stale evidence" }).click();
  await page.getByText(/stale observation\(s\) excluded/i).waitFor();
  await page.getByRole("button", { name: "Cold start without shared evidence" }).click();
  await page.getByText(/no shared evidence \(cold start\)/).or(page.getByText(/Cold-start abstains entirely/)).first().waitFor();
  await page.getByRole("button", { name: "Show no-benefit case" }).click();
  await page.getByText("Structured extraction API:").first().waitFor();
  // Controlled testnet evidence panel.
  const evSection = page.locator("#evidence");
  await evSection.scrollIntoViewIfNeeded();
  assert.match(await evSection.innerText(), /CONTROLLED TESTNET/);
  assert.match(await evSection.innerText(), /Genuine Stellar integration/i);
  const evText = await evSection.innerText();
  assert.match(evText, /View on Stellar Expert/);
  assert.match(evText, /SERVER_VALIDATED/);
  assert.match(evText, /not external market validation/i);
  await evSection.screenshot({ path: `${SHOTS}/04-demo-stellar-evidence-desktop.png` });
  // Mobile.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "demo mobile overflow");
  await page.screenshot({ path: `${SHOTS}/05-demo-mobile.png`, fullPage: true });
  const mobileLanding = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobileLanding.goto(BASE + "/");
  await mobileLanding.getByRole("heading", { level: 1, name: /Why should a thousand AI agents/ }).waitFor();
  assert.equal(await mobileLanding.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "landing mobile overflow");
  await mobileLanding.screenshot({ path: `${SHOTS}/06-landing-final-mobile.png`, fullPage: true });
  await mobileLanding.close();
  assert.deepEqual(errors, [], "page errors");
  console.log("ORBIT FINAL DEMO BROWSER TESTS PASSED");
} catch (e) {
  console.error("ORBIT FINAL DEMO BROWSER TEST FAILED:", e);
  console.error(log.slice(-1200));
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
