// Server-side delivery validation framework unit tests (Phase II).
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCriteria,
  validateResponse,
  requestBindingDigest,
  redactExcerpt,
  VALIDATOR_REGISTRY,
} from "./app/orbit-lib/validator.ts";

const criteria = {
  validatorId: "weather-json-v1",
  criteriaVersion: 1,
  http: { statuses: [200], contentTypes: ["application/json"] },
  json: {
    requiredFields: ["temperature", "unit", "city"],
    fieldTypes: { temperature: "number", unit: "string", city: "string" },
    expectedValues: { city: "Austin" },
    numericRanges: { temperature: { min: -20, max: 60, expected: 20, tolerance: 1.5 } },
    schema: { type: "object", required: ["temperature", "unit", "city"], properties: { temperature: { type: "number" }, unit: { enum: ["C", "F"] }, city: { type: "string", minLength: 2 } }, additionalProperties: true },
  },
  content: { minLength: 2, maxLength: 4096 },
  latency: { maxMs: 2000 },
  assertions: [{ path: "unit", op: "in", value: ["C", "F"] }],
};
const binding = { orderId: "o1", attemptId: "a1", supplierId: "s1", route: "/weather" };
const reqDigest = requestBindingDigest(binding);
const material = (over = {}) => ({
  status: 200,
  contentType: "application/json; charset=utf-8",
  bodyText: JSON.stringify({ temperature: 20.5, unit: "C", city: "Austin" }),
  requestStartedAt: "2026-12-26T10:00:00.000Z",
  responseReceivedAt: "2026-12-26T10:00:00.250Z",
  requestDigest: reqDigest,
  ...over,
});

test("registry is an allowlist; unknown validators, criteria versions and schema keywords are rejected", () => {
  assert.ok(VALIDATOR_REGISTRY["weather-json-v1"]);
  assert.ok(VALIDATOR_REGISTRY["extract-v1"]);
  assert.throws(() => normalizeCriteria({ validatorId: "eval-v1" }), /Unknown acceptance validator/);
  assert.throws(() => normalizeCriteria({ validatorId: "weather-json-v1", criteriaVersion: 99 }), /Unsupported acceptance criteria version/);
  assert.throws(() => normalizeCriteria({ validatorId: "generic-json-v1", json: { schema: { type: "object", pattern: ".*" } } }), /keyword not allowed/);
  assert.throws(() => normalizeCriteria({ validatorId: "generic-json-v1", json: { schema: { type: "object", properties: { a: { type: "string", minLength: -1 } } } } }), /minLength invalid/);
  assert.throws(() => normalizeCriteria({ validatorId: "weather-json-v1", assertions: [{ path: "a", op: "exec", value: 1 }] }), /assertion invalid/);
  const c = normalizeCriteria({ validatorId: "weather-json-v1" });
  assert.deepEqual(c.json.requiredFields, ["temperature", "unit"]);
  assert.equal(c.criteriaVersion, 1);
});

test("1. correct response passes deterministically", () => {
  const r1 = validateResponse(criteria, material(), reqDigest);
  const r2 = validateResponse(criteria, material(), reqDigest);
  assert.equal(r1.passed, true, JSON.stringify(r1.failures));
  assert.deepEqual(r1.failures, []);
  assert.equal(r1.responseStatus, 200);
  assert.equal(r1.latencyMs, 250);
  assert.equal(r1.validatorVersion, "weather-json-v1.1.0");
  assert.equal(r1.responseDigest.length, 64);
  assert.deepEqual({ ...r1 }, { ...r2 });
  // default weather criteria accepts real merchant payload shape but not empty object
  const defaults = normalizeCriteria({ validatorId: "weather-json-v1" });
  assert.equal(validateResponse(defaults, { status: 200, contentType: "application/json", bodyText: '{"temperature":19,"unit":"C"}', responseReceivedAt: "2026-12-26T10:00:01.000Z", requestStartedAt: "2026-12-26T10:00:00.000Z" }, reqDigest).passed, true);
  assert.equal(validateResponse(defaults, { status: 200, contentType: "application/json", bodyText: "{}", responseReceivedAt: "2026-12-26T10:00:01.000Z", requestStartedAt: "2026-12-26T10:00:00.000Z" }, reqDigest).passed, false);
});

test("2. malformed JSON fails; empty body fails", () => {
  const r = validateResponse(criteria, material({ bodyText: "{not json" }), reqDigest);
  assert.equal(r.passed, false);
  assert.ok(r.failures.some((f) => f.code === "JSON_PARSE"));
  const empty = validateResponse(criteria, material({ bodyText: "" }), reqDigest);
  assert.equal(empty.passed, false);
  assert.ok(empty.failures.some((f) => f.code === "JSON_PARSE" || f.code === "CONTENT_TOO_SHORT"));
});

test("3. missing required field fails", () => {
  const r = validateResponse(criteria, material({ bodyText: JSON.stringify({ temperature: 20, unit: "C" }) }), reqDigest);
  assert.equal(r.passed, false);
  assert.ok(r.failures.some((f) => f.code === "REQUIRED_FIELD_MISSING" && f.field === "city"));
});

test("4. incorrect expected value and numeric tolerance fail; tolerance boundary passes", () => {
  const wrong = validateResponse(criteria, material({ bodyText: JSON.stringify({ temperature: 20, unit: "C", city: "Dallas" }) }), reqDigest);
  assert.equal(wrong.passed, false);
  assert.ok(wrong.failures.some((f) => f.code === "EXPECTED_VALUE"));
  const outOfTolerance = validateResponse(criteria, material({ bodyText: JSON.stringify({ temperature: 22.6, unit: "C", city: "Austin" }) }), reqDigest);
  assert.equal(outOfTolerance.passed, false);
  assert.ok(outOfTolerance.failures.some((f) => f.code === "NUMERIC_TOLERANCE"));
  const boundary = validateResponse(criteria, material({ bodyText: JSON.stringify({ temperature: 21.5, unit: "C", city: "Austin" }) }), reqDigest);
  assert.equal(boundary.passed, true);
});

test("5. incorrect content type fails where required; charset parameter allowed", () => {
  const wrong = validateResponse(criteria, material({ contentType: "text/html" }), reqDigest);
  assert.equal(wrong.passed, false);
  assert.ok(wrong.failures.some((f) => f.code === "CONTENT_TYPE"));
  const missing = validateResponse(criteria, material({ contentType: undefined }), reqDigest);
  assert.equal(missing.passed, false);
  assert.ok(missing.failures.some((f) => f.code === "CONTENT_TYPE"));
  const withCharset = validateResponse(criteria, material({ contentType: "application/json; charset=utf-8" }), reqDigest);
  assert.equal(withCharset.passed, true);
});

test("6. excessive latency fails where required; missing latency fails; invalid timestamps fail", () => {
  const slow = validateResponse(criteria, material({ responseReceivedAt: "2026-12-26T10:00:03.000Z" }), reqDigest);
  assert.equal(slow.passed, false);
  assert.ok(slow.failures.some((f) => f.code === "LATENCY_EXCEEDED"));
  const missing = validateResponse(criteria, material({ requestStartedAt: undefined, responseReceivedAt: undefined }), reqDigest);
  assert.equal(missing.passed, false);
  assert.ok(missing.failures.some((f) => f.code === "MISSING_LATENCY"));
  const negative = validateResponse(criteria, material({ responseReceivedAt: "2026-12-26T09:59:59.000Z" }), reqDigest);
  assert.equal(negative.passed, false);
  assert.ok(negative.failures.some((f) => f.code === "INVALID_LATENCY"));
});

test("7. response substitution / request binding mismatch and digest mismatch are rejected", () => {
  const otherOrderDigest = requestBindingDigest({ orderId: "o2", attemptId: "a2", supplierId: "s2", route: "/weather" });
  const sub = validateResponse(criteria, material({ requestDigest: otherOrderDigest }), reqDigest);
  assert.equal(sub.passed, false);
  assert.ok(sub.failures.some((f) => f.code === "REQUEST_BINDING_MISMATCH"));
  const digestMismatch = validateResponse(criteria, material({ responseDigest: "0".repeat(64) }), reqDigest);
  assert.equal(digestMismatch.passed, false);
  assert.ok(digestMismatch.failures.some((f) => f.code === "RESPONSE_DIGEST_MISMATCH"));
  assert.notEqual(reqDigest, otherOrderDigest);
});

test("8. duplicate validation is deterministic (same digest/failures) and excerpt is redacted", () => {
  const secretBody = JSON.stringify({ temperature: 20, unit: "C", city: "Austin", token: "supersecret", email: "buyer@example.com" });
  const r1 = validateResponse(criteria, material({ bodyText: secretBody }), reqDigest);
  const r2 = validateResponse(criteria, material({ bodyText: secretBody }), reqDigest);
  assert.equal(r1.passed, true);
  assert.equal(r1.responseDigest, r2.responseDigest);
  assert.ok(!r1.excerpt.includes("supersecret"));
  assert.ok(!r1.excerpt.includes("buyer@example.com"));
  assert.ok(r1.excerpt.includes("[REDACTED]"));
  const red = redactExcerpt("Authorization: Bearer abcdefghijklmnop and S" + "A".repeat(55) + " and private_key=abc");
  assert.ok(!red.excerpt.includes("abcdefghijklmnop"));
  assert.ok(!red.excerpt.includes("A".repeat(55)));
});

test("9. schema validation (type, enum, additionalProperties, nested) and assertions work", () => {
  const c = normalizeCriteria({
    validatorId: "generic-json-v1",
    json: {
      schema: {
        type: "object", required: ["result", "items"], additionalProperties: false,
        properties: { result: { type: "string", enum: ["ok", "partial"] }, items: { type: "array", items: { type: "object", required: ["id"], properties: { id: { type: "integer", minimum: 1 } } } } },
      },
    },
    assertions: [{ path: "items", op: "length_gte", value: 1 }],
  });
  const ok = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ result: "ok", items: [{ id: 2 }] }) }, reqDigest);
  assert.equal(ok.passed, true, JSON.stringify(ok.failures));
  const bad = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ result: "nope", items: [], extra: 1 }) }, reqDigest);
  assert.equal(bad.passed, false);
  const codes = bad.failures.map((f) => f.code);
  assert.ok(codes.includes("SCHEMA_ENUM"));
  assert.ok(codes.includes("SCHEMA_ADDITIONAL_PROPERTY"));
  assert.ok(codes.includes("ASSERTION_LENGTH_GTE"));
  const badType = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ result: "ok", items: [{ id: 0 }] }) }, reqDigest);
  assert.ok(badType.failures.some((f) => f.code === "SCHEMA_MINIMUM"));
});

test("9b. extraction-fields-v1 accepts top-level or {data:{...}} field wrappers deterministically", () => {
  const c = normalizeCriteria({ validatorId: "extraction-fields-v1", json: { requiredFields: ["temperature", "condition"], fieldTypes: { temperature: "number", condition: "string" } } });
  const top = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ temperature: 19, condition: "sunny" }) }, reqDigest);
  assert.equal(top.passed, true, JSON.stringify(top.failures));
  const wrapped = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ data: { temperature: 19, condition: "sunny" }, found_fields: 2, model: "local" }) }, reqDigest);
  assert.equal(wrapped.passed, true, JSON.stringify(wrapped.failures));
  const missing = validateResponse(c, { status: 200, contentType: "application/json", bodyText: JSON.stringify({ data: { temperature: "19" } }) }, reqDigest);
  assert.equal(missing.passed, false);
  assert.ok(missing.failures.some((f) => f.code === "REQUIRED_FIELD_MISSING" && f.field === "condition"));
  assert.ok(missing.failures.some((f) => f.code === "FIELD_TYPE" && f.field === "temperature"));
  assert.throws(() => normalizeCriteria({ validatorId: "extraction-fields-v1" }), /requires json.requiredFields or json.schema/);
});

test("10. oversized, binary and malicious responses are handled safely", () => {
  const huge = validateResponse(normalizeCriteria({ validatorId: "weather-json-v1" }), { status: 200, contentType: "application/json", bodyText: "x".repeat(70_000) }, reqDigest);
  assert.equal(huge.passed, false);
  assert.ok(huge.failures.some((f) => f.code === "RESPONSE_TOO_LARGE"));
  assert.equal(huge.excerpt, null);
  const nul = validateResponse(criteria, material({ bodyText: '{"temperature":20,"unit":"C","city":"Austin\u0000"}' }), reqDigest);
  assert.equal(nul.passed, false);
  assert.ok(nul.failures.some((f) => f.code === "BINARY_RESPONSE"));
  const badBase64 = validateResponse(criteria, material({ bodyText: undefined, bodyBase64: "!!!notbase64!!!" }), reqDigest);
  assert.equal(badBase64.passed, false);
  assert.ok(badBase64.failures.some((f) => f.code === "INVALID_BASE64"));
  const missing = validateResponse(criteria, { status: 200 }, reqDigest);
  assert.equal(missing.passed, false);
  assert.ok(missing.failures.some((f) => f.code === "MISSING_RESPONSE_BODY"));
  const wrongStatus = validateResponse(criteria, material({ status: 402 }), reqDigest);
  assert.equal(wrongStatus.passed, false);
  assert.ok(wrongStatus.failures.some((f) => f.code === "HTTP_STATUS"));
});
