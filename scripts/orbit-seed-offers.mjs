// Seed operator-controlled procurement offers into the isolated database.
// Only operators seed offers; migrations never insert fictional/live-looking data.
// Usage: DATABASE_URL=... node scripts/orbit-seed-offers.mjs offers.json
import pg from "pg";
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) throw Error("offers JSON file argument required");
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const offers = JSON.parse(readFileSync(file, "utf8"));
if (!Array.isArray(offers)) throw Error("offers file must be a JSON array");
const ssl = process.env.ORBIT_CA_BASE64
  ? { ca: Buffer.from(process.env.ORBIT_CA_BASE64, "base64").toString(), rejectUnauthorized: true }
  : undefined;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl });
await db.connect();
try {
  await db.query(readFileSync("migrations/003.sql", "utf8"));
  await db.query(readFileSync("migrations/004.sql", "utf8"));
  await db.query(readFileSync("migrations/005.sql", "utf8"));
  for (const o of offers) {
    await db.query(
      `INSERT INTO orbit.procurement_offers(id,supplier_id,supplier_name,origin,capability_id,acceptance_validator_id,method,route,description,price_micro,fees_micro,network,protocol,asset,recipient,source,refund_terms,active,metadata)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO UPDATE SET price_micro=EXCLUDED.price_micro, fees_micro=EXCLUDED.fees_micro, active=EXCLUDED.active, metadata=EXCLUDED.metadata, asset=EXCLUDED.asset, recipient=EXCLUDED.recipient, route=EXCLUDED.route`,
      [o.id, o.supplierId, o.supplierName, o.origin, o.capabilityId, o.acceptanceValidatorId, o.method, o.route, o.description ?? null,
       String(o.priceMicros), String(o.feesMicros ?? "0"), o.network, o.protocol, o.asset ?? null, o.recipient ?? null, o.source ?? "orbit-registry",
       o.refundTerms ?? null, o.active !== false, JSON.stringify(o.metadata ?? {})],
    );
  }
  console.log(JSON.stringify({ seeded: offers.length }));
} finally {
  await db.end();
}
