import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { Store } from "./core.ts";
import { verify } from "./verify.ts";
const token = process.env.ORBIT_TOKEN;

const store = new Store(process.env.ORBIT_DB ?? "orbit.sqlite");
if (token) store.register("local", token);
const limits = new Map<string, number>();
setInterval(() => limits.clear(), 60000).unref();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const send = (code: number, value: unknown) => {
    res.statusCode = code;
    res.end(JSON.stringify(value));
  };
  try {
    if (
      !["127.0.0.1:4318", "localhost:4318"].includes(req.headers.host ?? "")
    ) {
      send(403, { error: "local requests only" });
      return;
    }
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (req.method === "GET" && path === "/") {
      res.setHeader("Content-Type", "text/html;charset=utf-8");
      res.end(readFileSync("index.html"));
      return;
    }
    if (req.method === "GET" && path === "/external.json") {
      res.end(readFileSync("public/external.json"));
      return;
    }
    const header = req.headers.authorization ?? "";
    const source = header.startsWith("Bearer ")
      ? store.authenticate(header.slice(7))
      : undefined;
    if (req.method === "GET" && path === "/api/v1/public") {
      res.end(readFileSync("public/evidence.json"));
      return;
    }
    if (!source) {
      send(401, { error: "unauthorized" });
      return;
    }
    if (req.method === "GET" && path === "/api/v1/traces") {
      const rows = store.db
        .prepare(
          "SELECT trace FROM events WHERE source=? GROUP BY trace ORDER BY max(rowid) DESC LIMIT 200",
        )
        .all(source);
      send(
        200,
        rows.map((r) => store.inspect(source, String(r.trace))),
      );
      return;
    }
    if (req.method !== "POST" || path !== "/api/v1/events") {
      send(404, { error: "unknown route" });
      return;
    }
    const n = (limits.get(source) ?? 0) + 1;
    limits.set(source, n);
    if (n > 300) {
      send(429, { error: "rate limit" });
      return;
    }
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 8192) {
        send(413, { error: "event too large" });
        return;
      }
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString());
    const added = store.add(source, data);
    if (added && data.observation.kind === "receipt") {
      try {
        await verify(store, data.observation.transaction);
      } catch {
        console.error("RPC verification unavailable for recorded receipt");
      }
    }
    send(added ? 201 : 200, { added });
  } catch (e) {
    send(e instanceof Error && e.message === "conflict" ? 409 : 400, {
      error: "invalid or conflicting event",
    });
  }
}).listen(4318, "127.0.0.1", () =>
  console.log("OrbitLens listening at http://127.0.0.1:4318"),
);
