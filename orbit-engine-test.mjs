import test from "node:test";
import assert from "node:assert/strict";
import {
  ALGORITHM_VERSION,
  usdToMicros,
  formatMicrosUsd,
  assessPerformance,
  evaluateOffers,
  assertTransition,
  canTransition,
  OrbitTransitionError,
  computeRealizedSavings,
  projectedSavingsVsBaseline,
  wilsonInterval,
  TERMINAL_STATUSES,
} from "./app/orbit-lib/engine.ts";

const basePolicy = {
  minEvidence: 5,
  allowedNetworks: ["stellar:testnet"],
  allowedProtocols: ["x402", "mpp"],
  approvalThresholdMicros: usdToMicros("0.01"),
  maxAttempts: 2,
  allowExploration: false,
};

const requisition = {
  id: "req-1",
  orgId: "org-1",
  createdBy: "agent-1",
  capabilityId: "weather.current",
  taskSpec: { city: "Austin, TX" },
  acceptanceCriteria: { validatorId: "weather-json-v1", requiredFields: ["temperature", "unit", "city"] },
  budgetMicros: usdToMicros("0.05"),
  maxAttempts: 2,
  policy: basePolicy,
};

function offer(over = {}) {
  return {
    id: "offer-1",
    supplierId: "sup-cheap",
    supplierName: "Cheap Supplier",
    origin: "https://cheap.example",
    capabilityId: "weather.current",
    acceptanceValidatorId: "weather-json-v1",
    method: "GET",
    route: "/weather",
    priceMicros: usdToMicros("0.001"),
    network: "stellar:testnet",
    protocol: "x402",
    source: "agent402",
    nativeRank: 0,
    providerScore: 80,
    providerHealth: 1,
    ...over,
  };
}

function perf(over = {}) {
  return {
    supplierId: "sup-proven",
    capabilityId: "weather.current",
    nAcceptable: 8,
    nInvalid: 2,
    nUnknown: 0,
    nSettlementFailed: 0,
    confirmedRefundMicros: "0",
    ...over,
  };
}

test("money helpers use integer micro-USD", () => {
  assert.equal(usdToMicros("0.005"), "5000");
  assert.equal(usdToMicros("1"), "1000000");
  assert.equal(usdToMicros("0.000001"), "1");
  assert.equal(formatMicrosUsd("1500"), "$0.0015");
  assert.throws(() => usdToMicros("1.1234567"));
  assert.throws(() => usdToMicros("-1"));
});

test("cold-start supplier receives INSUFFICIENT_EVIDENCE and no invented percentage", () => {
  const p = assessPerformance({ supplierId: "s", capabilityId: "c", performance: null, priceMicros: "1000", minEvidence: 5, maxAttempts: 2 });
  assert.equal(p.state, "INSUFFICIENT_EVIDENCE");
  assert.equal(p.nTotal, 0);
  assert.equal(p.pAcceptableLowBps, null);
  assert.equal(p.expectedCostPerAcceptableMicros, null);
  assert.equal(p.expectedCostPerAcceptableBps, undefined);
});

test("unknown outcomes are reported separately and treated as non-acceptable in conservative bound", () => {
  const p = assessPerformance({
    supplierId: "s", capabilityId: "c", performance: perf({ nAcceptable: 6, nInvalid: 0, nUnknown: 4 }), priceMicros: "10000", minEvidence: 5, maxAttempts: 1,
  });
  assert.equal(p.state, "PROVEN");
  assert.equal(p.nTotal, 10);
  assert.equal(p.nUnknown, 4);
  assert.ok(p.pAcceptableLowBps > 0 && p.pAcceptableLowBps < 600000, "conservative lower bound < 60%");
  assert.ok(p.pAcceptableHighBps >= p.pAcceptableLowBps);
  assert.equal(p.unknownShareBps, 400000);
});

test("no acceptable outcomes yields NO_ACCEPTABLE_EVIDENCE rather than fake score", () => {
  const p = assessPerformance({ supplierId: "s", capabilityId: "c", performance: perf({ nAcceptable: 0, nInvalid: 4, nUnknown: 2 }), priceMicros: "1000", minEvidence: 5, maxAttempts: 2 });
  assert.equal(p.state, "NO_ACCEPTABLE_EVIDENCE");
  assert.equal(p.pAcceptableLowBps, 0);
  assert.equal(p.expectedCostPerAcceptableMicros, null);
});

test("outcome-adjusted recommendation beats cheaper unproven offer; baselines are recorded", () => {
  const offers = [
    offer({ id: "cheap", supplierId: "sup-cheap", priceMicros: usdToMicros("0.001"), nativeRank: 0 }),
    offer({ id: "proven", supplierId: "sup-proven", supplierName: "Proven Supplier", origin: "https://proven.example", priceMicros: usdToMicros("0.005"), network: "stellar:testnet", protocol: "mpp", source: "orbit-registry" }),
  ];
  const performance = [perf({ supplierId: "sup-proven", priceMicros: usdToMicros("0.005") })];
  const d = evaluateOffers({ requisition, offers, performance, nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(d.algorithmVersion, ALGORITHM_VERSION);
  assert.equal(d.status, "RECOMMENDED");
  assert.equal(d.recommendedOfferId, "proven");
  assert.equal(d.recommendationKind, "proven");
  const cheap = d.candidates.find((c) => c.offerId === "cheap");
  assert.equal(cheap.performance.state, "INSUFFICIENT_EVIDENCE");
  assert.equal(cheap.performance.pAcceptableLowBps, null);
  assert.equal(cheap.recommended, false);
  assert.equal(d.baselines.cheapestEligible.offerId, "cheap");
  assert.equal(d.baselines.agent402Native.offerId, "cheap");
  const proven = d.candidates.find((c) => c.offerId === "proven");
  assert.equal(proven.performance.state, "PROVEN");
  assert.ok(BigInt(proven.performance.expectedCostPerAcceptableMicros) > BigInt(usdToMicros("0.005")));
  assert.ok(proven.explanation.length >= 2);
  assert.ok(d.limitations.some((l) => l.includes("Agent402")));
});

test("ineligible offers are never recommended even if cheapest", () => {
  const offers = [
    offer({ id: "wrong-network", priceMicros: usdToMicros("0.0001"), network: "stellar:pubnet" }),
    offer({ id: "wrong-validator", priceMicros: usdToMicros("0.0001"), acceptanceValidatorId: "other-v1" }),
    offer({ id: "too-expensive", priceMicros: usdToMicros("1") }),
    offer({ id: "wrong-protocol", priceMicros: usdToMicros("0.0001"), protocol: "card" }),
    offer({ id: "ok", supplierId: "sup-ok", priceMicros: usdToMicros("0.008"), source: "orbit-registry" }),
  ];
  const d = evaluateOffers({ requisition, offers, performance: [], nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(d.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(d.outcome, "INSUFFICIENT_EVIDENCE");
  assert.equal(d.recommendedOfferId, null);
  for (const id of ["wrong-network", "wrong-validator", "too-expensive", "wrong-protocol"]) {
    const c = d.candidates.find((x) => x.offerId === id);
    assert.equal(c.eligible, false, id);
    assert.equal(c.recommended, false, id);
    assert.ok(c.rejectionReasons.length > 0, id);
  }
  assert.equal(d.candidates.find((x) => x.offerId === "ok").eligible, true);
  assert.equal(d.baselines.cheapestEligible.offerId, "ok");
});

test("exploration only when explicitly authorized and within cap", () => {
  const offers = [offer({ id: "cheap", priceMicros: usdToMicros("0.002"), source: "controlled-testnet" })];
  const noExplore = evaluateOffers({ requisition, offers, performance: [], nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(noExplore.recommendedOfferId, null);
  const policy = { ...basePolicy, allowExploration: true, explorationCapMicros: usdToMicros("0.003") };
  const explore = evaluateOffers({ requisition: { ...requisition, policy }, offers, performance: [], nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(explore.recommendedOfferId, "cheap");
  assert.equal(explore.recommendationKind, "exploration");
  assert.ok(explore.limitations.some((l) => l.includes("exploratory")));
  const lowCap = evaluateOffers({ requisition: { ...requisition, policy: { ...policy, explorationCapMicros: usdToMicros("0.001") } }, offers, performance: [], nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(lowCap.recommendedOfferId, null);
});

test("confirmed refunds reduce expected attempt cost only by confirmed amount", () => {
  const pNoRefund = assessPerformance({ supplierId: "s", capabilityId: "c", performance: perf({ supplierId: "s", nAcceptable: 8, nInvalid: 2, confirmedRefundMicros: "0" }), priceMicros: "10000", minEvidence: 5, maxAttempts: 1 });
  const pRefund = assessPerformance({ supplierId: "s", capabilityId: "c", performance: perf({ supplierId: "s", nAcceptable: 8, nInvalid: 2, confirmedRefundMicros: "5000" }), priceMicros: "10000", minEvidence: 5, maxAttempts: 1 });
  assert.equal(pNoRefund.netAttemptCostMicros, "10000");
  assert.equal(pRefund.confirmedRefundMicros, undefined);
  assert.equal(pRefund.refundPerAttemptMicros, "500");
  assert.equal(pRefund.netAttemptCostMicros, "9500");
  assert.ok(BigInt(pRefund.expectedCostPerAcceptableMicros) < BigInt(pNoRefund.expectedCostPerAcceptableMicros));
});

test("capped retries report completion probability and expected total spend", () => {
  const p1 = assessPerformance({ supplierId: "s", capabilityId: "c", performance: perf({ supplierId: "s", nAcceptable: 6, nInvalid: 4 }), priceMicros: "10000", minEvidence: 5, maxAttempts: 1 });
  const p3 = assessPerformance({ supplierId: "s", capabilityId: "c", performance: perf({ supplierId: "s", nAcceptable: 6, nInvalid: 4 }), priceMicros: "10000", minEvidence: 5, maxAttempts: 3 });
  assert.ok(p3.completionProbabilityBps > p1.completionProbabilityBps);
  assert.ok(BigInt(p3.expectedTotalSpendMicros) > BigInt(p1.expectedTotalSpendMicros));
  assert.ok(BigInt(p3.expectedTotalSpendMicros) <= 30000n, "expected spend within 3 attempts");
  assert.ok(p3.limitations.some((l) => l.includes("correlated")));
});

test("deterministic reproduction", () => {
  const offers = [offer({ id: "a", priceMicros: "2000", source: "orbit-registry" })];
  const perf1 = [perf({ supplierId: "sup-cheap", capabilityId: "weather.current", nAcceptable: 5, nInvalid: 5 })];
  const input = { requisition, offers, performance: perf1, nowIso: "2026-12-25T00:00:00.000Z" };
  const d1 = evaluateOffers(input);
  const d2 = evaluateOffers(structuredClone(input));
  assert.equal(d1.id, d2.id);
  assert.equal(d1.inputsHash, d2.inputsHash);
  assert.deepEqual(d1.candidates, d2.candidates);
  const d3 = evaluateOffers({ ...input, offers: [offer({ id: "a", priceMicros: "2001", source: "orbit-registry" })] });
  assert.notEqual(d1.inputsHash, d3.inputsHash);
});

test("lifecycle transitions reject invalid transitions and expose terminal states", () => {
  assert.equal(canTransition("order", "pending_approval", "authorized"), true);
  assert.equal(canTransition("order", "pending_approval", "executing"), false);
  assert.equal(canTransition("order", "accepted", "executing"), false);
  assert.equal(canTransition("requisition", "draft", "deciding"), true);
  assert.equal(canTransition("requisition", "cancelled", "deciding"), false);
  assert.throws(() => assertTransition("order", "accepted", "executing"), OrbitTransitionError);
  assert.deepEqual(TERMINAL_STATUSES.order, ["accepted", "rejected", "failed", "cancelled"]);
});

test("savings only claimable from executed acceptable outcomes and observed baseline", () => {
  const unobserved = computeRealizedSavings({ orbitCostMicros: "2000", orbitAcceptable: 1, baselineKind: "cheapest_eligible", baselineCostMicros: null, baselineAcceptable: null });
  assert.equal(unobserved.claimable, false);
  assert.equal(unobserved.realizedSavingsMicros, null);
  const noAccept = computeRealizedSavings({ orbitCostMicros: "2000", orbitAcceptable: 0, baselineKind: "cheapest_eligible", baselineCostMicros: "1000", baselineAcceptable: 1 });
  assert.equal(noAccept.claimable, false);
  const both = computeRealizedSavings({ orbitCostMicros: "2000", orbitAcceptable: 1, baselineKind: "cheapest_eligible", baselineCostMicros: "5000", baselineAcceptable: 1 });
  assert.equal(both.claimable, true);
  assert.equal(both.orbitCostPerAcceptableMicros, "2000");
  assert.equal(both.baselineCostPerAcceptableMicros, "5000");
  assert.equal(both.realizedSavingsMicros, "3000");
  assert.equal(both.realizedSavingsPct, "60.00");
  const worse = computeRealizedSavings({ orbitCostMicros: "5000", orbitAcceptable: 1, baselineKind: "cheapest_eligible", baselineCostMicros: "2000", baselineAcceptable: 1 });
  assert.equal(worse.realizedSavingsMicros, "-3000");
  assert.equal(worse.realizedSavingsPct, "-150.00");
  const d = evaluateOffers({
    requisition,
    offers: [offer({ id: "cheap", priceMicros: "1000" }), offer({ id: "proven", supplierId: "sup-proven", priceMicros: "5000", source: "orbit-registry" })],
    performance: [perf({ supplierId: "sup-proven", nAcceptable: 9, nInvalid: 1 })],
    nowIso: "2026-12-25T00:00:00.000Z",
  });
  const proj = projectedSavingsVsBaseline(d, "cheapest_eligible");
  assert.ok(proj.note.includes("Not a realized saving"));
});

test("wilson interval bounds", () => {
  const w = wilsonInterval(8, 10);
  assert.ok(w.low > 0 && w.low < 0.8);
  assert.ok(w.high > 0.8 && w.high < 1);
  assert.deepEqual(wilsonInterval(0, 0), { low: 0, high: 1 });
});

test("overlapping uncertainty intervals yield NO_MEANINGFUL_DIFFERENCE and no automatic recommendation", () => {
  const offers = [
    offer({ id: "x", supplierId: "sup-x", supplierName: "X", origin: "https://x.example", priceMicros: usdToMicros("0.002"), network: "stellar:testnet", source: "orbit-registry" }),
    offer({ id: "y", supplierId: "sup-y", supplierName: "Y", origin: "https://y.example", priceMicros: usdToMicros("0.0021"), network: "stellar:testnet", source: "orbit-registry" }),
  ];
  const performance = [
    { supplierId: "sup-x", capabilityId: "weather.current", nAcceptable: 8, nInvalid: 2, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" },
    { supplierId: "sup-y", capabilityId: "weather.current", nAcceptable: 8, nInvalid: 2, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" },
  ];
  const d = evaluateOffers({ requisition, offers, performance, nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(d.status, "NO_MEANINGFUL_DIFFERENCE");
  assert.equal(d.outcome, "NO_MEANINGFUL_DIFFERENCE");
  assert.equal(d.intervalOverlap, true);
  assert.equal(d.recommendedOfferId, null);
  assert.equal(d.recommendationKind, null);
  assert.ok(d.candidates.every((c) => !c.recommended));
  assert.ok(d.candidates.find((c) => c.offerId === "x").explanation.some((e) => e.includes("No meaningful difference established")));
  assert.ok(d.summary.includes("No meaningful difference established"));
  // Optimistic lower cost is never greater than conservative upper cost.
  const cx = d.candidates.find((c) => c.offerId === "x").performance;
  assert.ok(BigInt(cx.expectedCostPerAcceptableOptimisticMicros) <= BigInt(cx.expectedCostPerAcceptableMicros));
});

test("non-overlapping proven suppliers yield a recommendation; same-supplier endpoints do not trigger overlap", () => {
  const offers = [
    offer({ id: "cheap-proven", supplierId: "sup-cheap-good", supplierName: "Cheap Good", origin: "https://cg.example", priceMicros: usdToMicros("0.001"), network: "stellar:testnet", source: "orbit-registry" }),
    offer({ id: "pricey-proven", supplierId: "sup-pricey", supplierName: "Pricey", origin: "https://p.example", priceMicros: usdToMicros("0.005"), network: "stellar:testnet", source: "orbit-registry" }),
  ];
  const performance = [
    { supplierId: "sup-cheap-good", capabilityId: "weather.current", nAcceptable: 9, nInvalid: 1, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" },
    { supplierId: "sup-pricey", capabilityId: "weather.current", nAcceptable: 9, nInvalid: 1, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" },
  ];
  const d = evaluateOffers({ requisition, offers, performance, nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(d.status, "RECOMMENDED");
  assert.equal(d.recommendedOfferId, "cheap-proven");
  assert.equal(d.intervalOverlap, false);
  // Same supplier with two endpoints and wide Wilson interval: still one supplier, no cross-supplier overlap.
  const same = evaluateOffers({
    requisition,
    offers: [
      offer({ id: "s1", supplierId: "sup-same", priceMicros: usdToMicros("0.002"), network: "stellar:testnet", source: "orbit-registry" }),
      offer({ id: "s2", supplierId: "sup-same", priceMicros: usdToMicros("0.003"), network: "stellar:testnet", source: "orbit-registry" }),
    ],
    performance: [{ supplierId: "sup-same", capabilityId: "weather.current", nAcceptable: 8, nInvalid: 2, nUnknown: 0, nSettlementFailed: 0, confirmedRefundMicros: "0" }],
    nowIso: "2026-12-25T00:00:00.000Z",
  });
  assert.equal(same.status, "RECOMMENDED");
  assert.equal(same.recommendedOfferId, "s1");
  assert.equal(same.intervalOverlap, false);
});

test("explicit outcomes: insufficient evidence, no eligible supplier and max-per-purchase policy", () => {
  const cold = evaluateOffers({ requisition, offers: [offer({ id: "cold", network: "stellar:testnet", source: "orbit-registry" })], performance: [], nowIso: "2026-12-25T00:00:00.000Z" });
  assert.equal(cold.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(cold.outcome, "INSUFFICIENT_EVIDENCE");
  assert.equal(cold.recommendedOfferId, null);
  const none = evaluateOffers({
    requisition: { ...requisition, policy: { ...basePolicy, maxPerPurchaseMicros: usdToMicros("0.0005") } },
    offers: [offer({ id: "too-big", priceMicros: usdToMicros("0.001"), network: "stellar:testnet", source: "orbit-registry" })],
    performance: [], nowIso: "2026-12-25T00:00:00.000Z",
  });
  assert.equal(none.status, "NO_ELIGIBLE_OFFER");
  assert.equal(none.outcome, "NO_ELIGIBLE_OFFER");
  assert.ok(none.candidates[0].rejectionReasons.includes("EXCEEDS_MAX_PER_PURCHASE"));
});
