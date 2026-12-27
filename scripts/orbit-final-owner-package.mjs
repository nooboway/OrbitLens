// Builds final owner review package: 8-10 page PDF, 60-90s interactive demo MP4,
// markdown reports, screenshots and sanitized evidence; copies to Downloads.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const OUT = "docs/orbit/final/owner-review", DL = "C:/Users/dev/Downloads/Orbit-Final-Competitive-Review";
const SHOTS = "docs/orbit/final/evidence/screenshots";
mkdirSync(OUT, { recursive: true });
const econ = JSON.parse(readFileSync("docs/orbit/final/evidence/final-economic-evaluation.json", "utf8"));
const testnet = JSON.parse(readFileSync("docs/orbit/final/evidence/collective-testnet-evidence.json", "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const img = (p) => "data:image/png;base64," + readFileSync(p).toString("base64");
const pages = [
  ["01-landing-final-desktop.png", "Landing — the problem in three seconds", "Why should a thousand AI agents pay to learn the same thing? Orbit turns verified purchases into collective procurement intelligence. Primary action: Run experiment (/demo)."],
  ["02-demo-results-desktop.png", "Interactive experiment — real engine, labelled simulation", "Judges choose workload, agent count (1–100), honest/untrusted/stale evidence and freshness window. Strategies A–E are computed by the Orbit decision engine for the run; numbers are not hardcoded."],
  ["03-demo-integrity-untrusted-desktop.png", "Integrity test — untrusted contributors", "Naive shared cache accepts fabricated claims and selects the unreliable supplier; Orbit rejects unverified claims and keeps safe evidence. D/E equal when honest; E's advantage is integrity under unreliable contributions."],
  ["04-demo-stellar-evidence-desktop.png", "Genuine Stellar integration — controlled testnet", "Five real testnet payments (x402 + MPP, ledgers 6452634–6452650): Agent A shares 4 verified observations; Agent B cold-starts without shared evidence, then recommends Northstar with shared observations and contributes its own accepted purchase. Controlled merchant/shared wallet labelled; response material client-submitted then server-validated."],
  ["05-demo-mobile.png", "Judge experience on mobile (390px)", "Interactive experiment, integrity actions and evidence render without horizontal overflow; no account, wallet, API key or payment required."],
  ["06-landing-final-mobile.png", "Landing on mobile (390px)", "Same headline, subheading and primary action at 390px."],
];
const summary = econ.summary;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 13mm; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; font-size: 10.5px; line-height: 1.4; margin: 0; }
h1 { font-size: 26px; margin: 0 0 6px; letter-spacing: -0.4px; } h2 { font-size: 15px; color: #164bb8; margin: 14px 0 5px; border-bottom: 1px solid #c9d5e4; padding-bottom: 3px; }
p { margin: 0 0 6px; color: #27364a; } table { width: 100%; border-collapse: collapse; font-size: 9px; margin: 5px 0 8px; } th,td { border-bottom: 1px solid #dbe3ee; padding: 4px 5px; text-align: left; vertical-align: top; } th { color: #42536b; }
.eyebrow { font-size: 9px; letter-spacing: 1.2px; text-transform: uppercase; color: #164bb8; font-weight: 700; }
.badge { display: inline-block; background: #0e1a2b; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 9px; font-weight: 700; }
.hero { background: #f3f6fa; border: 1px solid #c9d5e4; border-radius: 8px; padding: 14px; margin: 8px 0; }
.page { page-break-before: always; } .shot { border: 1px solid #c9d5e4; border-radius: 6px; margin-top: 8px; overflow: hidden; max-height: 225mm; display: flex; align-items: flex-start; justify-content: center; background: #f3f6fa; } .shot img { width: 100%; object-fit: contain; object-position: top; }
.pass { color: #08614a; font-weight: 700; } .cond { color: #6f4b00; font-weight: 700; }
ul { margin: 3px 0 6px 16px; padding: 0; } .small { font-size: 8.8px; color: #5a6b82; }
</style></head><body>
<div class="eyebrow">Orbit final competitive sprint · owner review package · ${new Date().toISOString().slice(0, 10)}</div>
<h1>Orbit — What one agent learns, every agent benefits from.</h1>
<div class="hero"><span class="badge">RECOMMENDED STATUS: CONDITIONAL RELEASE CANDIDATE — READY FOR OWNER ACCEPTANCE</span><p style="margin-top:8px"><b>Product:</b> collective procurement intelligence for autonomous agents. <b>Core demonstration:</b> Agent A's verified Stellar testnet purchases become evidence Agent B reuses to choose a supplier it could not evaluate from its own history.</p><p><b>Branch</b> feature/orbit-collective-intelligence · local only · no merge/push/deploy/submission change · mainnet spend $0 · paid API spend $0 · no new paid infra/dependencies.</p></div>
<h2>1. Competitive differentiation</h2>
<table><tr><th>Closest mechanism</th><th>What it does (primary source)</th><th>Orbit difference / limitation</th></tr>
<tr><td>Agent402</td><td>Free router/find, provider health/score/settled-volume leaderboard, signed response-digest receipts on direct calls, local MCP spend caps</td><td>Orbit adds buyer-frozen acceptance validation per workload, opt-in cross-agent sharing of buyer-verified outcomes, provenance/freshness/dedup; Agent402 is payment/routing adjacent and more mature in hosted scope</td></tr>
<tr><td>OpenRouter routing</td><td>Centralized production telemetry: price/reliability/latency/throughput/quality, weighted shares/fallback</td><td>Centralized operator observation, LLM-specific; Orbit is buyer-side acceptance evidence portable across independent agents/orgs</td></tr>
<tr><td>ERC-8004 (draft)</td><td>Identity/Reputation/Validation registries; generic feedback; payments orthogonal; Sybil attacks possible</td><td>Orbit requires settlement-verified server-validated delivery observations scoped to exact criteria; ERC-8004 is generic standard not procurement outcome system; Orbit not Sybil-resistant either</td></tr>
<tr><td>Trusted shared cache</td><td>Central DB of the same verified observations, no verification overhead</td><td>Honest contributors: identical decisions, Orbit slightly MORE expensive; Orbit only wins on integrity under untrusted/stale contributions (reported honestly)</td></tr></table>
<h2>2. Fair economic comparison (deterministic synthetic — NOT external market evidence)</h2>
<table><tr><th>Scenario</th><th>Independent C cost/acceptable</th><th>Shared cache D</th><th>Orbit E</th><th>Finding</th></tr>
<tr><td>Weather, 100 agents, honest</td><td>total $14.222680</td><td>total $6.106060</td><td>total $6.122300</td><td>E 56.95% lower total cost vs independent calibration; D/E identical decisions; E +$0.016240 verification overhead</td></tr>
<tr><td>Weather, 25 agents, untrusted fake claims</td><td>$0.005190</td><td>$0.003910 (28.4% acceptable)</td><td>$0.001688 (95.2% acceptable)</td><td>E filters fabricated claims; D selects flaky supplier</td></tr>
<tr><td>Weather, 25 agents, stale evidence</td><td>$0.005190</td><td>$0.015810</td><td>undefined — abstained (1000 decisions)</td><td>E avoids stale bad spend but completes nothing; honest limitation</td></tr>
<tr><td>Extraction, 100 agents, honest (cheapest already reliable)</td><td>$0.002273</td><td>$0.000841</td><td>$0.000847</td><td>Cheapest A ($0.000824) beats all shared strategies: no-benefit case preserved</td></tr></table>
<p class="small">Grid covers 1,5,10,25,50,100 agents; 3 workloads; honest/untrusted/stale; partial overlap. Model uses real engine; 20 calibration attempts/supplier; 20 tasks/agent; overhead assumptions 4 micros verification + 1 micro storage per observation. Not real supplier or market data.</p>
<h2>3. Genuine Stellar testnet evidence (controlled)</h2>
<table><tr><th>Step</th><th>Buyer</th><th>Supplier</th><th>Protocol</th><th>Tx (first 18…)</th><th>Ledger</th><th>Verdict</th><th>Shared</th></tr>
${testnet.cases.map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.buyerOrg)}/${esc(c.agent)}</td><td>${esc(c.supplierName)}</td><td>${esc(c.protocol)}</td><td>${esc(c.transaction.slice(0, 18))}…</td><td>${c.ledger}</td><td>${esc(c.acceptance)}</td><td>yes</td></tr>`).join("")}</table>
<p class="small">Controlled team merchant; supplier labels and orgs share team testnet wallet. Response material client-submitted then server-validated (serverObserved:false); independent settlement verification from Stellar RPC; merchant attestation matched. Agent B cold-start without shared evidence: INSUFFICIENT_EVIDENCE; with shared evidence: Northstar recommended (2 acceptable/0 invalid vs Budget 0 acceptable/2 invalid) and bought via x402. Evidence: collective-testnet-evidence.json.</p>
<h2>4. Trust boundaries and limitations</h2>
<ul><li>Shared observations require authenticated contributor, authoritative SERVER_VALIDATED non-simulated outcome, verified Stellar settlement, identical capability+validator+criteria hash, allowed network/protocol, fresh within window, unique settlement tx/digest. No response bodies/excerpts/org names exposed.</li>
<li><b>Not Sybil-resistant</b> (operator-authenticated contributors; pseudonyms not proof of independent actors); digest proves integrity within service, not supplier-origin truth; response authenticity residual remains (client-submitted bytes); no Soroban registry (deferred—no capability gain for current trust scope); no paid mainnet/Agent402 validation; no human usability study (automated reviewer rehearsal only); pre-existing dependency advisories remain; internal review only.</li></ul>
<h2>5. Acceptance gates</h2>
<table><tr><th>Gate</th><th>Status</th><th>Basis</th></tr>
<tr><td>A Meaningful collective mechanism</td><td class="pass">PASS</td><td>Opt-in verified sharing, scoping, freshness, dedup; API tests 7/7 + testnet</td></tr>
<tr><td>B Fair economic comparison</td><td class="pass">PASS (conditional scope)</td><td>D/E same info honest equal decisions/E costlier; E vs C shared benefit; untrusted/stale advantage; no-benefit case</td></tr>
<tr><td>C Evidence integrity/provenance</td><td class="cond">CONDITIONAL PASS</td><td>Transactional/criteria/stale/caller-asserted controls tested; not Sybil-resistant; origin residual</td></tr>
<tr><td>D Genuine Stellar affecting decisions</td><td class="pass">PASS</td><td>5 genuine testnet txs; Agent A evidence changes Agent B recommendation/purchase</td></tr>
<tr><td>E Interactive judge experience</td><td class="pass">PASS</td><td>/demo auto experiment, integrity actions, evidence panel, responsive, browser tests</td></tr>
<tr><td>F Fresh-session reproducibility</td><td class="cond">CONDITIONAL PASS</td><td>Automated reviewer/demo browser tests pass; no human usability validation</td></tr>
<tr><td>G Regression & security</td><td class="cond">CONDITIONAL PASS</td><td>Legacy 19/19, Phase I/II/III suites pass, lint 0 errors; residual process-local rate limit/advisories/internal review</td></tr>
<tr><td>H Operational sustainability</td><td class="cond">CONDITIONAL PASS</td><td>No paid infra; /demo read-only/no wallet; free-tier/owner maintenance caveats</td></tr>
<tr><td>I License & eligibility</td><td class="cond">CONDITIONAL PASS</td><td>MIT/no new deps/no copied third-party code; existing BUIDL edit/replace vs separate submission unresolved; no submission change</td></tr></table>
<h2>6. Required owner decisions</h2>
<ol><li>Accept branch/status for owner review or direct changes; no merge/push/deploy without explicit authorization.</li><li>Resolve hackathon submission path with organizer (existing BUIDL edit/replace vs separate Orbit submission; existing submission untouched; private gallery not inspected).</li><li>Decide whether to authorize any deployment/further external validation; mainnet remains $0 and no paid Agent402.</li><li>Accept residual limits (not Sybil-resistant; client-submitted response origin; synthetic economics; no human usability study; pre-existing advisories).</li></ol>
${pages.map(([f, t, c], i) => `<div class="page"><div class="eyebrow">Screen ${i + 1} of ${pages.length}</div><h2>${esc(t)}</h2><p>${esc(c)}</p><div class="shot"><img src="${img(join(SHOTS, f))}" alt="${esc(t)}"/></div></div>`).join("")}
</body></html>`;
writeFileSync(join(OUT, "Orbit-Visual-Review.html"), html);

// Record interactive demo walkthrough (approx 65-75s) and re-encode to MP4.
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3327"], { env: { ...process.env, DATABASE_URL: "" }, stdio: "ignore" });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch("http://127.0.0.1:3327/api/v1/health")).ok) break; } catch {} await pause(250); }
  browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({ path: join(OUT, "Orbit-Visual-Review.pdf"), format: "A4", printBackground: true, margin: { top: "13mm", bottom: "13mm", left: "13mm", right: "13mm" } });
  const vctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: join(OUT, "video"), size: { width: 1280, height: 800 } } });
  const vp = await vctx.newPage();
  const vid = vp.video();
  const cap = async (t) => vp.evaluate((x) => { let e = document.getElementById("cap"); if (!e) { e = document.createElement("div"); e.id = "cap"; e.style.cssText = "position:fixed;left:18px;right:18px;bottom:16px;z-index:99999;background:#0e1a2b;color:#fff;padding:11px 15px;border-radius:8px;font:600 15px/1.35 Segoe UI,Arial,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25)"; document.body.appendChild(e); } e.textContent = x; }, t);
  await vp.goto("http://127.0.0.1:3327/");
  await vp.getByRole("heading", { level: 1, name: /Why should a thousand AI agents/ }).waitFor();
  await cap("What one agent learns, every agent benefits from.");
  await pause(5500);
  await vp.mouse.wheel(0, 600); await pause(3500);
  await vp.goto("http://127.0.0.1:3327/demo");
  await vp.getByText("Strategy comparison").waitFor();
  await cap("Interactive experiment: choose workload, number of agents and evidence scenario. Every result is computed by the real Orbit engine.");
  await pause(6000);
  await vp.mouse.wheel(0, 620); await pause(4500);
  await vp.getByRole("button", { name: "Try duplicate observation" }).click();
  await vp.getByText(/duplicate contribution\(s\) rejected/i).waitFor();
  await cap("Integrity test: duplicate and unverified contributions are rejected.");
  await pause(4000);
  await vp.getByRole("button", { name: "Inject untrusted claims" }).click();
  await vp.getByText(/unverified\/malicious claims rejected/i).waitFor();
  await cap("Untrusted contributors poison a naive shared cache; Orbit rejects fake claims and keeps the reliable supplier.");
  await pause(5500);
  await vp.mouse.wheel(0, 520); await pause(4000);
  await cap("When contributors are honest, shared cache D and Orbit E make identical decisions; Orbit pays a small verification overhead.");
  await pause(4500);
  await vp.getByRole("button", { name: "Show no-benefit case" }).click();
  await vp.getByText("Structured extraction API:").first().waitFor();
  await cap("No-benefit case: when the cheapest supplier is already reliable, Orbit does not manufacture savings.");
  await pause(4500);
  await vp.locator("#evidence").scrollIntoViewIfNeeded();
  await cap("Genuine controlled Stellar testnet evidence: Agent A's verified x402/MPP purchases inform Agent B's recommendation and purchase.");
  await pause(6500);
  await vp.mouse.wheel(0, 520); await pause(4500);
  await vp.mouse.wheel(0, 600); await pause(4500);
  await vp.setViewportSize({ width: 390, height: 844 });
  await vp.evaluate(() => window.scrollTo(0, 0)); await pause(5000);
  await vctx.close();
  const webm = await vid.path();
  const conv = await browser.newPage();
  const b64 = readFileSync(webm).toString("base64");
  const mp4 = await conv.evaluate(async ({ b64 }) => {
    const v = document.createElement("video"); v.src = "data:video/webm;base64," + b64; v.muted = true; document.body.appendChild(v);
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(Error("load")); });
    const c = document.createElement("canvas"); c.width = 1280; c.height = 800; const x = c.getContext("2d");
    const st = c.captureStream(30); const mime = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E01E") ? "video/mp4;codecs=avc1.42E01E" : "video/mp4";
    const rec = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: 2_000_000 }); const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => rec.onstop = r); rec.start(1000); let done = false; v.onended = () => done = true;
    const draw = () => { if (v.videoWidth) x.drawImage(v, 0, 0, c.width, c.height); if (!done) requestAnimationFrame(draw); }; await v.play(); draw();
    await new Promise((r) => { const iv = setInterval(() => { if (done) { clearInterval(iv); r(); } }, 200); }); await new Promise((r) => setTimeout(r, 1200)); rec.stop(); await stopped; await new Promise((r) => setTimeout(r, 300));
    const bytes = new Uint8Array(await new Blob(chunks, { type: "video/mp4" }).arrayBuffer()); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin);
  }, { b64 });
  writeFileSync(join(OUT, "Orbit-Interactive-Demo.mp4"), Buffer.from(mp4, "base64"));
  const dur = await conv.evaluate(async ({ b64 }) => { const v = document.createElement("video"); v.muted = true; v.src = "data:video/mp4;base64," + b64; document.body.appendChild(v); await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = () => j(Error("mp4")); }); return { duration: v.duration, w: v.videoWidth, h: v.videoHeight, mime: "video/mp4" }; }, { b64: mp4 });
  await conv.close();
  // Build package + copy.
  rmSync(DL, { recursive: true, force: true });
  mkdirSync(join(DL, "screenshots"), { recursive: true }); mkdirSync(join(DL, "evidence"), { recursive: true });
  copyFileSync(join(OUT, "Orbit-Visual-Review.pdf"), join(DL, "Orbit-Visual-Review.pdf"));
  copyFileSync(join(OUT, "Orbit-Interactive-Demo.mp4"), join(DL, "Orbit-Interactive-Demo.mp4"));
  for (const [f] of pages) copyFileSync(join(SHOTS, f), join(DL, "screenshots", f));
  copyFileSync("docs/orbit/final/economic-validation.md", join(DL, "Orbit-Economic-Evaluation.md"));
  copyFileSync("docs/orbit/final/competitive-research.md", join(DL, "Orbit-Competitive-Differentiation.md"));
  copyFileSync("docs/orbit/final/acceptance.md", join(DL, "Orbit-Final-Acceptance.md"));
  copyFileSync("docs/orbit/final/submission-draft.md", join(DL, "Orbit-Submission-Draft.md"));
  for (const f of ["final-economic-evaluation.json", "collective-testnet-evidence.json"]) copyFileSync(`docs/orbit/final/evidence/${f}`, join(DL, "evidence", f));
  const files = []; const walk = (d, rel = "") => { for (const e of readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + "/" + e.name : e.name; if (e.isDirectory()) walk(join(d, e.name), r); else files.push({ path: "C:/Users/dev/Downloads/Orbit-Final-Competitive-Review/" + r, bytes: statSync(join(d, e.name)).size }); } }; walk(DL);
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), video: dur, downloads: DL, files }, null, 2));
  copyFileSync(join(OUT, "manifest.json"), join(DL, "manifest.json"));
  console.log(JSON.stringify({ pdf: "docs/orbit/final/owner-review/Orbit-Visual-Review.pdf", video: dur, downloads: DL, files: files.length, list: files.map((x) => x.path) }, null, 2));
} finally {
  try { await browser?.close(); } catch {}
  try { app.kill(); } catch {}
}
