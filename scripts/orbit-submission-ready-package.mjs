// Records the final 80-85s Orbit-Final-Demo.mp4 (covering homepage, /demo network,
// adversarial stress-test, live Soroban verification, AND the operational /orbit
// demonstration workspace) and populates C:\Users\dev\Downloads\Orbit-Submission-Ready\

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const DL = "C:/Users/dev/Downloads/Orbit-Submission-Ready";
const SHOTS = join(DL, "screenshots");
const EVIDENCE = join(DL, "evidence");
rmSync(DL, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });
mkdirSync(EVIDENCE, { recursive: true });

const PORT = 3334;
const BASE = `http://127.0.0.1:${PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  env: { ...process.env, DATABASE_URL: "" },
  stdio: "ignore",
});
let browser;

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${BASE}/api/v1/health`)).ok) break; } catch {}
    await pause(250);
  }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });

  // Capture fresh screenshots of fixed homepage, representative-agent demo, and operational /orbit demo
  const sp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await sp.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await sp.getByText(/87\.6% lower cost per acceptable outcome/).waitFor();
  await sp.screenshot({ path: join(SHOTS, "01-homepage-fixed-1440.png"), fullPage: false });

  await sp.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
  await sp.getByText(/Showing 5 representative agents of 10 participants/).first().waitFor();
  await sp.getByRole("button", { name: "Skip to result" }).click();
  await sp.getByText(/Result:/).waitFor();
  await sp.screenshot({ path: join(SHOTS, "02-demo-representative-agents-1440.png"), fullPage: false });

  await sp.goto(`${BASE}/orbit`, { waitUntil: "networkidle" });
  await sp.getByRole("button", { name: "Try procurement workspace" }).click();
  await sp.getByRole("button", { name: "Start demonstration session" }).click();
  await sp.getByRole("button", { name: "Create requisition" }).click();
  await sp.getByRole("button", { name: "Decide with Orbit shared evidence" }).click();
  await sp.getByText(/RECOMMENDED/).first().waitFor();
  await sp.screenshot({ path: join(SHOTS, "03-orbit-workspace-decision-1440.png"), fullPage: false });
  await sp.getByRole("button", { name: "Create order" }).nth(1).click();
  await sp.getByRole("button", { name: "Approve as separate approver" }).click();
  await sp.getByRole("button", { name: /Run server-side validation/ }).click();
  await sp.getByText(/Validation verdict: ACCEPTABLE/i).waitFor();
  await sp.getByRole("button", { name: "Verify commitment live on Soroban Testnet" }).click();
  await sp.getByText(/Live Soroban RPC/).waitFor({ timeout: 25000 });
  await sp.getByRole("button", { name: "Test cross-org Agent B reuse" }).click();
  await sp.getByText(/Agent B \(peer organization\) decision/).waitFor();
  await sp.screenshot({ path: join(SHOTS, "04-orbit-workspace-verified-1440.png"), fullPage: true });
  await sp.close();

  // Record final 65-80s demo walkthrough MP4 following the exact 0-90s narrative
  const vctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: join(DL, "tmp-vid"), size: { width: 1280, height: 800 } },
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

  await vp.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await cap("Orbit: One agent learns. Every agent benefits. Shared verified purchasing memory on Stellar.");
  await pause(4500);

  await vp.getByRole("link", { name: "Launch experiment" }).first().click();
  await vp.waitForURL("**/demo");
  await vp.getByText("Independent agents").waitFor();
  await cap("Independent calibration vs Orbit verified shared memory (showing 5 representative agents of 10).");
  await pause(6500);

  await vp.getByRole("button", { name: "Skip to result" }).click();
  await vp.getByText(/Result:/).waitFor();
  await cap("Deterministic benchmark: 87.6% lower cost per acceptable outcome at 100 agents; honest A–F trade-offs.");
  await pause(4000);

  await vp.locator("#stress-test").scrollIntoViewIfNeeded();
  await vp.getByRole("button", { name: "Reputation manipulation" }).click();
  await cap("Sybil stress-test: correlated bursts capped while naive centralized caches get poisoned.");
  await pause(3500);

  await vp.locator("#evidence").scrollIntoViewIfNeeded();
  await vp.getByRole("button", { name: "Verify selected commitment on Soroban" }).click();
  await vp.getByText(/VERIFIED ACTIVE on live Stellar Testnet RPC/i).waitFor({ timeout: 25000 });
  await cap("Live Stellar Testnet Soroban verification (CDOOJJ...SOH) + tamper rejection.");
  await pause(4000);

  await vp.getByRole("button", { name: "Test altered commitment" }).click();
  await vp.getByText(/NOT ACTIVE \/ REJECTED/i).waitFor({ timeout: 25000 });
  await pause(2500);

  // Operational procurement workspace demo (65-80s)
  await vp.goto(`${BASE}/orbit`, { waitUntil: "networkidle" });
  await vp.getByRole("button", { name: "Try procurement workspace" }).click();
  await vp.getByRole("button", { name: "Start demonstration session" }).click();
  await cap("Operational procurement workspace: isolated 15-min demo session with real engine, approvals & validator.");
  await pause(2500);
  await vp.getByRole("button", { name: "Create requisition" }).click();
  await vp.getByRole("button", { name: "Decide with Orbit shared evidence" }).click();
  await vp.getByText(/RECOMMENDED/).first().waitFor();
  await pause(2500);
  await vp.getByRole("button", { name: "Create order" }).nth(1).click();
  await vp.getByRole("button", { name: "Approve as separate approver" }).click();
  await vp.getByRole("button", { name: /Run server-side validation/ }).click();
  await vp.getByText(/Validation verdict: ACCEPTABLE/i).waitFor();
  await vp.getByRole("button", { name: "Test cross-org Agent B reuse" }).click();
  await vp.getByText(/Agent B \(peer organization\) decision/).waitFor();
  await cap("Orbit: Verified procurement intelligence across organizations — one agent learns, every agent benefits.");
  await pause(4000);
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
  writeFileSync(join(DL, "Orbit-Final-Demo.mp4"), Buffer.from(mp4, "base64"));
  await conv.close();
  rmSync(join(DL, "tmp-vid"), { recursive: true, force: true });

  // Copy all required markdown deliverables & sanitized evidence
  copyFileSync("docs/orbit/final-acceptance/Orbit-Final-Release-Acceptance.md", join(DL, "Orbit-Final-Release-Acceptance.md"));
  copyFileSync("docs/orbit/final-acceptance/Orbit-Operational-Demo-Verification.md", join(DL, "Orbit-Operational-Demo-Verification.md"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Security-Remediation.md", join(DL, "Orbit-Final-Security-Assessment.md"));
  copyFileSync("docs/orbit/final-acceptance/Orbit-Human-Usability-Report.md", join(DL, "Orbit-Human-Usability-Report.md"));
  copyFileSync("docs/orbit/final-experience/Orbit-Final-Submission.md", join(DL, "Orbit-Final-Submission.md"));
  copyFileSync("docs/orbit/final-acceptance/Orbit-Final-Pitch-Script.md", join(DL, "Orbit-Final-Pitch-Script.md"));
  copyFileSync("C:/Users/dev/Downloads/Orbit-Hosted-Release-Acceptance/Orbit-Deployment-Manifest.md", join(DL, "Orbit-Deployment-Manifest.md"));
  copyFileSync("docs/orbit/final-hardening/14-ORGANIZER-CLARIFICATION.md", join(DL, "Orbit-Organizer-Clarification.md"));

  for (const f of ["hardening-testnet-evidence.json", "sample-evidence-bundle.json", "competitive-benchmark-a-f.json"]) {
    copyFileSync(`docs/orbit/final-hardening/evidence/${f}`, join(EVIDENCE, f));
  }
  copyFileSync("docs/orbit/final-acceptance/evidence/independent-soroban-audit.json", join(EVIDENCE, "independent-soroban-audit.json"));
  copyFileSync("docs/orbit/final-experience/browser-metrics.json", join(EVIDENCE, "browser-metrics.json"));

  const files = [];
  const walk = (d, rel = "") => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(d, e.name), r);
      else files.push({ path: r, bytes: statSync(join(d, e.name)).size });
    }
  };
  walk(DL);
  console.log(JSON.stringify({ ok: true, downloads: DL, fileCount: files.length, mp4Bytes: statSync(join(DL, "Orbit-Final-Demo.mp4")).size, files }, null, 2));
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
