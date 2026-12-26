// Bounded, process-local fixed-window rate limiter for procurement endpoints.
// Limitation: in serverless deployments this enforces per warm instance only;
// it is defence-in-depth alongside database row locks/budgets and not a
// distributed quota. Operator can lower limits via env; no paid dependency.
export interface RateLimitRule {
  limit: number;
  windowMs: number;
}
export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds?: number;
  limitedBy?: string;
}
interface Bucket { start: number; count: number }

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxKeys: number;
  constructor(maxKeys = 10_000) { this.maxKeys = maxKeys; }
  check(rules: Array<{ key: string; rule: RateLimitRule }>, now = Date.now()): RateLimitDecision {
    let retry = 0;
    let limitedBy: string | undefined;
    for (const { key, rule } of rules) {
      if (!Number.isFinite(rule.limit) || rule.limit <= 0 || !Number.isFinite(rule.windowMs) || rule.windowMs <= 0) continue;
      const b = this.buckets.get(key);
      if (!b || now - b.start >= rule.windowMs) continue;
      if (b.count >= rule.limit) {
        limitedBy = key;
        retry = Math.max(retry, Math.ceil((b.start + rule.windowMs - now) / 1000));
      }
    }
    if (limitedBy) return { allowed: false, retryAfterSeconds: Math.max(1, retry), limitedBy };
    for (const { key, rule } of rules) {
      if (!Number.isFinite(rule.limit) || rule.limit <= 0 || !Number.isFinite(rule.windowMs) || rule.windowMs <= 0) continue;
      let b = this.buckets.get(key);
      if (!b || now - b.start >= rule.windowMs) {
        if (!b && this.buckets.size >= this.maxKeys) this.prune(now);
        b = { start: now, count: 0 };
        this.buckets.set(key, b);
      }
      b.count++;
    }
    return { allowed: true };
  }
  private prune(now: number) {
    // Remove expired buckets first; if still at cap drop the oldest quarter.
    for (const [k, b] of this.buckets) if (now - b.start > 3_600_000) this.buckets.delete(k);
    if (this.buckets.size < this.maxKeys) return;
    const entries = [...this.buckets.entries()].sort((a, b) => a[1].start - b[1].start);
    for (let i = 0; i < Math.ceil(entries.length / 4); i++) this.buckets.delete(entries[i][0]);
  }
  size() { return this.buckets.size; }
  reset() { this.buckets.clear(); }
}

const num = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
};

export const procurementLimiter = new FixedWindowRateLimiter();

export function rateLimitRulesFor(actor: { id: string; org_id: string }, method: string, resource: string | undefined, action: string | undefined): Array<{ key: string; rule: RateLimitRule }> {
  const general = num(process.env.ORBIT_RL_GENERAL_PER_MIN, 600);
  const sensitive = num(process.env.ORBIT_RL_SENSITIVE_PER_MIN, 300);
  const execute = num(process.env.ORBIT_RL_EXECUTE_PER_MIN, 120);
  const orgGeneral = num(process.env.ORBIT_RL_ORG_PER_MIN, 1200);
  const windowMs = 60_000;
  const isSensitive = method === "POST" && (
    resource === "requisitions" || resource === "orders" || resource === "savings"
  );
  const isExecute = method === "POST" && resource === "orders" && action === "execute";
  const rules: Array<{ key: string; rule: RateLimitRule }> = [
    { key: `actor:${actor.id}:all`, rule: { limit: general, windowMs } },
    { key: `org:${actor.org_id}:all`, rule: { limit: orgGeneral, windowMs } },
  ];
  if (isSensitive) {
    rules.push({ key: `actor:${actor.id}:sensitive`, rule: { limit: sensitive, windowMs } });
    rules.push({ key: `org:${actor.org_id}:sensitive`, rule: { limit: Math.max(sensitive, orgGeneral), windowMs } });
  }
  if (isExecute) rules.push({ key: `actor:${actor.id}:execute`, rule: { limit: execute, windowMs } });
  return rules;
}
