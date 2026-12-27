import { readFileSync } from "node:fs";
import pg from "pg";
import { importArchive, digest } from "./postgres.mjs";
const read = (p) => readFileSync(p, "utf8");
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query(read("migrations/001.sql"));
  await db.query(read("migrations/002.sql"));
  await db.query(read("migrations/003.sql"));
  await db.query(read("migrations/004.sql"));
  await db.query(read("migrations/005.sql"));
  await db.query(read("migrations/006.sql"));
  await importArchive(
    db,
    JSON.parse(read("public/evidence.json")),
    JSON.parse(read("public/external.json")),
  );
  const name = process.env.ORBIT_SOURCE,
    key = process.env.ORBIT_SOURCE_TOKEN;
  if (name || key) {
    if (
      !/^private-[a-z0-9-]{1,32}$/.test(name ?? "") ||
      !key ||
      key.length < 32
    )
      throw Error("Use private- source and 32+ character token");
    await db.query(
      "INSERT INTO orbit.sources(name,digest) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET digest=excluded.digest",
      [name, digest(key)],
    );
  }
} finally {
  await db.end();
}
