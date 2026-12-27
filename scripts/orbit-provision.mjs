// Provision an Orbit procurement actor (organization, role, hashed bearer token).
// Usage: DATABASE_URL=... ORBIT_PROCUREMENT_ORG=org ORBIT_PROCUREMENT_ACTOR=agent-1 \
//        ORBIT_PROCUREMENT_ROLE=requester ORBIT_PROCUREMENT_TOKEN=<secret> node scripts/orbit-provision.mjs
import pg from "pg";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const ssl = process.env.ORBIT_CA_BASE64
  ? { ca: Buffer.from(process.env.ORBIT_CA_BASE64, "base64").toString(), rejectUnauthorized: true }
  : undefined;
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const org = process.env.ORBIT_PROCUREMENT_ORG || "org-default";
const actorName = process.env.ORBIT_PROCUREMENT_ACTOR || "agent";
const role = process.env.ORBIT_PROCUREMENT_ROLE || "requester";
const token = process.env.ORBIT_PROCUREMENT_TOKEN;
const id = process.env.ORBIT_PROCUREMENT_ACTOR_ID || `actor_${actorName.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 40)}`;
if (!token || token.length < 24) throw Error("ORBIT_PROCUREMENT_TOKEN required (>=24 chars)");
if (!["requester", "approver", "admin"].includes(role)) throw Error("role must be requester|approver|admin");
const digest = createHash("sha256").update(token).digest("hex");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });
await db.connect();
try {
  await db.query(readFileSync("migrations/003.sql", "utf8"));
  await db.query(readFileSync("migrations/004.sql", "utf8"));
  await db.query(readFileSync("migrations/005.sql", "utf8"));
  await db.query(
    `INSERT INTO orbit.procurement_actors(id,org_id,actor,role,digest,active) VALUES($1,$2,$3,$4,$5,true)
     ON CONFLICT (id) DO UPDATE SET org_id=EXCLUDED.org_id, actor=EXCLUDED.actor, role=EXCLUDED.role, digest=EXCLUDED.digest, active=true`,
    [id, org, actorName, role, digest],
  );
  console.log(JSON.stringify({ provisioned: true, id, org, actor: actorName, role }));
} finally {
  await db.end();
}
