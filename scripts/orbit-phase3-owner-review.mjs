// Builds concise Phase III owner review package (PDF + markdown + evidence copies)
// and copies it to C:\Users\dev\Downloads\Orbit-Phase-III-Review.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const OUT = "docs/orbit/phase-iii/owner-review";
const DL = "C:/Users/dev/Downloads/Orbit-Phase-III-Review";
mkdirSync(OUT, { recursive: true });
const econ = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/economic-evaluation.json", "utf8"));
const be = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/break-even-analysis.json", "utf8"));
const prereg = JSON.parse(readFileSync("docs/orbit/phase-iii/experiment/preregistration.json", "utf8"));
const registry = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/supplier-registry.json", "utf8"));
const mainnetRef = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/mainnet-readonly-reference-tx.json", "utf8"));
const dry = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/mainnet-pilot-dry-run.json", "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (micros) => micros == null ? "undefined / abstained" : "$" + (Number(micros) / 1e6).toFixed(6);
const w = econ.workloads;
const sens = econ.calibrationSeedSensitivity.workloads;

function barChart(rows, max, title) {
  // Simple SVG horizontal bars.
  const rowH = 26, labelW = 160, width = 680;
  const h = rows.length * rowH + 34;
  const bars = rows.map((r, i) => {
    const y = 22 + i * rowH;
    const bw = r.value == null ? 0 : Math.max(2, (r.value / max) * (width - labelW - 80));
    return `<text x="0" y="${y + 15}" font-size="11" fill="#0e1a2b">${esc(r.label)}</text>
      <rect x="${labelW}" y="${y + 3}" width="${bw.toFixed(1)}" height="17" fill="${r.color ?? "#164bb8"}" rx="2"/>
      <text x="${(labelW + bw + 6).toFixed(1)}" y="${y + 16}" font-size="10.5" fill="#42536b">${r.value == null ? "abstained" : "$" + (r.value / 1e6).toFixed(6)}</text>`;
  }).join("");
  return `<div class="chart"><div class="chart-title">${esc(title)}</div><svg viewBox="0 0 ${width} ${h}" width="100%" height="${h}">${bars}</svg></div>`;
}
const maxCpa = Math.max(...w.flatMap((x) => Object.values(x.policies).map((p) => p.costPerAcceptableMicros ? Number(p.costPerAcceptableMicros) : 0)));
const chart1 = barChart([
  ...["baselineA_cheapest", "baselineB_fixed", "baselineC_empiricalBest", "baselineD_simpleFailover", "orbit"].map((k) => ({ label: "W1 " + k, value: w[0].policies[k].costPerAcceptableMicros ? Number(w[0].policies[k].costPerAcceptableMicros) : null, color: k === "orbit" ? "#a42a1a" : "#164bb8" })),
], maxCpa, "W1 weather (synthetic): all-in cost per acceptable outcome");
const chart2 = barChart([
  ...["baselineA_cheapest", "baselineB_fixed", "baselineC_empiricalBest", "baselineD_simpleFailover", "orbit"].map((k) => ({ label: "W2 " + k, value: w[1].policies[k].costPerAcceptableMicros ? Number(w[1].policies[k].costPerAcceptableMicros) : null, color: k === "orbit" ? "#a42a1a" : "#164bb8" })),
], maxCpa, "W2 extraction (synthetic): all-in cost per acceptable outcome");
const chart3 = barChart([
  ...["baselineA_cheapest", "baselineB_fixed", "baselineC_empiricalBest", "baselineD_simpleFailover", "orbit"].map((k) => ({ label: "W3 " + k, value: w[2].policies[k].costPerAcceptableMicros ? Number(w[2].policies[k].costPerAcceptableMicros) : null, color: k === "orbit" ? "#a42a1a" : "#164bb8" })),
], maxCpa, "W3 summarize (synthetic): all-in cost per acceptable outcome (Orbit abstained primary seed)");

const gateRows = [
  ["A Baseline integrity", "PASS", "Checkpoints, 19/19 legacy, all suites reproduced; submission verify pass; no material regression"],
  ["B Supplier feasibility", "CONDITIONAL PASS", "One narrow workload (fixed-text numeric extraction), 2 Stellar-mainnet x402 suppliers via free 402/OpenAPI; partial equivalence; terms/rate limits unknown"],
  ["C Experimental integrity", "PASS (design)", "Preregistered, hashed dataset/manifest, A–E baselines, stopping/power limits; external execution not performed"],
  ["D Economic evidence", "FAIL", "No demonstrated advantage: synthetic replay never beat both A/B; abstention 31.7%/90% mean; W2 all-in 17.55% worse than A due calibration; controlled 50% n=1 team-controlled; external NOT EXECUTED"],
  ["E Evidence authenticity", "CONDITIONAL PASS", "Honest provenance/tests; server validates client-submitted bytes; optional merchant attestation not independent; direct-observed mainnet runner not live"],
  ["F Financial & security", "CONDITIONAL PASS", "Budget/approval/tx uniqueness/rate-limit tests pass; no confirmed critical/high in disabled-mainnet scope; residual client authenticity, process-local rate limit, pre-existing advisories, no independent audit"],
  ["G Commercial differentiation", "CONDITIONAL PASS", "Narrow evidence/provenance + settlement governance combination; crowded adjacent routing/gateways/mandates/procurement/FinOps; weak moat"],
  ["H Buyer viability", "INSUFFICIENT EVIDENCE", "No interviews/WTP; public pain signal AgentKit lacks caps/approvals; competitors crowd governance"],
  ["I Operational sustainability", "CONDITIONAL PASS", "$0 incremental free tier possible at low volume; free-tier pausing/RPC limits/owner maintenance/advisories/monitoring require management"],
  ["J Hackathon eligibility", "INSUFFICIENT EVIDENCE", "Official rules rechecked; existing BUIDL edit/replace vs separate submission unresolved; no submission modified"],
  ["K Owner acceptance", "NOT EXECUTED", "Awaiting explicit owner authorization for direction, mainnet spend, submission path"],
];
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 14mm 13mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #0e1a2b; font-size: 10.5px; line-height: 1.42; margin: 0; }
h1 { font-size: 25px; margin: 0 0 4px; letter-spacing: -0.4px; }
h2 { font-size: 15px; margin: 16px 0 5px; color: #164bb8; border-bottom: 1px solid #c9d5e4; padding-bottom: 3px; }
h3 { font-size: 11.5px; margin: 10px 0 3px; }
p { margin: 0 0 6px; color: #27364a; }
.eyebrow { font-size: 9px; letter-spacing: 1.2px; text-transform: uppercase; color: #164bb8; font-weight: 700; }
.badge { display: inline-block; background: #0e1a2b; color: #fff; padding: 3px 8px; border-radius: 4px; font-size: 9px; font-weight: 700; margin-bottom: 6px; }
.verdict { background: #f8f2e4; border: 1px solid #c9b58a; border-radius: 6px; padding: 9px 12px; margin: 8px 0; }
.verdict strong { font-size: 16px; }
table { width: 100%; border-collapse: collapse; font-size: 9.4px; margin: 5px 0 8px; }
th, td { border-bottom: 1px solid #dbe3ee; padding: 4px 5px; text-align: left; vertical-align: top; }
th { color: #42536b; font-size: 8.8px; }
.pass { color: #08614a; font-weight: 700; } .cond { color: #6f4b00; font-weight: 700; } .fail { color: #a42a1a; font-weight: 700; } .ins { color: #42536b; font-weight: 700; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.card { border: 1px solid #c9d5e4; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
.chart { border: 1px solid #c9d5e4; border-radius: 6px; padding: 7px 9px; margin: 5px 0; background: #fff; page-break-inside: avoid; }
.chart-title { font-size: 9.5px; color: #42536b; margin-bottom: 2px; font-weight: 600; }
ul { margin: 3px 0 6px 16px; padding: 0; } li { margin-bottom: 2px; }
.small { font-size: 8.8px; color: #5a6b82; }
.pagebreak { page-break-before: always; }
</style></head><body>
<div class="eyebrow">Phase III owner acceptance package · 2026-12-26</div>
<h1>Orbit — Independent Economic Validation & Production Assurance</h1>
<p><b>Branch</b> feature/orbit-phase-iii-validation (local; no merge/push/deploy/submission change) · <b>Mainnet spend</b> $0 · <b>Paid API spend</b> $0 · <b>External pilot</b> NOT EXECUTED (no authorization) · <b>Internal review only</b>, not independent security audit.</p>
<div class="verdict"><span class="badge">RECOMMENDED DIRECTION</span><br/><strong>REPOSITION → Procurement assurance &amp; governance layer for autonomous agent spending</strong><br/>Embedded/API component with open-source core primitives. The economic-optimization thesis is weak on available evidence; governance/delivery-assurance has stronger technical evidence and a plausible (unvalidated) buyer pain signal. Standalone savings platform not recommended on current evidence.</div>

<h2>1. Executive summary</h2>
<ul>
<li><b>Technical feasibility: established in controlled/testnet scope.</b> Phase I/II baseline reproduced; 11 Phase II testnet txs re-verified read-only (all SERVER_VALIDATED, all merchant-attested, controlled 50% n=1 demo); rate limiting, read-only mainnet verification, disabled pilot controls added and tested. All regression tests pass.</li>
<li><b>Economic advantage: NOT established; synthetic evidence negative/undefined.</b> Deterministic counterfactual replay (400 tasks/workload, A–E baselines, 20-attempt calibration, 60 calibration-seed replicates): Orbit never beat both cheapest and fixed baselines; abstained on 31.7% (W1) and 90.0% (W3) of decisions on average (100% primary seed); on W2 it chose the same supplier as cheapest but all-in cost was 17.55% worse due to calibration spend.</li>
<li><b>External validation: NOT EXECUTED.</b> Fresh free preflight confirmed two Stellar-mainnet USDC x402 extraction suppliers (SiteCheck $0.004, Vextorium $0.008), but no mainnet wallet or paid calls exist; pilot runner is disabled/dry-run only and refuses live execution.</li>
<li><b>Competitive landscape: crowding.</b> Agent402/OpenRouter perform live routing; Kong/Cloudflare gateways provide governance; AP2/Skyfire/Stripe SPT provide mandates/identity; Zip/Vantage cover enterprise procurement/FinOps. Orbit's only narrow difference is buyer-defined server-side acceptance evidence + provenance tied to settlement and policy.</li>
<li><b>Buyer viability: insufficient evidence.</b> No interviews/WTP; Coinbase AgentKit README explicitly lacks approvals/spend caps/allowlists and warns of prompt-injection transfers — real governance pain signal, but AP2/Kong/Zip/etc. already target it.</li>
</ul>

<h2>2. Product thesis assessment (answers)</h2>
<table><tr><th>Question</th><th>Answer</th></tr>
<tr><td>Why use Orbit vs hard-coded cheapest?</td><td>Little value when cheapest is reliable; synthetic W2 shows Orbit ties cheapest evaluation-only and loses all-in due calibration; W1/W3 often abstain or lose to fixed/cheap. Justified only with frequent costly invalid deliveries, multiple substitutable suppliers and sufficient volume.</td></tr>
<tr><td>Why use Orbit vs API gateway?</td><td>Gateways already do routing/fallback/rate limits/auth/cost controls (Kong/Cloudflare) and can observe responses directly—Orbit's authenticity weakness is worse than gateway observation. Orbit must be embedded/integrated with gateways, not replace them.</td></tr>
<tr><td>Why use agent vs model router?</td><td>OpenRouter offers sophisticated operational routing by measured price/reliability/latency/quality. Orbit is not differentiated for LLM calls; only non-LLM paid APIs with buyer-defined acceptance criteria remain a narrow gap.</td></tr>
<tr><td>Why does settlement matter?</td><td>Settlement proves money moved, not acceptable delivery (verified settled-but-invalid testnet). Valuable for disputes/audit/autonomous spend governance, not inherently for price optimization.</td></tr>
<tr><td>Frequency enough for business?</td><td>Unproven. Per-call prices $0.002–$0.008; savings fractions of a cent; break-even needs high failure-rate/high-volume or high call value; governance pain may be stronger.</td></tr>
<tr><td>Benefit > integration/ops cost?</td><td>Unproven; synthetic shows calibration overhead outweighing small savings; integration friction medium–high; governance benefit could justify for enterprise fleets but unmeasured.</td></tr>
<tr><td>Dependent on future adoption?</td><td>Yes, materially; agentic commerce early/fragmented (AP2 standardization, MPP Stellar channel experimental, x402/Agent402/Stripe/OpenRouter live).</td></tr>
<tr><td>Best product form?</td><td>Not standalone platform; procurement decision API / embedded middleware / assurance layer with open-source primitives.</td></tr>
</table>

<h2>3. Competitive landscape (selected)</h2>
<table><tr><th>Product</th><th>Relevant capability</th><th>Overlap with Orbit</th><th>Primary source</th></tr>
<tr><td>Agent402</td><td>500+ tools, free find/route health-aware router, signed Ed25519 receipts, local MCP spend caps ($0.50/call, $5/day, $2/seller/day), multi-chain incl Stellar</td><td>Discovery/routing, receipts, spend caps, multi-provider</td><td>S03/S04</td></tr>
<tr><td>OpenRouter</td><td>Provider routing by measured effective price, reliability, latency, throughput, quality; weighted shares/fallback</td><td>Reliability/price-aware routing is operational commodity</td><td>S13</td></tr>
<tr><td>Kong / Cloudflare AI Gateway</td><td>Routing/fallback, auth/OAuth, rate limits, semantic cache, prompt/response guardrails, PII, audit logs, cost budgets</td><td>Governance/observability/cost controls</td><td>S14/S15</td></tr>
<tr><td>Coinbase AgentKit</td><td>Agent wallets/actions; README: <i>does not gate transfers behind approval, enforce spend caps, or allowlist destinations</i>; warns prompt-injection risk</td><td>Gap evidence for governance/assurance; wallet actions commodity</td><td>S09</td></tr>
<tr><td>Google AP2</td><td>Open mandates/VDCs, deterministic user intent, cryptographic audit trail; cards + x402 samples; v0.2/FIDO</td><td>Authorization/audit concepts overlap</td><td>S10/S11</td></tr>
<tr><td>Stripe / Skyfire</td><td>SPT scoped cards/min $0.50; MPP/x402 stablecoins (Tempo/Solana/Base, not Stellar); Skyfire KYA identity/payment mandate</td><td>Payment credentials/identity/trust crowded</td><td>S07/S08/S12</td></tr>
<tr><td>Zip / Vantage</td><td>Enterprise procurement intake-to-pay/sourcing/risk; FinOps cloud/AI cost visibility/unit costs</td><td>Enterprise procurement &amp; cost visibility adjacent</td><td>S16/S17</td></tr>
</table>

<h2>4. Qualified external suppliers (free revalidation 2026-12-26)</h2>
<table><tr><th>Supplier/endpoint</th><th>Price (direct)</th><th>Stellar mainnet terms</th><th>Status</th></tr>
<tr><td>${esc(registry.suppliers[0].endpoint)}</td><td>0.004 USDC (40000 atomic)</td><td>${esc(registry.suppliers[0].paymentNetwork)} · USDC SAC CCW67… · payTo ${esc(registry.suppliers[0].paymentRecipient)} · x402 exact · 300s</td><td>Qualified candidate</td></tr>
<tr><td>${esc(registry.suppliers[1].endpoint)}</td><td>0.008 USDC (80000 atomic)</td><td>${esc(registry.suppliers[1].paymentNetwork)} · USDC SAC CCW67… · payTo ${esc(registry.suppliers[1].paymentRecipient)} · x402 exact · 300s</td><td>Qualified candidate</td></tr>
<tr><td>mono.orthogonal.com /mpp/context-dev/web/extract</td><td>$0.03 listed</td><td>No stellar:pubnet accept in direct 402 quote</td><td>Excluded</td></tr>
</table>
<p class="small">Only one workload (W-EXTRACT-TEXT-V1 numeric temperature/humidity from fixed short text) with two partially equivalent suppliers; different models/wrappers/limits; terms &amp; rate limits not reviewed; operator independence unverified. Weather sellers non-equivalent; summarization not qualified.</p>

<h2>5. Frozen experimental design &amp; free validation</h2>
<ul>
<li><b>Dataset</b> v1 (authored synthetic benchmark): 20 tasks — 4 dev, 8 calibration, 4 evaluation, 4 heldout; hash ${esc(prereg.frozenArtifacts.datasetHashSha256.slice(0, 16))}…; no PII/scraped content; ground truth numeric by construction.</li>
<li><b>External pilot if authorized:</b> 20 calibration attempts/supplier (40 calls) + 4 trials × 3 deployable arms (12 comparative calls) = 52 primary calls; baselines A cheapest, B Agent402 native (likely same as A), C empirical best (shared calibration), D simple failover, E oracle not deployable; primary endpoint all-in cost per acceptable incl calibration; n=4 evaluation tasks/arm → directional only (power requires ~100–400 independent obs/arm for 20% difference).</li>
<li><b>Free validation:</b> supplier 402/OpenAPI terms verified; public mainnet reference tx ${esc(mainnetRef.tx.slice(0, 16))}… read-only verified (SUCCESS ledger ${esc(mainnetRef.evidence.ledger)}, USDC SAC 20000 atomic to SiteCheck payTo) — not an Orbit purchase; Phase II controlled testnet re-verified; synthetic replay; degradation/failure tests. No free validation substitutes for external paid delivery evidence.</li>
</ul>

<h2>6. Economic comparison (synthetic counterfactual replay — NOT external market evidence)</h2>
${chart1}${chart2}${chart3}
<table><tr><th>Workload</th><th>A cheapest</th><th>B fixed</th><th>C empirical</th><th>D failover</th><th>E oracle (not deployable)</th><th>Orbit all-in</th><th>60-rep Orbit abstention / beat A&B</th></tr>
${w.map((x, i) => `<tr><td>${esc(x.id)}</td>${["baselineA_cheapest", "baselineB_fixed", "baselineC_empiricalBest", "baselineD_simpleFailover", "oracleE_reference", "orbit"].map((k) => `<td>${esc(usd(x.policies[k].costPerAcceptableMicros))}</td>`).join("")}<td>${(sens[i].meanOrbitAbstentionRate * 100).toFixed(1)}% / ${sens[i].orbitBeatsBothABReplicates}/${sens[i].replicates}</td></tr>`).join("")}
</table>
<p class="small">All-in includes calibration spend for C/Orbit. Orbit executed W2 60/60 but was worse than A in 60/60 (calibration overhead); W1 executed 41/60 matching C but never beat B (B fixed rule selected reliable supplier = oracle); W3 executed 9/60 with noisy picks (mean $0.009861). Seed sensitivity shown; synthetic assumptions not market estimates.</p>

<h2>7. Break-even sensitivity (assumption-driven, not forecast)</h2>
<p>Cost per acceptable ≈ c/(1−failure); saving = baseline CPA − (c/(1−orbitFailure)+$0.00005 validation). At c=$0.004, fixed $25/mo + $500 integration amortized, volume 10k/mo: baseline failure 10% with 30–70% Orbit failure reduction saves only $0.000093–$0.000271/call → net −$64 to −$66/month and break-even ~246k–714k tasks/month. At 25% baseline failure/70% reduction: break-even ~69.5k tasks/month. If failure reduction is zero, saving is negative ($−0.00005/call validation overhead). Positive economic value requires high failure rates, reliable Orbit failure reduction, high call value or very large volume; none established externally. Governance/audit benefits are not monetized in this model.</p>

<h2>8. Security &amp; authenticity results</h2>
<ul>
<li><b>Implemented Phase III:</b> bounded process-local rate limiter (429+Retry-After; unit+integration tests), read-only Stellar mainnet verification module tested on public tx, disabled mainnet pilot controls/runner (dry-run only; live refused, no signing code; caps/idempotency/term-change tests).</li>
<li><b>Findings:</b> no confirmed unresolved Critical/High in disabled-mainnet/testnet scope. Residual medium: process-local rate limit not distributed; client-submitted response authenticity (server validates bytes but origin asserted except optional merchant attestation; not independent); low–medium pre-existing advisories toml@3 via stellar-sdk@15.1.0 &amp; mppx@0.6.31 (unreachable in Orbit server paths; no suppression; owner upgrade decision); no independent audit; refund positive path untested on-chain.</li>
</ul>

<h2>9. Commercial positioning</h2>
<p><b>Recommended: Option D — procurement assurance &amp; governance layer</b>, delivered as API/embedded middleware with open-source core primitives (B/C/E hybrid). Standalone platform (A) not recommended. Avoid transaction-percentage fees (conflict with minimizing buyer spend) and supplier-paid ranking; prefer subscription/enterprise governance or usage fees independent of supplier choice. Commercial viability remains UNPROVEN; no buyer interviews/WTP.</p>

<h2>10. Acceptance gate matrix</h2>
<table><tr><th>Gate</th><th>Status</th><th>Basis</th></tr>
${gateRows.map(([g, s, b]) => `<tr><td><b>${esc(g)}</b></td><td class="${s.startsWith("PASS") ? "pass" : s.startsWith("CONDITIONAL") ? "cond" : s.startsWith("FAIL") ? "fail" : "ins"}">${esc(s)}</td><td>${esc(b)}</td></tr>`).join("")}
</table>

<h2>11. Required owner decisions</h2>
<ol>
<li><b>Strategic direction:</b> accept REPOSITION to procurement assurance/governance (embedded/API, open-source core), or direct stop/archive or larger paid validation if you disagree.</li>
<li><b>External pilot:</b> decline/defer, or authorize minimum viable mainnet feasibility pilot (hard cap $2.00; expected irreversible $0.30–$0.40; dedicated wallet ~$0.50 USDC + 2 XLM; requires separate approval to implement reviewed live runner with direct server-observed evidence capture — not currently implemented). Silence ≠ approval. Pilot worth is marginal as commercial proof but low-cost technical integration check.</li>
<li><b>Hackathon submission:</b> existing OrbitLens BUIDL edit/replace vs separate submission unresolved; organizer message draft in docs 20; no submission change without confirmation.</li>
<li><b>Production/merge/deploy:</b> remain unauthorized; resolve residual risks first.</li>
</ol>
<p class="small">Full evidence: docs/orbit/phase-iii/ (00–24, INDEX.md, evidence/, experiment/). Mainnet public reference tx ${esc(mainnetRef.tx)} is third-party evidence, not an Orbit purchase. Pilot runner dry-run report: configValid=${String(dry.configValid)}, plan primaryCalls=${dry.plan?.primaryCalls}, expectedMicros=${dry.plan?.expectedMicros}, worstCaseMicros=${dry.plan?.worstCaseMicros}. Generated ${new Date().toISOString()}.</p>
</body></html>`;
const htmlPath = join(OUT, "Orbit-Phase-III-Owner-Review.html");
writeFileSync(htmlPath, html);
const browser = await chromium.launch({ channel: process.env.ORBIT_BROWSER ?? "chrome", headless: true });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
const pdfPath = join(OUT, "Orbit-Phase-III-Owner-Review.pdf");
await page.pdf({ path: pdfPath, format: "A4", printBackground: true, margin: { top: "14mm", bottom: "14mm", left: "13mm", right: "13mm" } });
await browser.close();

// Markdown companion (concise) + copy package to Downloads.
const md = `# Orbit Phase III — Owner Review Package\n\nGenerated: ${new Date().toISOString()}\n\n**Recommended direction: REPOSITION — procurement assurance & governance layer for autonomous agent spending.**\n\n- Technical feasibility: established in controlled/testnet scope. Economic advantage: NOT established (synthetic replay negative/undefined; external pilot NOT EXECUTED). Commercial viability: UNPROVEN. Production readiness: NOT READY for public production/mainnet. Hackathon submission path: unresolved.\n- Mainnet spend $0; paid API $0; infra $0; recoverable capital deployed $0.\n- Gates: A PASS; B CONDITIONAL PASS; C PASS (design); D FAIL; E CONDITIONAL PASS; F CONDITIONAL PASS; G CONDITIONAL PASS; H INSUFFICIENT EVIDENCE; I CONDITIONAL PASS; J INSUFFICIENT EVIDENCE (unresolved); K NOT EXECUTED.\n- Key numbers: synthetic all-in cost per acceptable — W1 Orbit abstained (100% primary seed; 31.7% mean abstention over 60 calibration reps; B fixed $0.001578 vs A $0.002985); W2 Orbit $0.000971 vs A $0.000826 (17.55% worse due to calibration); W3 Orbit abstained primary seed (90% mean abstention; executed 9/60 with mean $0.009861). Orbit never beat both A and B across replicates.\n- Break-even at $0.004/call, $25/mo + $500 integration, 10k calls/mo: net benefit negative (~-$64 to -$67/mo) for 10–25% baseline failure and 0–70% reduction; ~69.5k–714k tasks/month needed depending scenario; positive requires high failure rate/volume/value.\n- Qualified suppliers (free revalidation): SiteCheck POST /api/extract $0.004 USDC direct, Vextorium POST /v1/extract-structured-data $0.008 USDC direct; Stellar mainnet x402 exact USDC SAC CCW67…; Orthogonal excluded (no stellar:pubnet accept).\n- Owner decisions: (1) accept REPOSITION or direct alternative; (2) external pilot decline/defer or authorize ≤$2.00 + wallet (~$0.50 USDC + 2 XLM) + live runner implementation; (3) hackathon BUIDL edit/replace/separate submission clarification; (4) production/merge/deploy remains unauthorized.\n\nFull detail: \`docs/orbit/phase-iii/24-executive-decision.md\`, \`INDEX.md\`, evidence JSONs copied here.\n`;
writeFileSync(join(OUT, "OWNER-REVIEW.md"), md);

rmSync(DL, { recursive: true, force: true });
mkdirSync(join(DL, "evidence"), { recursive: true });
copyFileSync(pdfPath, join(DL, "Orbit-Phase-III-Owner-Review.pdf"));
copyFileSync(join(OUT, "OWNER-REVIEW.md"), join(DL, "OWNER-REVIEW.md"));
for (const f of ["economic-evaluation.json", "break-even-analysis.json", "supplier-registry.json", "workload-specifications.json", "mainnet-readonly-reference-tx.json", "mainnet-pilot-dry-run.json", "mainnet-pilot-refusal.json", "research-sources.json"]) {
  copyFileSync(`docs/orbit/phase-iii/evidence/${f}`, join(DL, "evidence", f));
}
for (const f of ["preregistration.json", "dataset-manifest.json", "dataset-v1.json", "mainnet-pilot-config.example.json"]) {
  copyFileSync(`docs/orbit/phase-iii/experiment/${f}`, join(DL, "evidence", f));
}
const files = [];
const walk = (d, rel = "") => { for (const e of readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + "/" + e.name : e.name; if (e.isDirectory()) walk(join(d, e.name), r); else files.push({ path: "C:/Users/dev/Downloads/Orbit-Phase-III-Review/" + r, bytes: statSync(join(d, e.name)).size }); } };
walk(DL);
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), pdfBytes: statSync(pdfPath).size, copiedTo: DL, files }, null, 2));
copyFileSync(join(OUT, "manifest.json"), join(DL, "manifest.json"));
console.log(JSON.stringify({ pdf: pdfPath, bytes: statSync(pdfPath).size, downloads: DL, files: files.length, fileList: files.map((f) => f.path) }, null, 2));
