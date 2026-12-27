// Builds the Orbit Final Experience Release Review package in:
//   C:\Users\dev\Downloads\Orbit-Final-Experience-Review\
// Includes:
//   - Orbit-Final-Experience-Visual-Review.pdf (all 10 required actual app screenshots)
//   - Orbit-Before-After-Comparison.pdf (Before 5e0c59b vs After final experience)
//   - Orbit-Final-Experience-Walkthrough.mp4 (live interactive experiment & Soroban verification)
//   - Security, Usability, Release Acceptance, and Submission markdown reports
//   - Original desktop/mobile screenshots + sanitized evidence & test summaries

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const OUT = "docs/orbit/final-experience/owner-review";
const DL = "C:/Users/dev/Downloads/Orbit-Final-Experience-Review";
const SHOTS = "docs/orbit/final-experience/screenshots";
const BEFORE = "docs/orbit/final-experience/before";
mkdirSync(OUT, { recursive: true });

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const img = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");
const metrics = JSON.parse(readFileSync("docs/orbit/final-experience/browser-metrics.json", "utf8"));

const tenShots = [
  ["01-homepage-desktop.png", "1. Homepage (1440px)", "Three-second hook ('One agent learns. Every agent benefits.'), benchmark-driven collective network diagram, minimal 5-link nav, and direct Launch experiment CTA."],
  ["02-experiment-initial.png", "2. Experiment initial state (1440px)", "Opens straight into the Interactive Procurement Network with zero repeated hero. Side-by-side Independent Agents vs Agents using Orbit."],
  ["03-experiment-in-progress.png", "3. Experiment in progress (1440px)", "Engine-instrumented deterministic replay updating live spend, calibration cost, accepted/failed outcomes, and shared observation reuse."],
  ["04-experiment-completed.png", "4. Completed economic comparison (1440px)", "Concise result takeaway derived directly from the benchmark engine, preserving honest trade-offs against Hardened Central Cache (E)."],
  ["05-shared-evidence-network.png", "5. Shared evidence visualization", "Close-up of the split procurement network showing Independent repeated calibration vs Orbit verified memory routing."],
  ["06-adversarial-scenario.png", "6. Adversarial scenario — Reputation manipulation", "Interactive stress-test showing what changed, affected agents, what Orbit detected, ineligible evidence, decision response, and trade-offs."],
  ["07-six-baseline-advanced.png", "7. Six-baseline advanced comparison (A through F)", "Progressive disclosure reveals all six baselines including Hardened Centralized Cache (E) vs Orbit (F) with operator-dependence and portability columns."],
  ["08-stellar-verification.png", "8. Genuine Stellar Testnet & live Soroban verification", "Inspectable 6-stage lifecycle, native XLM stroops clearly separated from synthetic USD, and live Testnet RPC confirmation from CDOOJJ...SOH."],
  ["09-mobile-homepage.png", "9. Mobile homepage (390px)", "Single 64px header row with collapsible menu toggle, zero horizontal overflow, immediate above-the-fold comprehension."],
  ["10-mobile-experiment.png", "10. Mobile experiment (390px)", "Responsive interactive procurement network with >= 44px touch targets and zero clipped controls."],
];

const visualHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 12mm; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; font-size: 10px; line-height: 1.42; margin: 0; }
h1 { font-size: 24px; margin: 0 0 6px; letter-spacing: -0.4px; }
h2 { font-size: 14.5px; color: #164bb8; margin: 12px 0 5px; border-bottom: 1px solid #c9d5e4; padding-bottom: 3px; }
p { margin: 0 0 6px; color: #27364a; }
.badge { display: inline-block; background: #0e1a2b; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 9px; font-weight: 700; }
.hero { background: #f3f6fa; border: 1px solid #c9d5e4; border-radius: 8px; padding: 12px; margin: 8px 0; }
.page { page-break-before: always; }
.shot { border: 1px solid #c9d5e4; border-radius: 6px; margin-top: 8px; overflow: hidden; background: #f3f6fa; }
.shot img { width: 100%; display: block; object-fit: contain; }
.small { font-size: 8.5px; color: #42536b; }
table { width: 100%; border-collapse: collapse; font-size: 9px; margin: 6px 0; }
th, td { border-bottom: 1px solid #dbe3ee; padding: 4px 5px; text-align: left; }
</style></head><body>
<h1>Orbit — Final Product Experience Visual Review</h1>
<p class="small">Branch: feature/orbit-final-experience | Date: ${new Date().toISOString().slice(0, 10)} | Stellar Hacks: Full Orbit (Deadline: 2026-12-29 20:00 UTC)</p>
<div class="hero">
  <span class="badge">RECOMMENDATION: CONDITIONAL GO</span>
  <p style="margin-top:8px"><b>Transformation:</b> Rebuilt Orbit from a dense research layout into an interactive autonomous commerce product centered on an engine-instrumented side-by-side Procurement Network, 6-scenario adversarial stress-testing, progressive A–F benchmark disclosure, and one-click live Soroban Testnet verification.</p>
  <p><b>Security &amp; Accuracy Closed:</b> Connection-level DNS rebinding address pinning (11/11 hardening tests); native XLM stroops (20,000 stroops = 0.002 XLM) separated from synthetic USD; 5-viewport responsive acceptance (1440px, 1280px, 768px, 390px, 360px) with 0 errors.</p>
</div>
<h2>Measured Browser Performance</h2>
<table>
  <tr><th>Metric</th><th>Measured Value</th><th>Notes</th></tr>
  <tr><td>Initial homepage load (1440px)</td><td>${metrics.timingsMs.homepageLoad} ms</td><td>Local production Next.js build, zero DB</td></tr>
  <tr><td>Time to interactive experiment (/demo)</td><td>${metrics.timingsMs.experimentInteractive} ms</td><td>Deterministic engine stream ready immediately</td></tr>
  <tr><td>Live Soroban Testnet RPC verification</td><td>${metrics.timingsMs.sorobanLiveVerify} ms</td><td>Direct query to soroban-testnet.stellar.org</td></tr>
</table>
${tenShots.map(([f, t, c]) => `<div class="page"><h2>${esc(t)}</h2><p>${esc(c)}</p><div class="shot"><img src="${img(join(SHOTS, f))}" alt="${esc(t)}"/></div></div>`).join("")}
</body></html>`;

const beforeAfterHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 11mm; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; font-size: 10px; line-height: 1.4; margin: 0; }
h1 { font-size: 22px; margin: 0 0 6px; }
h2 { font-size: 14px; color: #164bb8; margin: 10px 0 6px; border-bottom: 1px solid #c9d5e4; padding-bottom: 3px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.box { border: 1px solid #c9d5e4; border-radius: 6px; padding: 8px; background: #f3f6fa; }
.box img { width: 100%; max-height: 142mm; object-fit: contain; object-position: top; display: block; border: 1px solid #dbe3ee; background: #fff; }
.page { page-break-before: always; }
</style></head><body>
<h1>Orbit — Before vs After Product Experience Comparison</h1>
<p>Comparing prior baseline (<code>feature/orbit-final-hardening @ 5e0c59b</code>) against the new flagship product experience (<code>feature/orbit-final-experience</code>).</p>
<h2>1. Desktop Homepage (1440px)</h2>
<div class="grid">
  <div class="box"><b>Before (5e0c59b):</b> Dense headline, static math table, multi-link header.<img src="${img(join(BEFORE, "before-landing-desktop.png"))}" /></div>
  <div class="box"><b>After (Final Experience):</b> Crisp 3-second hook, benchmark-driven collective network visual, minimal nav.<img src="${img(join(SHOTS, "01-homepage-desktop.png"))}" /></div>
</div>
<div class="page">
<h2>2. Interactive Experiment (/demo, 1440px)</h2>
<div class="grid">
  <div class="box"><b>Before (5e0c59b):</b> Repeated homepage hero above form &amp; dense table.<img src="${img(join(BEFORE, "before-demo-desktop.png"))}" /></div>
  <div class="box"><b>After (Final Experience):</b> Opens directly into side-by-side Interactive Procurement Network with live replay.<img src="${img(join(SHOTS, "04-experiment-completed.png"))}" /></div>
</div>
</div>
<div class="page">
<h2>3. Mobile Experience (390px)</h2>
<div class="grid">
  <div class="box"><b>Before (5e0c59b):</b> Multi-row stacked mobile navigation above hero.<img src="${img(join(BEFORE, "before-landing-mobile.png"))}" /></div>
  <div class="box"><b>After (Final Experience):</b> Single 64px header row with collapsible menu drawer.<img src="${img(join(SHOTS, "09-mobile-homepage.png"))}" /></div>
</div>
</div>
</body></html>`;

writeFileSync(join(OUT, "Orbit-Final-Experience-Visual-Review.html"), visualHtml);
writeFileSync(join(OUT, "Orbit-Before-After-Comparison.html"), beforeAfterHtml);

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3331"], {
  env: { ...process.env, DATABASE_URL: "" },
  stdio: "ignore",
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:3331/api/v1/health")).ok) break; } catch {}
    await pause(250);
  }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });

  // 1. Render Visual Review PDF & Before/After PDF
  const p1 = await browser.newPage();
  await p1.setContent(visualHtml, { waitUntil: "load" });
  await p1.pdf({ path: join(OUT, "Orbit-Final-Experience-Visual-Review.pdf"), format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" } });
  await p1.close();

  const p2 = await browser.newPage();
  await p2.setContent(beforeAfterHtml, { waitUntil: "load" });
  await p2.pdf({ path: join(OUT, "Orbit-Before-After-Comparison.pdf"), format: "A4", landscape: true, printBackground: true, margin: { top: "11mm", bottom: "11mm", left: "11mm", right: "11mm" } });
  await p2.close();

  // 2. Record 60-80s Interactive Walkthrough MP4 centered on the live Procurement Network & Soroban verification
  const vctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: join(OUT, "video"), size: { width: 1280, height: 800 } },
  });
  const vp = await vctx.newPage();
  const vid = vp.video();
  const cap = async (t) =>
    vp.evaluate((x) => {
      let e = document.getElementById("cap");
      if (!e) {
        e = document.createElement("div");
        e.id = "cap";
        e.style.cssText = "position:fixed;left:18px;right:18px;bottom:14px;z-index:99999;background:#0e1a2b;color:#fff;padding:10px 15px;border-radius:8px;font:600 14.5px/1.35 Segoe UI,Arial,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.28)";
        document.body.appendChild(e);
      }
      e.textContent = x;
    }, t);

  await vp.goto("http://127.0.0.1:3331/", { waitUntil: "networkidle" });
  await cap("Orbit: One agent learns. Every agent benefits. Shared memory of verified purchases on Stellar.");
  await pause(4500);

  await vp.getByRole("link", { name: "Launch experiment" }).first().click();
  await vp.waitForURL("**/demo");
  await vp.getByText("Independent agents").waitFor();
  await cap("Side-by-side Interactive Procurement Network: Independent calibration vs Orbit verified shared memory.");
  await pause(7500); // Watch live engine replay animate!

  await vp.getByRole("button", { name: "Skip to result" }).click();
  await vp.getByText(/Result:/).waitFor();
  await cap("Completed benchmark: Orbit cuts cost per acceptable outcome by reusing verified observations instead of recalibrating.");
  await pause(4500);

  await vp.locator("#stress-test").scrollIntoViewIfNeeded();
  await vp.getByRole("button", { name: "Reputation manipulation" }).click();
  await vp.getByText(/Correlated Sybil identities/).waitFor();
  await cap("Adversarial stress-test: Orbit detects and caps correlated Sybil bursts while naive caches get poisoned.");
  await pause(4500);

  await vp.locator(".exp-advanced summary").click();
  await vp.locator(".exp-advanced").scrollIntoViewIfNeeded();
  await cap("Fair six-baseline benchmark (A–F): Hardened Central Cache (E) vs Orbit (F) — honest portability vs cost trade-off.");
  await pause(4500);

  await vp.locator("#evidence").scrollIntoViewIfNeeded();
  await cap("Genuine Stellar Testnet purchases (MPP & x402) anchored on Protocol 30 Soroban registry CDOOJJ...SOH.");
  await pause(3500);

  await vp.getByRole("button", { name: "Verify selected commitment on Soroban" }).click();
  await vp.getByText(/VERIFIED ACTIVE on live Stellar Testnet RPC/i).waitFor({ timeout: 25000 });
  await cap("One-click live Stellar Testnet RPC verification confirms Active commitment with zero database access.");
  await pause(5000);

  await vp.getByRole("button", { name: "Test altered commitment" }).click();
  await vp.getByText(/NOT ACTIVE \/ REJECTED/i).waitFor({ timeout: 25000 });
  await cap("Tamper detection: altered commitment immediately rejected by Soroban.");
  await pause(4000);

  await vp.setViewportSize({ width: 390, height: 844 });
  await vp.evaluate(() => window.scrollTo(0, 0));
  await cap("Responsive mobile experience (390px): single-row header, zero overflow, zero wallet required.");
  await pause(3500);
  await vctx.close();

  const webm = await vid.path();
  const conv = await browser.newPage();
  const b64 = readFileSync(webm).toString("base64");
  const mp4 = await conv.evaluate(async ({ b64 }) => {
    const v = document.createElement("video");
    v.src = "data:video/webm;base64," + b64;
    v.muted = true;
    document.body.appendChild(v);
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(Error("load")); });
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = 800;
    const x = c.getContext("2d");
    const st = c.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E01E") ? "video/mp4;codecs=avc1.42E01E" : "video/mp4";
    const rec = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: 2_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.start(1000);
    let done = false;
    v.onended = () => (done = true);
    const draw = () => { if (v.videoWidth) x.drawImage(v, 0, 0, c.width, c.height); if (!done) requestAnimationFrame(draw); };
    await v.play();
    draw();
    await new Promise((r) => { const iv = setInterval(() => { if (done) { clearInterval(iv); r(); } }, 200); });
    await new Promise((r) => setTimeout(r, 800));
    rec.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks, { type: "video/mp4" }).arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }, { b64 });
  writeFileSync(join(OUT, "Orbit-Final-Experience-Walkthrough.mp4"), Buffer.from(mp4, "base64"));
  await conv.close();

  // 3. Populate C:\Users\dev\Downloads\Orbit-Final-Experience-Review\
  rmSync(DL, { recursive: true, force: true });
  mkdirSync(join(DL, "screenshots"), { recursive: true });
  mkdirSync(join(DL, "evidence"), { recursive: true });

  copyFileSync(join(OUT, "Orbit-Final-Experience-Visual-Review.pdf"), join(DL, "Orbit-Final-Experience-Visual-Review.pdf"));
  copyFileSync(join(OUT, "Orbit-Final-Experience-Walkthrough.mp4"), join(DL, "Orbit-Final-Experience-Walkthrough.mp4"));
  copyFileSync(join(OUT, "Orbit-Before-After-Comparison.pdf"), join(DL, "Orbit-Before-After-Comparison.pdf"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Security-Remediation.md", join(DL, "Orbit-Final-Security-Remediation.md"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Usability-Report.md", join(DL, "Orbit-Final-Usability-Report.md"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Release-Acceptance.md", join(DL, "Orbit-Final-Release-Acceptance.md"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Submission.md", join(DL, "Orbit-Final-Submission.md"));

  for (const [f] of tenShots) copyFileSync(join(SHOTS, f), join(DL, "screenshots", f));
  for (const f of ["hardening-testnet-evidence.json", "sample-evidence-bundle.json", "competitive-benchmark-a-f.json"]) {
    copyFileSync(`docs/orbit/final-hardening/evidence/${f}`, join(DL, "evidence", f));
  }
  copyFileSync("docs/orbit/final-experience/browser-metrics.json", join(DL, "evidence", "browser-metrics.json"));

  const files = [];
  const walk = (d, rel = "") => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(d, e.name), r);
      else files.push({ path: `${DL}/${r}`, bytes: statSync(join(d, e.name)).size });
    }
  };
  walk(DL);
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), downloads: DL, fileCount: files.length, files }, null, 2));
  copyFileSync(join(OUT, "manifest.json"), join(DL, "manifest.json"));
  console.log(JSON.stringify({
    ok: true,
    downloads: DL,
    fileCount: files.length,
    visualPdfBytes: statSync(join(DL, "Orbit-Final-Experience-Visual-Review.pdf")).size,
    beforeAfterPdfBytes: statSync(join(DL, "Orbit-Before-After-Comparison.pdf")).size,
    mp4Bytes: statSync(join(DL, "Orbit-Final-Experience-Walkthrough.mp4")).size,
  }, null, 2));
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
