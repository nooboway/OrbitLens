import pg from "pg";
import archive from "../../../../public/evidence.json";
import { digest, transaction, refresh, put, pairedBuyer, storeResponse } from "../../../../postgres.mjs";
import { retrieve } from "../../../../verify.ts";
import { event,merchantEvent } from "../../../../schema.ts";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const ssl = process.env.ORBIT_CA_BASE64
  ? {
      ca: Buffer.from(process.env.ORBIT_CA_BASE64, "base64").toString(),
      rejectUnauthorized: true,
    }
  : undefined;
const pool = process.env.DATABASE_URL
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl,
      max: 3,
      connectionTimeoutMillis: 5000,
    })
  : null;
const HEALTH_TIMEOUT_MS = 4500;
const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  Pragma: "no-cache",
};
function send(value: unknown, status = 200) {
  return Response.json(value, { status, headers: NO_STORE });
}
async function databaseHealthy() {
  if (!process.env.DATABASE_URL) return false;
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl,
    connectionTimeoutMillis: HEALTH_TIMEOUT_MS,
    query_timeout: HEALTH_TIMEOUT_MS,
    statement_timeout: HEALTH_TIMEOUT_MS,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("health timeout")),
      HEALTH_TIMEOUT_MS,
    );
    timer.unref?.();
  });
  try {
    await Promise.race([client.connect(), timeout]);
    await Promise.race([
      client.query("SELECT 1 FROM orbit.sources LIMIT 1"),
      timeout,
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
    await client.end().catch(() => undefined);
  }
}
async function handle(req: Request) {
  const url = new URL(req.url);
  const [route, id, extra] = url.pathname.split("/").slice(3);
  if (extra) return send({ error: "unknown route" }, 404);
  if (req.method === "GET" && route === "public") return send(archive);
  if (route === "health") {
    if (!pool)
      return send({ mode: "archive", database: "not-configured" });
    return (await databaseHealthy())
      ? send({ status: "ok", mode: "postgres", database: "connected" })
      : send(
          { status: "error", mode: "postgres", database: "unavailable" },
          503,
        );
  }
  if (!pool) return send({ error: "collector unavailable" }, 503);
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer "))
    return send({ error: "authentication required" }, 401);
  const db = await pool.connect();
  try {
    const minute = Math.floor(Date.now() / 60000);
    const result = await db.query(
      "UPDATE orbit.sources SET hits=CASE WHEN minute=$1 THEN hits+1 ELSE 1 END,minute=$1 WHERE digest=$2 RETURNING name,hits",
      [minute, digest(auth.slice(7))],
    );
    const user = result.rows[0];
    if (!user) return send({ error: "invalid credential" }, 401);
    if (user.hits > 300) return send({ error: "rate limit" }, 429);
    const source = user.name;
    const seller=source.startsWith("private-seller-");
    const buyer=pairedBuyer(source);
    if((seller && (!buyer || route!=="merchant" || req.method!=="POST")) || (!seller&&route==="merchant"))return send({error:"role not permitted"},403)
    if (req.method === "POST" && (route==="events"||route==="merchant") && !id) {
      const reader = req.body?.getReader();
      let raw = "";
      if (!reader) return send({ error: "body required" }, 400);
      let size = 0;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 8192) return send({ error: "too large" }, 413);
        raw += Buffer.from(chunk.value).toString("latin1");
      }
      const body=JSON.parse(Buffer.from(raw,"latin1").toString())
      if(seller){
        const report=merchantEvent.safeParse(body)
        if(!report.success)return send({error:"invalid observation"},400)
        const added=await transaction(db,()=>storeResponse(db,source,buyer,report.data))
        return send({added},added?201:200)
      }
      const parsed = event.safeParse(body);
      if (!parsed.success) return send({ error: "invalid event" }, 400);
      const e = parsed.data;
      const added = await transaction(db, async () => {
        const fresh = await put(db, source, e);
        if (fresh) await refresh(db, source, e.trace);
        return fresh;
      });
      if (e.observation.kind === "receipt" && added)
        await reconcile(e.trace, e.observation.transaction).catch(
          () => undefined,
        );
      return send({ added, trace: e.trace }, added ? 201 : 200);
    }
    async function reconcile(trace: string, hash: string) {
      const evidence = await retrieve(hash);
      if (!evidence) return false;
      await transaction(db, async () => {
        await db.query(
          "INSERT INTO orbit.ledger VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [hash, JSON.stringify(evidence), new Date().toISOString()],
        );
        await refresh(db, source, trace);
      });
      return true;
    }
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      const row = (
        await db.query(
          "SELECT snapshot FROM orbit.traces WHERE source=$1 AND id::text=$2",
          [source, id],
        )
      ).rows[0]?.snapshot;
      if (!row) return send({ error: "missing trace" }, 404);
      if (req.method === "POST" && route === "reconcile") {
        const receipt = row.events.find(
          (e: { observation: { kind: string } }) =>
            e.observation.kind === "receipt",
        );
        return send({
          retrieved: receipt
            ? await reconcile(id, receipt.observation.transaction)
            : false,
        });
      }
      if (
        req.method === "GET" &&
        ["traces", "payments", "evidence"].includes(route)
      )
        return send(route === "evidence" ? (row.evidence ?? null) : row);
    }
    if (req.method === "GET" && !id) {
      if (route === "analytics")
        return send(
          (
            await db.query(
              "SELECT snapshot->'integrity' AS integrity,count(*)::int AS attempts FROM orbit.traces WHERE source=$1 GROUP BY 1",
              [source],
            )
          ).rows,
        );
      if (["payments", "traces"].includes(route)) {
        const page = Number(url.searchParams.get("page") ?? 0);
        if (!Number.isInteger(page) || page < 0 || page > 10000)
          return send({ error: "invalid page" }, 400);
        return send(
          (
            await db.query(
              "SELECT snapshot FROM orbit.traces WHERE source=$1 AND ($2='traces' OR snapshot->'allocation' <> 'null'::jsonb) ORDER BY id LIMIT 50 OFFSET $3",
              [source, route, page * 50],
            )
          ).rows.map((r) => r.snapshot),
        );
      }
    }
    return send({ error: "unknown route" }, 404);
  } catch (e) {
    return e instanceof SyntaxError
      ? send({ error: "invalid JSON" }, 400)
      : e instanceof Error && e.message === "conflict"
        ? send({ error: "conflicting event" }, 409)
        : send({ error: "collector unavailable" }, 503);
  } finally {
    db.release();
  }
}
export const GET = handle;
export const POST = handle;
