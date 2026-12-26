// Generates Phase III dataset v1 (authored synthetic benchmark tasks), manifest
// and frozen preregistration JSON. No external data or paid calls.
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stableStringify } from "../app/orbit-lib/engine.ts";
import { CRITERIA_VERSION, VALIDATOR_REGISTRY } from "../app/orbit-lib/validator.ts";

const DIR = "docs/orbit/phase-iii/experiment";
mkdirSync(DIR, { recursive: true });
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = mulberry32(2026122601);
const cities = [["Austin", "Texas"], ["Denver", "Colorado"], ["Seattle", "Washington"], ["Miami", "Florida"], ["Chicago", "Illinois"]];
const conditions = ["sunny", "partly cloudy", "light rain", "windy", "overcast"];
const tasks = [];
for (let i = 0; i < 20; i++) {
  const [city, state] = cities[i % cities.length];
  const temperature = 5 + Math.floor(rng() * 31);
  const humidity = 20 + Math.floor(rng() * 71);
  const condition = conditions[Math.floor(rng() * conditions.length)];
  const phrasing = i % 3 === 0
    ? `${city}, ${state} forecast: temperature ${temperature} degrees Celsius, humidity ${humidity} percent, ${condition}.`
    : i % 3 === 1
      ? `Current conditions for ${city}, ${state}: ${temperature} C with ${humidity}% relative humidity and ${condition} skies.`
      : `Weather note (${city}, ${state}): temp ${temperature}C; humidity ${humidity}%; outlook ${condition}.`;
  const split = i < 4 ? "development" : i < 12 ? "calibration" : i < 16 ? "evaluation" : "heldout_confirmation";
  tasks.push({
    id: `task-${String(i + 1).padStart(2, "0")}`, split, inputText: phrasing,
    requestedFields: ["temperature", "humidity"], groundTruth: { temperature, humidity },
    conditionNarrative: condition, authoredProvenance: "Authored synthetic benchmark text generated deterministically for Phase III; no personal data, no scraped content, no real forecast claim.",
  });
}
const dataset = {
  version: "1.0.0", createdAt: "2026-12-26T00:00:00.000Z",
  provenance: "Locally authored synthetic forecast-style texts generated from fixed PRNG seed 2026122601. Not real supplier responses or live data. Ground truth known by construction.",
  fields: { temperature: { type: "number", unit: "C" }, humidity: { type: "number", unit: "percent" } },
  splits: { development: 4, calibration: 8, evaluation: 4, heldout_confirmation: 4 },
  leakageControls: "Development fixtures used only for validator/prompt-shape checks; calibration tasks may be used for supplier calibration only; evaluation tasks are never shown in calibration; heldout tasks reserved for optional confirmation and not scored in primary analysis. Repeated requests to identical inputs are treated as technical repeats nested within task, not independent tasks.",
  tasks,
};
const datasetText = JSON.stringify(dataset, null, 2);
writeFileSync(`${DIR}/dataset-v1.json`, datasetText);
const datasetHash = createHash("sha256").update(stableStringify(dataset)).digest("hex");
const manifest = {
  datasetFile: "dataset-v1.json", datasetVersion: dataset.version, datasetHashSha256: datasetHash,
  createdAt: dataset.createdAt, totalTasks: tasks.length,
  splitCounts: dataset.splits, primaryEvaluationTaskIds: tasks.filter((t) => t.split === "evaluation").map((t) => t.id),
  heldoutTaskIds: tasks.filter((t) => t.split === "heldout_confirmation").map((t) => t.id),
  independenceCaveat: "Calibration repeats (20 per supplier across 8 tasks) and evaluation repeats (4 per arm over 4 tasks) are not independent task samples; task-clustered analysis required. Effective distinct evaluation tasks = 4, so statistical power is very low.",
  sha256Verification: "Recompute createHash('sha256').update(stableStringify(JSON.parse(dataset-v1.json))).digest('hex')",
};
writeFileSync(`${DIR}/dataset-manifest.json`, JSON.stringify(manifest, null, 2));
const econ = JSON.parse(readFileSync("docs/orbit/phase-iii/evidence/economic-evaluation.json", "utf8"));
const pilotCfg = readFileSync(`${DIR}/mainnet-pilot-config.example.json`, "utf8");
const prereg = {
  preregistrationVersion: "1.0.0", status: "FROZEN_NOT_EXECUTED_NO_OWNER_AUTHORIZATION", frozenAt: "2026-12-26T00:00:00.000Z",
  hypotheses: {
    H1: "Orbit reduces all-in procurement cost per acceptable delivered outcome vs simple baselines A-D after including calibration/exploration and overhead.",
    H2: "Orbit increases probability of acceptable delivery under equivalent constraints.",
    H3: "Orbit detects meaningful supplier performance changes without excessive switching.",
    H4: "Orbit prevents unauthorized/policy-violating purchases without unacceptable friction.",
    H5: "Financial benefit exceeds evaluation, exploration, operation and integration costs at realistic volumes.",
    nulls: "H1/H2/H5: no difference or Orbit worse (or undefined due abstention); H3: switching not associated with improved outcomes; H4: governance overhead blocks legitimate purchases or fails to prevent violations.",
  },
  frozenArtifacts: {
    datasetHashSha256: datasetHash, economicSimulationConfigHash: econ.configHash,
    pilotConfigCandidateSha256: createHash("sha256").update(pilotCfg).digest("hex"),
    criteriaVersion: CRITERIA_VERSION, validatorVersions: Object.fromEntries(Object.entries(VALIDATOR_REGISTRY).map(([k, v]) => [k, v.version])),
    statisticsPlan: "docs/orbit/phase-iii/07-statistical-analysis-plan.md", methodology: "docs/orbit/phase-iii/06-experimental-methodology.md",
  },
  workloads: [{ id: "W-EXTRACT-TEXT-V1", capabilityId: "page.extract", suppliers: ["api.sitecheck-api.workers.dev", "api.vextorium.com"], qualifiedAt: "2026-12-26 preflight (free 402 quote and OpenAPI schema reviewed)" }],
  baselines: {
    A_cheapest_eligible: "lowest listed normalized price among hard-eligible offers, no outcome evidence",
    B_fixed_supplier: "predetermined eligible supplier: in external pilot use Agent402 native route first hard-eligible Stellar-mainnet offer (expected sitecheck); if identical to A report explicitly",
    C_empirical_best: "lowest observed cost per acceptable outcome from the same calibration evidence available to Orbit",
    D_simple_failover: "cheapest eligible, switch to next cheapest after two consecutive delivery failures",
    E_oracle_reference: "retrospective best-achievable using true performance unavailable at decision time; NOT deployable and never presented as competitor",
    Orbit: "frozen Orbit decision engine with minEvidence 20 conservative Wilson lower-bound cost per acceptable and NO_MEANINGFUL_DIFFERENCE abstention",
  },
  endpoints: {
    primary: "All-in total procurement cost per acceptable delivered outcome = (successful + failed + retry + calibration/exploration + fees + validation overhead - verified refunds) / acceptable outcomes; undefined if zero acceptable outcomes (report economically unsuccessful, not zero).",
    secondary: ["acceptable delivery rate", "invalid delivery rate", "unknown delivery rate", "supplier availability", "median/p90 latency", "retry frequency", "abstention frequency", "supplier switching", "budget utilization", "policy violations (must be 0)", "refund recovery", "decision/validation overhead", "total task completion rate"],
  },
  design: {
    calibrationAttemptsPerSupplier: 20, calibrationCallsTotal: 40, comparativeTrialsPerArm: 4, arms: ["A_cheapest", "B_agent402_native", "C_empirical_best", "D_simple_failover", "Orbit"], comparativeCallsTotalWithBaselineABOrbit: 12,
    baselineCRequiresNoExtraCalls: true, noteAboutArmSet: "Phase II proposed 3 arms; Phase III adds C and D as analysis baselines. If C requires same calibration evidence, no extra calls beyond shared calibration. D uses same execution data; policy replay vs live purchasing distinction applies.",
    retriesPerOrder: 1, timeoutMs: 15000, ordering: "interleaved/randomized across suppliers and arms with recorded seed", exclusions: "Pre-registered: malformed transport without settlement excluded from cost only if no spend; settled invalid always included; duplicate seller host collapsed; non-Stellar quotes excluded; tasks failing qualification excluded only with list",
    stoppingRules: ["Stop immediately on any unauthorized spend, policy violation, settlement mismatch, or total spend approaching max cap", "Stop before comparative stage if fewer than 2 suppliers produce server-validated acceptable calibration responses or if a supplier's terms differ from approved config", "If Orbit returns NO_MEANINGFUL_DIFFERENCE after calibration, report abstention/no recommendation and do not force purchases", "Do not expand budget or continue sampling because early results are unfavorable"],
  },
  sampleSize: {
    exploratoryPilotCalls: 52, effectiveEvaluationTasksPerArm: 4, repeatsPerTaskPerArm: 4,
    powerStatement: "n=4 trials per arm over 4 tasks cannot establish market-wide generalizability, statistical significance, rare failure rates, precise long-term savings or small differences. Results are directional/exploratory. For 80% power to detect a 20% relative CPA difference with CV~0.5 would require on the order of hundreds of independent task observations (rough normal approximation), outside proposed $2 budget; see statistical plan.",
  },
  economicAssumptions: "Mainnet USDC direct-pay list prices from fresh preflight (sitecheck 0.004 USDC, vextorium 0.008 USDC); Stellar network fees negligible but recorded; capital/reserve separate from irreversible spend; calibration expenditure included in all-in metric for Orbit and C; estimated irreversible pilot spend $0.30-$0.40, hard cap $2.00; NOT AUTHORIZED.",
  deviations: [],
  executionStatus: "NOT EXECUTED — requires explicit owner authorization at mandatory checkpoint; no mainnet wallet funded; no paid calls made.",
};
writeFileSync(`${DIR}/preregistration.json`, JSON.stringify(prereg, null, 2));
console.log(JSON.stringify({ datasetHash, tasks: tasks.length, splits: dataset.splits, pilotConfigHash: prereg.frozenArtifacts.pilotConfigCandidateSha256 }, null, 2));
