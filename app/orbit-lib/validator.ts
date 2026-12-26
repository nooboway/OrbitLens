// Orbit server-side delivery validation framework (Phase II).
// Bounded, deterministic, allowlisted and declarative: no caller-supplied code,
// no network calls, no filesystem access. Acceptance criteria are normalized
// against a versioned validator registry before a purchase is authorized and
// executed against the frozen order snapshot at outcome time.
import { createHash } from "node:crypto";
import { stableStringify, type AcceptanceCriteria } from "./engine.ts";

export const CRITERIA_VERSION = 1;
export const HARD_MAX_RESPONSE_BYTES = 262_144;
export const EXCERPT_MAX_CHARS = 2_048;
export const MAX_FAILURES = 25;

export type FieldType = "string" | "number" | "integer" | "boolean" | "object" | "array";
export type AssertionOp = "exists" | "equals" | "not_equals" | "gte" | "lte" | "in" | "contains" | "length_gte" | "length_lte";
export interface Assertion { path: string; op: AssertionOp; value?: unknown }
export interface JsonSchemaSubset {
  type?: FieldType | FieldType[];
  required?: string[];
  properties?: Record<string, JsonSchemaSubset>;
  items?: JsonSchemaSubset;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  enum?: Array<string | number | boolean | null>;
  const?: string | number | boolean | null;
}
export interface CanonicalAcceptanceCriteria extends AcceptanceCriteria {
  validatorId: string;
  criteriaVersion: number;
  description?: string;
  http?: { statuses?: number[]; contentTypes?: string[] };
  json?: {
    required?: boolean;
    requiredFields?: string[];
    fieldTypes?: Record<string, FieldType>;
    expectedValues?: Record<string, string | number | boolean>;
    numericRanges?: Record<string, { min?: number; max?: number; expected?: number; tolerance?: number }>;
    schema?: JsonSchemaSubset;
  };
  content?: { minLength?: number; maxLength?: number };
  latency?: { maxMs?: number };
  assertions?: Assertion[];
}

export interface RegistryEntry {
  version: string;
  media: "json" | "text" | "any";
  maxResponseBytes: number;
  features: string[];
}

export const VALIDATOR_REGISTRY: Record<string, RegistryEntry> = {
  "weather-json-v1": { version: "weather-json-v1.1.0", media: "json", maxResponseBytes: 65_536, features: ["http", "content-type", "json", "schema", "required-fields", "field-types", "expected-values", "numeric-ranges", "content-length", "latency", "assertions"] },
  "extract-v1": { version: "extract-v1.1.0", media: "json", maxResponseBytes: 131_072, features: ["http", "content-type", "json", "schema", "required-fields", "field-types", "expected-values", "content-length", "latency", "assertions"] },
  "summary-v1": { version: "summary-v1.1.0", media: "json", maxResponseBytes: 131_072, features: ["http", "content-type", "json", "schema", "required-fields", "field-types", "expected-values", "content-length", "latency", "assertions"] },
  "extraction-fields-v1": { version: "extraction-fields-v1.1.0", media: "json", maxResponseBytes: 131_072, features: ["http", "content-type", "json", "schema", "required-fields", "field-types", "expected-values", "content-length", "latency", "assertions", "top-level-or-data-wrapper"] },
  "generic-json-v1": { version: "generic-json-v1.1.0", media: "json", maxResponseBytes: 131_072, features: ["http", "content-type", "json", "schema", "required-fields", "field-types", "expected-values", "numeric-ranges", "content-length", "latency", "assertions"] },
  "text-v1": { version: "text-v1.1.0", media: "text", maxResponseBytes: 131_072, features: ["http", "content-type", "content-length", "latency", "assertions"] },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function fail(message: string): never { throw new Error(message); }

function boundedStringArray(raw: unknown, label: string, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > maxItems) fail(`${label} must be an array of 1..${maxItems} strings`);
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !v.trim() || v.length > maxLen) fail(`${label} contains an invalid string`);
    out.push(v.trim());
  }
  return out;
}
function nonNegNumber(raw: unknown, label: string): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) fail(`${label} must be a non-negative finite number`);
  return raw;
}
function validateSchemaDef(schema: unknown, depth = 0, budget = { nodes: 0 }): JsonSchemaSubset {
  if (depth > 12) fail("json.schema nesting exceeds 12");
  if (!isObj(schema)) fail("json.schema must be an object");
  budget.nodes++;
  if (budget.nodes > 500) fail("json.schema is too large");
  const allowed = new Set(["type", "required", "properties", "items", "additionalProperties", "minimum", "maximum", "minLength", "maxLength", "enum", "const"]);
  for (const key of Object.keys(schema)) if (!allowed.has(key)) fail(`json.schema keyword not allowed: ${key}`);
  const types = ["string", "number", "integer", "boolean", "object", "array"];
  if (schema.type !== undefined) {
    const t = schema.type;
    const ok = typeof t === "string" ? types.includes(t) : Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === "string" && types.includes(x));
    if (!ok) fail("json.schema.type invalid");
  }
  if (schema.required !== undefined) boundedStringArray(schema.required, "json.schema.required", 100, 200);
  if (schema.properties !== undefined) {
    if (!isObj(schema.properties)) fail("json.schema.properties must be an object");
    for (const v of Object.values(schema.properties)) validateSchemaDef(v, depth + 1, budget);
  }
  if (schema.items !== undefined) validateSchemaDef(schema.items, depth + 1, budget);
  if (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== "boolean") fail("json.schema.additionalProperties must be boolean");
  for (const k of ["minimum", "maximum"] as const) if (schema[k] !== undefined && (typeof schema[k] !== "number" || !Number.isFinite(schema[k]))) fail(`json.schema.${k} invalid`);
  for (const k of ["minLength", "maxLength"] as const) if (schema[k] !== undefined && (!Number.isInteger(schema[k]) || (schema[k] as number) < 0 || (schema[k] as number) > HARD_MAX_RESPONSE_BYTES)) fail(`json.schema.${k} invalid`);
  if (schema.enum !== undefined && (!Array.isArray(schema.enum) || schema.enum.length === 0 || schema.enum.length > 50 || !schema.enum.every((x) => x === null || ["string", "number", "boolean"].includes(typeof x)))) fail("json.schema.enum invalid");
  if (schema.const !== undefined && !(schema.const === null || ["string", "number", "boolean"].includes(typeof schema.const))) fail("json.schema.const invalid");
  return schema as JsonSchemaSubset;
}

/** Normalize and validate acceptance criteria against the allowlisted registry. */
export function normalizeCriteria(raw: unknown): CanonicalAcceptanceCriteria {
  if (!isObj(raw)) fail("acceptanceCriteria must be an object");
  const r = raw as Record<string, unknown>;
  if (typeof r.validatorId !== "string" || !r.validatorId.trim()) fail("acceptanceCriteria.validatorId required");
  const validatorId = (r.validatorId as string).trim();
  const entry = VALIDATOR_REGISTRY[validatorId];
  if (!entry) fail(`Unknown acceptance validator: ${validatorId}`);
  const criteriaVersion = r.criteriaVersion === undefined ? CRITERIA_VERSION : r.criteriaVersion;
  if (criteriaVersion !== CRITERIA_VERSION) fail(`Unsupported acceptance criteria version: ${String(criteriaVersion)}`);
  const out: CanonicalAcceptanceCriteria = { validatorId, criteriaVersion: CRITERIA_VERSION };
  if (r.description !== undefined) {
    if (typeof r.description !== "string" || r.description.length > 500) fail("description invalid");
    out.description = r.description;
  }
  const httpRaw = isObj(r.http) ? r.http : {};
  const statusesRaw = httpRaw.statuses ?? r.statuses;
  if (statusesRaw !== undefined) {
    if (!Array.isArray(statusesRaw) || statusesRaw.length === 0 || statusesRaw.length > 10 || !statusesRaw.every((s) => Number.isInteger(s) && (s as number) >= 100 && (s as number) <= 599)) fail("http.statuses must be 1..10 HTTP status integers");
    out.http = { ...out.http, statuses: statusesRaw as number[] };
  }
  const contentTypeRaw = httpRaw.contentTypes ?? r.contentTypes;
  if (contentTypeRaw !== undefined) out.http = { ...out.http, contentTypes: boundedStringArray(contentTypeRaw, "http.contentTypes", 10, 100) };

  const jsonRaw = isObj(r.json) ? r.json : {};
  const requiredRaw = jsonRaw.requiredFields ?? r.requiredFields;
  const fieldTypesRaw = jsonRaw.fieldTypes;
  const expectedRaw = jsonRaw.expectedValues ?? r.expectedValues;
  const rangesRaw = jsonRaw.numericRanges ?? r.numericRanges;
  const schemaRaw = jsonRaw.schema ?? r.schema;
  const json: NonNullable<CanonicalAcceptanceCriteria["json"]> = {};
  if (jsonRaw.required !== undefined) {
    if (typeof jsonRaw.required !== "boolean") fail("json.required must be boolean");
    json.required = jsonRaw.required;
  }
  if (requiredRaw !== undefined) json.requiredFields = boundedStringArray(requiredRaw, "requiredFields", 100, 200);
  if (fieldTypesRaw !== undefined) {
    if (!isObj(fieldTypesRaw)) fail("fieldTypes must be an object");
    const ft: Record<string, FieldType> = {};
    const allowed: FieldType[] = ["string", "number", "integer", "boolean", "object", "array"];
    for (const [k, v] of Object.entries(fieldTypesRaw)) {
      if (!k || k.length > 200 || typeof v !== "string" || !allowed.includes(v as FieldType)) fail(`fieldTypes.${k} invalid`);
      ft[k] = v as FieldType;
    }
    if (Object.keys(ft).length > 100) fail("too many fieldTypes");
    json.fieldTypes = ft;
  }
  if (expectedRaw !== undefined) {
    if (!isObj(expectedRaw)) fail("expectedValues must be an object");
    const ev: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(expectedRaw)) {
      if (!k || k.length > 200 || !(typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean")) fail(`expectedValues.${k} must be string/number/boolean`);
      ev[k] = v as string | number | boolean;
    }
    if (Object.keys(ev).length > 100) fail("too many expectedValues");
    json.expectedValues = ev;
  }
  if (rangesRaw !== undefined) {
    if (!isObj(rangesRaw)) fail("numericRanges must be an object");
    const ranges: Record<string, { min?: number; max?: number; expected?: number; tolerance?: number }> = {};
    for (const [k, v] of Object.entries(rangesRaw)) {
      if (!k || k.length > 200 || !isObj(v)) fail(`numericRanges.${k} invalid`);
      const rr: { min?: number; max?: number; expected?: number; tolerance?: number } = {};
      for (const key of ["min", "max", "expected"] as const) {
        if (v[key] !== undefined) {
          if (typeof v[key] !== "number" || !Number.isFinite(v[key])) fail(`numericRanges.${k}.${key} must be a finite number`);
          rr[key] = v[key] as number;
        }
      }
      if (v.tolerance !== undefined) rr.tolerance = nonNegNumber(v.tolerance, `numericRanges.${k}.tolerance`);
      if (rr.min !== undefined && rr.max !== undefined && rr.min > rr.max) fail(`numericRanges.${k} min > max`);
      ranges[k] = rr;
    }
    if (Object.keys(ranges).length > 100) fail("too many numericRanges");
    json.numericRanges = ranges;
  }
  if (schemaRaw !== undefined) json.schema = validateSchemaDef(schemaRaw);
  const contentRaw = isObj(r.content) ? r.content : {};
  const content: NonNullable<CanonicalAcceptanceCriteria["content"]> = {};
  const minLen = contentRaw.minLength ?? r.minLength;
  const maxLen = contentRaw.maxLength ?? r.maxLength;
  if (minLen !== undefined) { if (!Number.isInteger(minLen) || (minLen as number) < 0) fail("content.minLength invalid"); content.minLength = minLen as number; }
  if (maxLen !== undefined) { if (!Number.isInteger(maxLen) || (maxLen as number) < 0 || (maxLen as number) > entry.maxResponseBytes) fail(`content.maxLength must be 0..${entry.maxResponseBytes}`); content.maxLength = maxLen as number; }
  if (content.minLength !== undefined && content.maxLength !== undefined && content.minLength > content.maxLength) fail("content.minLength > maxLength");
  const latencyRaw = isObj(r.latency) ? r.latency : {};
  const maxMs = latencyRaw.maxMs ?? r.maxLatencyMs;
  const latency: NonNullable<CanonicalAcceptanceCriteria["latency"]> = {};
  if (maxMs !== undefined) { if (typeof maxMs !== "number" || !Number.isFinite(maxMs) || maxMs <= 0 || maxMs > 3_600_000) fail("latency.maxMs must be 0..3600000"); latency.maxMs = maxMs; }
  const assertionsRaw = r.assertions;
  const assertions: Assertion[] = [];
  if (assertionsRaw !== undefined) {
    if (!Array.isArray(assertionsRaw) || assertionsRaw.length > 50) fail("assertions must be an array of at most 50");
    const ops: AssertionOp[] = ["exists", "equals", "not_equals", "gte", "lte", "in", "contains", "length_gte", "length_lte"];
    for (const a of assertionsRaw) {
      if (!isObj(a) || typeof a.path !== "string" || !a.path || a.path.length > 300 || typeof a.op !== "string" || !ops.includes(a.op as AssertionOp)) fail("assertion invalid");
      if (["equals", "not_equals", "gte", "lte", "in", "contains", "length_gte", "length_lte"].includes(a.op as string) && a.value === undefined) fail("assertion value required");
      assertions.push({ path: a.path as string, op: a.op as AssertionOp, value: a.value });
    }
  }
  // Workload-specific deterministic defaults for the registered validators.
  if (validatorId === "weather-json-v1") {
    json.required = json.required ?? true;
    if (!json.requiredFields && !json.schema) json.requiredFields = ["temperature", "unit"];
    if (!json.fieldTypes && !json.schema) json.fieldTypes = { temperature: "number", unit: "string" };
    if (!json.numericRanges && !json.schema) json.numericRanges = { temperature: { min: -100, max: 150 } };
    if (assertions.length === 0 && !json.schema && !json.expectedValues) assertions.push({ path: "unit", op: "in", value: ["C", "F"] });
  } else if (validatorId === "summary-v1") {
    json.required = json.required ?? true;
    if (!json.requiredFields && !json.schema) json.requiredFields = ["summary"];
    if (!json.fieldTypes && !json.schema) json.fieldTypes = { summary: "string" };
    if (!content.minLength && !json.schema) content.minLength = 1;
  } else if (validatorId === "extraction-fields-v1") {
    json.required = true;
    if (!json.requiredFields && !json.schema) fail("extraction-fields-v1 requires json.requiredFields or json.schema");
  } else if (entry.media === "json") {
    json.required = true;
  }
  if (entry.media === "json" && !out.http?.contentTypes) out.http = { ...out.http, contentTypes: ["application/json"] };
  if (Object.keys(json).length) out.json = json;
  if (Object.keys(content).length) out.content = content;
  if (Object.keys(latency).length) out.latency = latency;
  if (assertions.length) out.assertions = assertions;
  return out;
}

export interface ResponseMaterial {
  status?: number;
  contentType?: string;
  bodyText?: string;
  bodyBase64?: string;
  latencyMs?: number;
  requestStartedAt?: string;
  responseReceivedAt?: string;
  requestDigest?: string;
  responseDigest?: string;
}

export interface ValidationFailure { code: string; field?: string; message: string }
export interface ValidationResult {
  passed: boolean;
  validatorId: string;
  validatorVersion: string;
  criteriaVersion: number;
  requestDigest: string;
  responseDigest: string;
  responseStatus: number | null;
  responseContentType: string | null;
  responseSize: number;
  latencyMs: number | null;
  failures: ValidationFailure[];
  checks: Record<string, unknown>;
  excerpt: string | null;
  excerptTruncated: boolean;
}

const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

/** Deterministic binding digest for an execution attempt (server recomputes). */
export function requestBindingDigest(params: Record<string, unknown>): string {
  return sha256(stableStringify(params));
}

function getPath(root: unknown, path: string): unknown {
  let cur: unknown = root;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9][0-9]*)$/.test(part)) return undefined;
      cur = cur[Number(part)];
    } else if (typeof cur === "object") {
      if (!Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
      cur = (cur as Record<string, unknown>)[part];
    } else return undefined;
  }
  return cur;
}

function matchMedia(actual: string | null, allowed: string[]): boolean {
  if (!actual) return false;
  const base = actual.split(";")[0].trim().toLowerCase();
  for (const raw of allowed) {
    const a = raw.split(";")[0].trim().toLowerCase();
    if (a === "*/*" || a === base) return true;
    if (a.endsWith("/*") && base.startsWith(a.slice(0, -1))) return true;
    if (a.startsWith("application/*+") && base.startsWith("application/") && base.endsWith(a.slice("application/*".length))) return true;
    if (a.endsWith("+json") && base.endsWith("+json") && base.split("+")[0] === a.split("+")[0]) return true;
  }
  return false;
}

function typeOfValue(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}
function matchesJsonType(v: unknown, t: FieldType): boolean {
  if (t === "integer") return typeof v === "number" && Number.isInteger(v);
  if (t === "number") return typeof v === "number" && Number.isFinite(v);
  if (t === "object") return isObj(v);
  if (t === "array") return Array.isArray(v);
  return typeof v === t;
}

function applySchema(value: unknown, schema: JsonSchemaSubset, path: string, failures: ValidationFailure[]): void {
  if (failures.length >= MAX_FAILURES) return;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesJsonType(value, t))) {
      failures.push({ code: "SCHEMA_TYPE", field: path || "$", message: `expected ${types.join("|")}, got ${typeOfValue(value)}` });
      return;
    }
  }
  if (schema.enum !== undefined && !schema.enum.some((e) => e === value)) failures.push({ code: "SCHEMA_ENUM", field: path || "$", message: "value not in enum" });
  if (schema.const !== undefined && schema.const !== value) failures.push({ code: "SCHEMA_CONST", field: path || "$", message: "value does not equal const" });
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) failures.push({ code: "SCHEMA_MIN_LENGTH", field: path || "$", message: `string shorter than ${schema.minLength}` });
    if (schema.maxLength !== undefined && value.length > schema.maxLength) failures.push({ code: "SCHEMA_MAX_LENGTH", field: path || "$", message: `string longer than ${schema.maxLength}` });
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) failures.push({ code: "SCHEMA_MINIMUM", field: path || "$", message: `number below ${schema.minimum}` });
    if (schema.maximum !== undefined && value > schema.maximum) failures.push({ code: "SCHEMA_MAXIMUM", field: path || "$", message: `number above ${schema.maximum}` });
  }
  if (isObj(value)) {
    if (schema.required) for (const key of schema.required) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) failures.push({ code: "REQUIRED_FIELD_MISSING", field: path ? `${path}.${key}` : key, message: "required field missing" });
    }
    const props = schema.properties ?? {};
    for (const [key, sub] of Object.entries(props)) {
      if (Object.prototype.hasOwnProperty.call(value, key)) applySchema(value[key], sub, path ? `${path}.${key}` : key, failures);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) if (!(key in props)) failures.push({ code: "SCHEMA_ADDITIONAL_PROPERTY", field: path ? `${path}.${key}` : key, message: "additional property not allowed" });
    }
  }
  if (Array.isArray(value) && schema.items) {
    const limit = Math.min(value.length, 200);
    for (let i = 0; i < limit; i++) applySchema(value[i], schema.items, `${path}[${i}]`, failures);
  }
}

/** Redact common sensitive patterns from the bounded evidence excerpt. */
export function redactExcerpt(text: string, maxChars = EXCERPT_MAX_CHARS): { excerpt: string; truncated: boolean } {
  let s = text.slice(0, maxChars * 2);
  s = s.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]");
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]");
  s = s.replace(/("(?:token|secret|password|passwd|api[_-]?key|private[_-]?key|authorization|access[_-]?token|refresh[_-]?token|seed|mnemonic)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"');
  s = s.replace(/\b(S[A-Z2-7]{55})\b/g, "[REDACTED_STELLAR_SECRET]");
  s = s.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]");
  const truncated = s.length > maxChars || text.length > maxChars * 2;
  return { excerpt: s.slice(0, maxChars), truncated };
}

/**
 * Execute the frozen acceptance criteria against bounded response material.
 * Deterministic: identical criteria + material + binding digest => identical
 * passed/failures (no clock, randomness or network inside).
 */
export function validateResponse(criteriaInput: unknown, materialInput: unknown, expectedRequestDigest: string): ValidationResult {
  const criteria = normalizeCriteria(criteriaInput);
  const entry = VALIDATOR_REGISTRY[criteria.validatorId];
  const failures: ValidationFailure[] = [];
  const add = (code: string, message: string, field?: string) => { if (failures.length < MAX_FAILURES) failures.push({ code, message, ...(field ? { field } : {}) }); };
  const mat: ResponseMaterial = isObj(materialInput) ? (materialInput as ResponseMaterial) : {};
  if (!isObj(materialInput)) add("MALFORMED_MATERIAL", "material must be an object");
  if (typeof mat.requestDigest === "string" && mat.requestDigest !== expectedRequestDigest) {
    add("REQUEST_BINDING_MISMATCH", "material requestDigest does not match this order/attempt/supplier binding");
  }
  let bodyBytes: Buffer | null = null;
  let tooLarge = false;
  if (typeof mat.bodyText === "string") {
    // Quick upper-bound check before allocating/decoding.
    if (Buffer.byteLength(mat.bodyText, "utf8") > entry.maxResponseBytes) { tooLarge = true; bodyBytes = Buffer.from(mat.bodyText.slice(0, 1), "utf8"); }
    else bodyBytes = Buffer.from(mat.bodyText, "utf8");
    if (tooLarge) bodyBytes = null;
  } else if (typeof mat.bodyBase64 === "string") {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(mat.bodyBase64) || mat.bodyBase64.length > Math.ceil(HARD_MAX_RESPONSE_BYTES * 4 / 3) + 8) {
      if (mat.bodyBase64.length > Math.ceil(entry.maxResponseBytes * 4 / 3) + 8) tooLarge = true;
      else add("INVALID_BASE64", "material.bodyBase64 is not valid bounded base64");
      bodyBytes = null;
    } else {
      bodyBytes = Buffer.from(mat.bodyBase64, "base64");
      if (bodyBytes.byteLength > entry.maxResponseBytes) tooLarge = true;
    }
  } else {
    add("MISSING_RESPONSE_BODY", "material requires bodyText or bodyBase64");
  }
  let responseSize = 0;
  let responseDigest = "";
  let text = "";
  if (bodyBytes) {
    responseSize = bodyBytes.byteLength;
    responseDigest = sha256(bodyBytes);
    text = bodyBytes.toString("utf8");
    if (tooLarge || responseSize > HARD_MAX_RESPONSE_BYTES) add("RESPONSE_TOO_LARGE", `response exceeds ${entry.maxResponseBytes} byte bound`);
    if (typeof mat.responseDigest === "string" && /^[0-9a-f]{64}$/i.test(mat.responseDigest) && mat.responseDigest.toLowerCase() !== responseDigest) {
      add("RESPONSE_DIGEST_MISMATCH", "material responseDigest does not match the supplied body");
    }
    if (text.includes("\u0000")) add("BINARY_RESPONSE", "response contains NUL bytes");
  } else if (tooLarge) {
    responseSize = typeof mat.bodyText === "string" ? Buffer.byteLength(mat.bodyText, "utf8") : Math.floor((mat.bodyBase64?.length ?? 0) * 0.75);
    add("RESPONSE_TOO_LARGE", `response exceeds ${entry.maxResponseBytes} byte bound`);
  }
  const status = typeof mat.status === "number" && Number.isInteger(mat.status) && mat.status >= 100 && mat.status <= 599 ? mat.status : null;
  if (status === null) add("MISSING_OR_INVALID_STATUS", "material.status must be an HTTP status integer");
  else {
    const expectedStatuses = criteria.http?.statuses ?? null;
    if (expectedStatuses ? !expectedStatuses.includes(status) : status < 200 || status >= 300) add("HTTP_STATUS", `unexpected HTTP status ${status}`);
  }
  const contentType = typeof mat.contentType === "string" && mat.contentType.length <= 200 ? mat.contentType : null;
  if (criteria.http?.contentTypes && !matchMedia(contentType, criteria.http.contentTypes)) add("CONTENT_TYPE", `content type ${contentType ?? "missing"} not in allowed list`);

  let latencyMs: number | null = null;
  if (typeof mat.requestStartedAt === "string" && typeof mat.responseReceivedAt === "string") {
    const a = Date.parse(mat.requestStartedAt), b = Date.parse(mat.responseReceivedAt);
    if (!Number.isFinite(a) || !Number.isFinite(b)) add("INVALID_TIMESTAMPS", "requestStartedAt/responseReceivedAt must be ISO timestamps");
    else {
      const diff = b - a;
      if (diff < 0 || diff > 86_400_000) add("INVALID_LATENCY", "responseReceivedAt must be at or after requestStartedAt within 24h");
      else latencyMs = diff;
    }
  } else if (typeof mat.latencyMs === "number" && Number.isFinite(mat.latencyMs) && mat.latencyMs >= 0 && mat.latencyMs <= 86_400_000) {
    latencyMs = Math.round(mat.latencyMs);
  }
  if (criteria.latency?.maxMs !== undefined) {
    if (latencyMs === null) add("MISSING_LATENCY", "latency is required by acceptance criteria");
    else if (latencyMs > criteria.latency.maxMs) add("LATENCY_EXCEEDED", `latency ${latencyMs}ms exceeds ${criteria.latency.maxMs}ms`);
  }

  let parsed: unknown = undefined;
  let jsonParsed = false;
  const needsJson = entry.media === "json" || criteria.json?.required === true || criteria.json?.schema !== undefined;
  if (bodyBytes && !failures.some((f) => f.code === "RESPONSE_TOO_LARGE" || f.code === "INVALID_BASE64")) {
    if (criteria.content?.minLength !== undefined && text.length < criteria.content.minLength) add("CONTENT_TOO_SHORT", `content length ${text.length} < ${criteria.content.minLength}`);
    if (criteria.content?.maxLength !== undefined && text.length > criteria.content.maxLength) add("CONTENT_TOO_LONG", `content length ${text.length} > ${criteria.content.maxLength}`);
    if (needsJson) {
      if (!text.trim()) add("JSON_PARSE", "empty response is not valid JSON");
      else {
        try { parsed = JSON.parse(text); jsonParsed = true; }
        catch { add("JSON_PARSE", "response body is not valid JSON"); }
      }
      if (jsonParsed && criteria.validatorId === "weather-json-v1" && !isObj(parsed)) add("JSON_TYPE", "weather response must be a JSON object");
    }
    if (jsonParsed) {
      const j = criteria.json ?? {};
      if (j.schema) applySchema(parsed, j.schema, "$", failures);
      // Deterministic workload-specific view: some extraction suppliers return
      // fields at top level, others wrap them in a `data` object. Each field is
      // resolved from the top-level object first, then from `data` if present.
      const extraction = criteria.validatorId === "extraction-fields-v1" && isObj(parsed) && isObj(parsed.data) ? { top: parsed, data: parsed.data as Record<string, unknown> } : null;
      const readField = (path: string): unknown => {
        if (!extraction) return getPath(parsed, path);
        const top = getPath(extraction.top, path);
        return top !== undefined ? top : getPath(extraction.data, path);
      };
      for (const field of j.requiredFields ?? []) {
        const v = readField(field);
        if (v === undefined || v === null) add("REQUIRED_FIELD_MISSING", `required field "${field}" missing`, field);
      }
      for (const [field, expectedType] of Object.entries(j.fieldTypes ?? {})) {
        const v = readField(field);
        if (v !== undefined && v !== null && !matchesJsonType(v, expectedType)) add("FIELD_TYPE", `field "${field}" expected ${expectedType}, got ${typeOfValue(v)}`, field);
      }
      for (const [field, expected] of Object.entries(j.expectedValues ?? {})) {
        const v = readField(field);
        if (v !== expected) add("EXPECTED_VALUE", `field "${field}" expected ${JSON.stringify(expected)}, got ${JSON.stringify(v)}`, field);
      }
      for (const [field, range] of Object.entries(j.numericRanges ?? {})) {
        const v = readField(field);
        if (typeof v !== "number" || !Number.isFinite(v)) { add("NUMERIC_RANGE", `field "${field}" must be a finite number`, field); continue; }
        if (range.min !== undefined && v < range.min) add("NUMERIC_RANGE", `field "${field}" ${v} below minimum ${range.min}`, field);
        if (range.max !== undefined && v > range.max) add("NUMERIC_RANGE", `field "${field}" ${v} above maximum ${range.max}`, field);
        if (range.expected !== undefined) {
          const tol = range.tolerance ?? 0;
          if (Math.abs(v - range.expected) > tol) add("NUMERIC_TOLERANCE", `field "${field}" ${v} outside ${range.expected} ± ${tol}`, field);
        }
      }
    }
    for (const a of criteria.assertions ?? []) {
      const extractionPath = criteria.validatorId === "extraction-fields-v1" && isObj(parsed) && isObj(parsed.data)
        ? (getPath(parsed, a.path) !== undefined ? getPath(parsed, a.path) : getPath(parsed.data, a.path))
        : getPath(parsed, a.path);
      const v = extractionPath;
      const vals = a.value;
      switch (a.op) {
        case "exists": if (v === undefined || v === null) add("ASSERTION_EXISTS", `assertion failed: "${a.path}" must exist`, a.path); break;
        case "equals": if (v !== vals) add("ASSERTION_EQUALS", `assertion failed: "${a.path}" must equal ${JSON.stringify(vals)}`, a.path); break;
        case "not_equals": if (v === vals) add("ASSERTION_NOT_EQUALS", `assertion failed: "${a.path}" must not equal ${JSON.stringify(vals)}`, a.path); break;
        case "gte": if (typeof v !== "number" || typeof vals !== "number" || v < vals) add("ASSERTION_GTE", `assertion failed: "${a.path}" >= ${String(vals)}`, a.path); break;
        case "lte": if (typeof v !== "number" || typeof vals !== "number" || v > vals) add("ASSERTION_LTE", `assertion failed: "${a.path}" <= ${String(vals)}`, a.path); break;
        case "in": if (!Array.isArray(vals) || !vals.includes(v as never)) add("ASSERTION_IN", `assertion failed: "${a.path}" must be one of ${JSON.stringify(vals)}`, a.path); break;
        case "contains": if (typeof v !== "string" || typeof vals !== "string" || !v.includes(vals)) add("ASSERTION_CONTAINS", `assertion failed: "${a.path}" must contain ${JSON.stringify(vals)}`, a.path); break;
        case "length_gte": if ((typeof v !== "string" && !Array.isArray(v)) || typeof vals !== "number" || v.length < vals) add("ASSERTION_LENGTH_GTE", `assertion failed: length("${a.path}") >= ${String(vals)}`, a.path); break;
        case "length_lte": if ((typeof v !== "string" && !Array.isArray(v)) || typeof vals !== "number" || v.length > vals) add("ASSERTION_LENGTH_LTE", `assertion failed: length("${a.path}") <= ${String(vals)}`, a.path); break;
      }
    }
  }
  const redacted = text ? redactExcerpt(text) : { excerpt: null as string | null, truncated: false };
  const checks: Record<string, unknown> = {
    validatorId: criteria.validatorId,
    validatorVersion: entry.version,
    criteriaVersion: criteria.criteriaVersion,
    expectedRequestDigest,
    httpStatus: status,
    contentType,
    responseSize,
    responseDigest: responseDigest || null,
    latencyMs,
    jsonParsed,
    failureCodes: failures.map((f) => f.code),
  };
  return {
    passed: failures.length === 0,
    validatorId: criteria.validatorId,
    validatorVersion: entry.version,
    criteriaVersion: criteria.criteriaVersion,
    requestDigest: expectedRequestDigest,
    responseDigest,
    responseStatus: status,
    responseContentType: contentType,
    responseSize,
    latencyMs,
    failures: failures.slice(0, MAX_FAILURES),
    checks,
    excerpt: redacted.excerpt,
    excerptTruncated: redacted.truncated,
  };
}
