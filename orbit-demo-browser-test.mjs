// Multi-viewport judge experience, performance, accessibility, and 10-screenshot acceptance suite.
// Tests: 1440px, 1280px, 768px, 390px, 360px; mobile nav; rapid scenario switching;
// live Soroban Testnet verification + tamper rejection; reduced-motion support.

import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const PORT = 3326;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = "docs/orbit/final-experience/screenshots";
mkdirSync(SHOTS, { recursive: true });
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(ORBIT_|DATABASE_URL|VERCEL_)/.test(k)) delete env[k];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
app.stdout.on("data", (d) => (log += d));
app.stderr.on("data", (d) => (log += d));
let browser;

const metrics = { viewports: [], timingsMs: {} };

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${BASE}/api/v1/health`)).ok) break; } catch {}
    await pause(250);
  }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. Homepage (1440px) + initial load timing
  const tHome0 = performance.now();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1, name: /One agent learns\. Every agent benefits\./ }).waitFor();
  metrics.timingsMs.homepageLoad = Math.round(performance.now() - tHome0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "homepage 1440px overflow");
  await page.screenshot({ path: `${SHOTS}/01-homepage-desktop.png`, fullPage: false });

  // 2. Launch experiment -> /demo (initial state & in-progress)
  const tExp0 = performance.now();
  await page.getByRole("link", { name: "Launch experiment" }).first().click();
  await page.waitForURL("**/demo");
  await page.getByRole("heading", { level: 1, name: /Interactive procurement network/ }).waitFor();
  await page.getByText("Independent agents").waitFor();
  await page.getByText("Agents using Orbit").waitFor();
  metrics.timingsMs.experimentInteractive = Math.round(performance.now() - tExp0);
  await page.screenshot({ path: `${SHOTS}/02-experiment-initial.png`, fullPage: false });

  // Let playback advance a few steps for in-progress screenshot
  await pause(900);
  await page.screenshot({ path: `${SHOTS}/03-experiment-in-progress.png`, fullPage: false });

  // 3. Skip to result -> completed economic comparison & shared evidence visualization
  await page.getByRole("button", { name: "Skip to result" }).click();
  await page.getByText(/Result:/).waitFor();
  await page.screenshot({ path: `${SHOTS}/04-experiment-completed.png`, fullPage: false });
  await page.locator(".exp-split").screenshot({ path: `${SHOTS}/05-shared-evidence-network.png` });

  // 4. Rapid repeated clicks cancellation safety + Adversarial scenario screenshot
  await page.getByRole("button", { name: "Expired intelligence" }).click();
  await page.getByRole("button", { name: "Reputation manipulation" }).click();
  await page.getByText(/Correlated Sybil identities/).waitFor();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await page.locator("#stress-test").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/06-adversarial-scenario.png`, fullPage: false });

  // 5. Advanced six-baseline comparison (A-F including Hardened Central Cache E vs Orbit F)
  await page.locator(".exp-advanced summary").click();
  await page.getByText("E: Hardened centralized cache").waitFor();
  await page.getByText("F: Orbit (verifiable collective intelligence)").waitFor();
  await page.locator(".exp-advanced").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/07-six-baseline-advanced.png`, fullPage: false });

  // 6. Genuine Stellar Testnet & One-Click Live Soroban Verification
  const evSection = page.locator("#evidence");
  await evSection.scrollIntoViewIfNeeded();
  const tSor0 = performance.now();
  await page.getByRole("button", { name: "Verify selected commitment on Soroban" }).click();
  await page.getByText(/VERIFIED ACTIVE on live Stellar Testnet RPC/i).waitFor({ timeout: 25000 });
  metrics.timingsMs.sorobanLiveVerify = Math.round(performance.now() - tSor0);
  await evSection.screenshot({ path: `${SHOTS}/08-stellar-verification.png` });

  await page.getByRole("button", { name: "Test altered commitment" }).click();
  await page.getByText(/NOT ACTIVE \/ REJECTED/i).waitFor({ timeout: 25000 });

  // 7. Multi-viewport overflow & mobile nav checks (1440, 1280, 768, 390, 360)
  for (const [w, h] of [[1440, 900], [1280, 800], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const homeOk = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.equal(homeOk, true, `homepage horizontal overflow at ${w}px`);
    if (w === 390) {
      await page.screenshot({ path: `${SHOTS}/09-mobile-homepage.png`, fullPage: false });
      // Verify collapsible mobile menu works
      const menuBtn = page.getByRole("button", { name: /Open navigation menu/i });
      await menuBtn.click();
      await page.locator("#orbit-mobile-nav").waitFor();
      await page.getByRole("button", { name: /Close navigation menu/i }).click();
    }
    await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
    await page.getByText("Independent agents").waitFor();
    const demoOk = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.equal(demoOk, true, `demo horizontal overflow at ${w}px`);
    if (w === 390) {
      await page.getByRole("button", { name: "Skip to result" }).click();
      await page.screenshot({ path: `${SHOTS}/10-mobile-experiment.png`, fullPage: false });
    }
    metrics.viewports.push({ width: w, height: h, homeOverflow: !homeOk, demoOverflow: !demoOk });
  }

  // 8. Reduced-motion accessibility check (completes immediately without forced motion)
  const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
  await rmPage.getByText(/Result:/).waitFor();
  await rmCtx.close();

  assert.deepEqual(errors, [], `Browser page errors: ${errors.join("; ")}`);
  writeFileSync("docs/orbit/final-experience/browser-metrics.json", JSON.stringify(metrics, null, 2));
  console.log("ORBIT FINAL EXPERIENCE BROWSER TESTS PASSED", JSON.stringify(metrics.timingsMs));
} catch (e) {
  console.error("ORBIT FINAL EXPERIENCE BROWSER TEST FAILED:", e);
  console.error(log.slice(-1200));
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
