// Builds the Orbit Final Release Review package:
// - Orbit-Final-Visual-Review.pdf (~10 pages with actual desktop & mobile screenshots)
// - Orbit-Final-Interactive-Walkthrough.mp4 (real functioning app walkthrough)
// - Required markdown reports, original screenshots, sanitized testnet/Soroban evidence,
//   and complete 15-doc archive copied to C:\Users\dev\Downloads\Orbit-Final-Release-Review\

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const OUT = "docs/orbit/final-hardening/owner-review";
const DL = "C:/Users/dev/Downloads/Orbit-Final-Release-Review";
const SHOTS = "docs/orbit/final-hardening/evidence/screenshots";
mkdirSync(OUT, { recursive: true });

const testnet = JSON.parse(readFileSync("docs/orbit/final-hardening/evidence/hardening-testnet-evidence.json", "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const img = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");

const pages = [
  ["01-landing-desktop.png", "Landing — Three-second hook (1440px)", "Why should a thousand AI agents pay to learn the same thing? Primary CTA: Run experiment (/demo). Cool Unvibe WCAG 2.2 AA palette, zero gradients or eyebrows."],
  ["02-demo-experiment-desktop.png", "Interactive Six-Baseline Experiment (A through F)", "Real Orbit decision engine comparing A (Cheapest), B (Agent402 approx), C (Independent), D (Basic Cache), E (Hardened Central Cache), and F (Orbit with Soroban portability)."],
  ["03-demo-sybil-integrity-desktop.png", "Sybil & Reputation Hardening Stress Test", "One-click adversarial tests demonstrate duplicate rejection, untrusted claim filtering, Sybil burst capping, stale exclusion, cold-start abstention, and the extraction no-benefit case."],
  ["04-demo-soroban-verified-desktop.png", "Live Stellar Testnet & Soroban Verification", "5 genuine server-observed, merchant-signed purchases (MPP + x402) anchored on Soroban contract CDOOJJ...SOH, with one-click live Stellar Testnet RPC verification directly in the browser."],
  ["05-demo-mobile.png", "Interactive Experiment on Mobile (390px)", "Zero horizontal overflow, >=44px touch targets, progressive disclosure for advanced parameters."],
  ["06-landing-mobile.png", "Landing on Mobile (390px)", "Immediate comprehension and primary Run experiment CTA above the fold on mobile."],
];

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 13mm; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; font-size: 10.2px; line-height: 1.42; margin: 0; }
h1 { font-size: 24px; margin: 0 0 6px; letter-spacing: -0.4px; }
h2 { font-size: 14.5px; color: #164bb8; margin: 14px 0 6px; border-bottom: 1px solid #c9d5e4; padding-bottom: 3px; }
p { margin: 0 0 6px; color: #27364a; }
table { width: 100%; border-collapse: collapse; font-size: 8.8px; margin: 5px 0 8px; }
th, td { border-bottom: 1px solid #dbe3ee; padding: 4px 5px; text-align: left; vertical-align: top; }
th { color: #42536b; }
.badge { display: inline-block; background: #0e1a2b; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 9px; font-weight: 700; }
.hero { background: #f3f6fa; border: 1px solid #c9d5e4; border-radius: 8px; padding: 13px; margin: 8px 0; }
.page { page-break-before: always; }
.shot { border: 1px solid #c9d5e4; border-radius: 6px; margin-top: 8px; overflow: hidden; max-height: 222mm; display: flex; align-items: flex-start; justify-content: center; background: #f3f6fa; }
.shot img { width: 100%; object-fit: contain; object-position: top; }
.pass { color: #08614a; font-weight: 700; }
.cond { color: #1e3a5f; font-weight: 700; }
.small { font-size: 8.5px; color: #42536b; }
</style></head><body>
<h1>Orbit — Final Competitive Hardening &amp; Release Review</h1>
<p class="small">Branch: feature/orbit-final-hardening | Date: ${new Date().toISOString().slice(0, 10)} | Stellar Hacks: Full Orbit (Deadline: 2026-12-29 20:00 UTC)</p>
<div class="hero">
  <span class="badge">RECOMMENDATION: CONDITIONAL GO</span>
  <p style="margin-top:8px"><b>Positioning:</b> Collective procurement intelligence for autonomous agents. One agent learns. Every agent benefits.</p>
  <p><b>Key Upgrades:</b> (1) Non-custodial server-observed x402/MPP execution with Ed25519 merchant attestation &amp; SSRF/prompt-injection guards; (2) Live Protocol 30 Soroban Evidence Registry deployed on Stellar Testnet with independent zero-DB verification, revocation &amp; supersession; (3) Sybil &amp; reputation hardening with 5-state classification; (4) Fair Baselines A–F comparison including Hardened Centralized Cache (E); (5) Unvibe-refined zero-wallet judge experience.</p>
  <p class="small">Authorization compliance: $0 mainnet spend, $0 paid Agent402 spend, zero production deployments, zero merges/pushes, zero DoraHacks submission changes.</p>
</div>

<h2>1. Fair Six-Baseline Benchmark (Weather, 100 Agents, Honest — Deterministic Synthetic)</h2>
<table>
  <tr><th>Baseline</th><th>Total Cost</th><th>Cost / Acceptable</th><th>Acceptable</th><th>Registry Cost</th><th>Independent Verify</th><th>Operator Dependence</th></tr>
  <tr><td>A: Cheapest eligible</td><td>$2.0020</td><td>$0.003439</td><td>582</td><td>$0</td><td>No</td><td>None (local)</td></tr>
  <tr><td>B: Agent402-order approx.</td><td>$5.2020</td><td>$0.003998</td><td>1,301</td><td>$0</td><td>No</td><td>Router operator</td></tr>
  <tr><td>C: Independent calibrated</td><td>$23.0418</td><td>$0.013756</td><td>1,675</td><td>$0</td><td>No</td><td>None (local)</td></tr>
  <tr><td>D: Basic central cache</td><td>$3.2061</td><td>$0.001688</td><td>1,899</td><td>$0</td><td>No</td><td>Single central operator</td></tr>
  <tr><td><b>E: Hardened central cache</b></td><td><b>$3.2188</b></td><td><b>$0.001693</b></td><td><b>1,901</b></td><td>$0</td><td>No</td><td>Single central operator</td></tr>
  <tr><td><b>F: Orbit (verifiable)</b></td><td><b>$3.2443</b></td><td><b>$0.001706</b></td><td><b>1,901</b></td><td>$0.0254</td><td><b>Yes (Soroban)</b></td><td><b>Reduced (on-chain anchor)</b></td></tr>
</table>
<p class="small">Honest finding: Orbit reduces CPA by 87.60% vs Independent (C) (break-even: 2 agents), while Hardened Central Cache (E) is ~0.78% cheaper inside a single trusted company. Orbit (F) wins when separate organizations require portable, independently verifiable commitments and public revocation. Extraction no-benefit case preserved (Cheapest A $0.000821 &lt; F $0.000897).</p>

<h2>2. Genuine Stellar Testnet &amp; Soroban Registry Proof</h2>
<p><b>Soroban Contract ID:</b> <code>${esc(testnet.soroban.contractId)}</code> (Deploy tx <code>${esc(testnet.soroban.deployTxHash.slice(0, 20))}…</code>, Ledger ${testnet.soroban.deployLedger}, 12,779 bytes WASM, soroban-sdk v30.1.0)</p>
<table>
  <tr><th>Step</th><th>Buyer</th><th>Proto</th><th>Settlement Tx</th><th>Ledger</th><th>Verdict</th><th>Trust Class</th><th>Soroban Anchor</th></tr>
  ${testnet.cases.map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.buyerOrg)}</td><td>${esc(c.protocol)}</td><td>${esc(c.settlementTxHash.slice(0, 14))}…</td><td>${c.settlementLedger}</td><td>${esc(c.acceptance)}</td><td>${esc(c.evidenceClass)}</td><td>L${c.sorobanLedger}</td></tr>`).join("")}
</table>
<p class="small">Live Soroban revocation tx ${esc(testnet.soroban.verificationDemo.revocation.txHash.slice(0, 18))}… (Ledger ${testnet.soroban.verificationDemo.revocation.ledger}, state: Revoked) and supersession tx ${esc(testnet.soroban.verificationDemo.supersession.txHash.slice(0, 18))}… (Ledger ${testnet.soroban.verificationDemo.supersession.ledger}, new revision: 2). Team-operated controlled testnet accounts; $0 mainnet spend.</p>

<h2>3. Final Acceptance Gates &amp; Conservative Mock Judging (82 / 100)</h2>
<table>
  <tr><th>Gate</th><th>Status</th><th>Gate</th><th>Status</th></tr>
  <tr><td>Eligibility</td><td class="cond">CONDITIONAL PASS (clarification ready)</td><td>Differentiation (A–F)</td><td class="pass">PASS</td></tr>
  <tr><td>Working product</td><td class="pass">PASS</td><td>Economics</td><td class="cond">CONDITIONAL PASS (no external paid pilot)</td></tr>
  <tr><td>Evidence authenticity</td><td class="pass">PASS</td><td>Judge experience</td><td class="pass">PASS</td></tr>
  <tr><td>Stellar integration</td><td class="pass">PASS</td><td>Usability</td><td class="cond">CONDITIONAL PASS (automated only)</td></tr>
  <tr><td>Soroban</td><td class="pass">PASS</td><td>Security</td><td class="cond">CONDITIONAL PASS (internal review)</td></tr>
  <tr><td>Collective intelligence</td><td class="pass">PASS</td><td>Sustainability</td><td class="pass">PASS</td></tr>
  <tr><td>Reputation integrity</td><td class="pass">PASS</td><td>Reproducibility</td><td class="pass">PASS</td></tr>
</table>

${pages.map(([f, t, c], i) => `<div class="page"><p class="small">Screen ${i + 1} of ${pages.length}</p><h2>${esc(t)}</h2><p>${esc(c)}</p><div class="shot"><img src="${img(join(SHOTS, f))}" alt="${esc(t)}"/></div></div>`).join("")}
</body></html>`;

writeFileSync(join(OUT, "Orbit-Final-Visual-Review.html"), html);

const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3328"], {
  env: { ...process.env, DATABASE_URL: "" },
  stdio: "ignore",
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:3328/api/v1/health")).ok) break; } catch {}
    await pause(250);
  }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });

  // 1. Render PDF
  const pdfPage = await browser.newPage();
  await pdfPage.setContent(html, { waitUntil: "load" });
  await pdfPage.pdf({
    path: join(OUT, "Orbit-Final-Visual-Review.pdf"),
    format: "A4",
    printBackground: true,
    margin: { top: "13mm", bottom: "13mm", left: "13mm", right: "13mm" },
  });
  await pdfPage.close();

  // 2. Record real functioning app walkthrough (~65s) and transcode to MP4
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
        e.style.cssText = "position:fixed;left:18px;right:18px;bottom:16px;z-index:99999;background:#0e1a2b;color:#fff;padding:11px 16px;border-radius:8px;font:600 15px/1.35 Segoe UI,Arial,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.28)";
        document.body.appendChild(e);
      }
      e.textContent = x;
    }, t);

  await vp.goto("http://127.0.0.1:3328/");
  await vp.getByRole("heading", { level: 1, name: /Why should a thousand AI agents/ }).waitFor();
  await cap("Orbit: Collective procurement intelligence for autonomous agents. One agent learns. Every agent benefits.");
  await pause(4500);
  await vp.getByRole("link", { name: "Run experiment" }).first().click();
  await vp.waitForURL("**/demo");
  await vp.getByText("Six-baseline comparison (A through F)").waitFor();
  await cap("Interactive six-baseline experiment (A through F), including Hardened Centralized Cache (E) vs Orbit (F).");
  await pause(5500);
  await vp.mouse.wheel(0, 620);
  await pause(4000);
  await vp.getByRole("button", { name: "Simulate Sybil burst" }).click();
  await vp.getByText(/Sybil burst observations capped/i).waitFor();
  await cap("Reputation hardening: Sybil bursts are capped and untrusted claims are rejected before entering decisions.");
  await pause(4500);
  await vp.getByRole("button", { name: "Show no-benefit case" }).click();
  await vp.getByText("Structured extraction API:").first().waitFor();
  await cap("Honest no-benefit case: when the cheapest supplier is already reliable, Orbit does not manufacture savings.");
  await pause(4000);
  await vp.locator("#evidence").scrollIntoViewIfNeeded();
  await cap("Genuine Stellar Testnet evidence: 5 server-observed, Ed25519 merchant-signed purchases anchored on Soroban.");
  await pause(4500);
  await vp.getByRole("button", { name: "Verify genuine commitment on Soroban" }).click();
  await vp.getByText(/VERIFIED ACTIVE on Stellar Testnet/i).waitFor({ timeout: 25000 });
  await cap("Live independent verification: querying Stellar Testnet Soroban RPC confirms Active commitment with zero DB access.");
  await pause(5500);
  await vp.getByRole("button", { name: "Test tampered commitment" }).click();
  await vp.getByText(/NOT ACTIVE \/ REJECTED/i).waitFor({ timeout: 25000 });
  await cap("Tamper detection: altered commitments are immediately rejected by the Soroban contract.");
  await pause(4000);
  await vp.setViewportSize({ width: 390, height: 844 });
  await vp.evaluate(() => window.scrollTo(0, 0));
  await cap("Responsive mobile view (390px) with zero horizontal overflow and zero wallet friction.");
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
  writeFileSync(join(OUT, "Orbit-Final-Interactive-Walkthrough.mp4"), Buffer.from(mp4, "base64"));
  await conv.close();

  // 3. Populate C:\Users\dev\Downloads\Orbit-Final-Release-Review\
  rmSync(DL, { recursive: true, force: true });
  mkdirSync(join(DL, "screenshots"), { recursive: true });
  mkdirSync(join(DL, "evidence"), { recursive: true });
  mkdirSync(join(DL, "docs-archive"), { recursive: true });

  copyFileSync(join(OUT, "Orbit-Final-Visual-Review.pdf"), join(DL, "Orbit-Final-Visual-Review.pdf"));
  copyFileSync(join(OUT, "Orbit-Final-Interactive-Walkthrough.mp4"), join(DL, "Orbit-Final-Interactive-Walkthrough.mp4"));
  copyFileSync("docs/orbit/final-hardening/05-COMPETITIVE-BENCHMARK.md", join(DL, "Orbit-Final-Competitive-Assessment.md"));
  copyFileSync("docs/orbit/final-hardening/12-FINAL-ACCEPTANCE.md", join(DL, "Orbit-Final-Acceptance.md"));
  copyFileSync("docs/orbit/final-hardening/06-ECONOMIC-VALIDATION.md", join(DL, "Orbit-Final-Economic-Evaluation.md"));
  copyFileSync("docs/orbit/final-hardening/09-SECURITY-ASSESSMENT.md", join(DL, "Orbit-Final-Security-Assessment.md"));
  copyFileSync("docs/orbit/final-hardening/13-SUBMISSION-DRAFT.md", join(DL, "Orbit-Final-Submission-Draft.md"));

  for (const [f] of pages) copyFileSync(join(SHOTS, f), join(DL, "screenshots", f));
  for (const f of ["hardening-testnet-evidence.json", "sample-evidence-bundle.json", "competitive-benchmark-a-f.json"]) {
    copyFileSync(`docs/orbit/final-hardening/evidence/${f}`, join(DL, "evidence", f));
  }
  for (const f of readdirSync("docs/orbit/final-hardening").filter((x) => x.endsWith(".md"))) {
    copyFileSync(join("docs/orbit/final-hardening", f), join(DL, "docs-archive", f));
  }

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
  console.log(JSON.stringify({ ok: true, downloads: DL, fileCount: files.length, pdfBytes: statSync(join(DL, "Orbit-Final-Visual-Review.pdf")).size, mp4Bytes: statSync(join(DL, "Orbit-Final-Interactive-Walkthrough.mp4")).size }, null, 2));
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
