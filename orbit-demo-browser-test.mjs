// Final hardening judge experience browser acceptance: landing headline, /demo
// interactive A-F experiment, integrity & Sybil actions, live Soroban Testnet
// independent verification, and desktop/mobile zero-overflow screenshots.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const PORT = 3326;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = "docs/orbit/final-hardening/evidence/screenshots";
mkdirSync(SHOTS, { recursive: true });
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
app.stdout.on("data", (d) => (log += d));
app.stderr.on("data", (d) => (log += d));
let browser;

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(BASE + "/api/v1/health")).ok) break; } catch {}
    await pause(250);
  }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. Landing viewport
  await page.goto(BASE + "/");
  await page.getByRole("heading", { level: 1, name: /Why should a thousand AI agents pay to learn the same thing/ }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "landing desktop overflow");
  await page.screenshot({ path: `${SHOTS}/01-landing-desktop.png`, fullPage: true });

  // 2. Interactive /demo experiment (A through F)
  await page.getByRole("link", { name: "Run experiment" }).first().click();
  await page.waitForURL("**/demo");
  await page.getByText("Six-baseline comparison (A through F)").waitFor();
  await page.getByText("E: Hardened centralized cache").waitFor();
  await page.getByText("F: Orbit (verifiable collective intelligence)").waitFor();
  assert.match(await page.locator(".demo-results").innerText(), /SIMULATION/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "demo desktop overflow");
  await page.screenshot({ path: `${SHOTS}/02-demo-experiment-desktop.png`, fullPage: true });

  // 3. Integrity & Sybil stress tests
  await page.getByRole("button", { name: "Try duplicate observation" }).click();
  await page.getByText(/duplicate contribution\(s\) rejected/i).waitFor();
  await page.getByRole("button", { name: "Inject untrusted claims" }).click();
  await page.getByText(/unverified\/malicious claims rejected/i).waitFor();
  await page.getByRole("button", { name: "Simulate Sybil burst" }).click();
  await page.getByText(/Sybil burst observations capped/i).waitFor();
  await page.screenshot({ path: `${SHOTS}/03-demo-sybil-integrity-desktop.png`, fullPage: true });
  await page.getByRole("button", { name: "Exclude stale evidence" }).click();
  await page.getByText(/stale observation\(s\) excluded/i).waitFor();
  await page.getByRole("button", { name: "Cold start without shared evidence" }).click();
  await page.getByText(/Abstained \(insufficient fresh evidence\)/).waitFor();
  await page.getByRole("button", { name: "Show no-benefit case" }).click();
  await page.getByText("Structured extraction API:").first().waitFor();

  // 4. Genuine Stellar Testnet + Live Soroban Independent Verification
  const evSection = page.locator("#evidence");
  await evSection.scrollIntoViewIfNeeded();
  assert.match(await evSection.innerText(), /CONTROLLED TESTNET/);
  assert.match(await evSection.innerText(), /MERCHANT_SIGNED/);
  assert.match(await evSection.innerText(), /Stellar Expert/);
  await page.getByRole("button", { name: "Verify genuine commitment on Soroban" }).click();
  await page.getByText(/VERIFIED ACTIVE on Stellar Testnet/i).waitFor({ timeout: 25000 });
  await evSection.screenshot({ path: `${SHOTS}/04-demo-soroban-verified-desktop.png` });
  await page.getByRole("button", { name: "Test tampered commitment" }).click();
  await page.getByText(/NOT ACTIVE \/ REJECTED/i).waitFor({ timeout: 25000 });

  // 5. Mobile 390px responsiveness
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "demo mobile overflow");
  await page.screenshot({ path: `${SHOTS}/05-demo-mobile.png`, fullPage: true });

  const mobileLanding = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobileLanding.goto(BASE + "/");
  await mobileLanding.getByRole("heading", { level: 1, name: /Why should a thousand AI agents/ }).waitFor();
  assert.equal(await mobileLanding.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "landing mobile overflow");
  await mobileLanding.screenshot({ path: `${SHOTS}/06-landing-mobile.png`, fullPage: true });
  await mobileLanding.close();

  assert.deepEqual(errors, [], "page errors");
  console.log("ORBIT FINAL HARDENING BROWSER TESTS PASSED");
} catch (e) {
  console.error("ORBIT FINAL HARDENING BROWSER TEST FAILED:", e);
  console.error(log.slice(-1200));
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
