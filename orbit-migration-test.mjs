// Additive migration 003 acceptance test on PGlite.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { importArchive } from "./postgres.mjs";

const read = (p) => readFileSync(p, "utf8");
const evidence = JSON.parse(read("public/evidence.json"));
const external = JSON.parse(read("public/external.json"));

test("003 is additive, idempotent, leaves legacy evidence untouched and seeds no fake procurement rows", async () => {
  const db = new PGlite();
  try {
    await db.exec(read("migrations/001.sql"));
    await db.exec(read("migrations/002.sql"));
    for (let n = 0; n < 2; n++) await importArchive(db, evidence, external);
    await db.exec(read("migrations/003.sql"));
    await db.exec(read("migrations/003.sql")); // idempotent replay
    for (const [table, count] of [["traces", 15], ["allocations", 10], ["history", 15], ["external", 1]])
      assert.equal((await db.query("select * from orbit." + table)).rows.length, count, table);
    const tables = (await db.query(
      "select tablename from pg_tables where schemaname='orbit' and tablename like 'procurement_%' order by tablename",
    )).rows.map((r) => r.tablename);
    assert.deepEqual(tables, [
      "procurement_actors", "procurement_approvals", "procurement_attempts", "procurement_audit",
      "procurement_budgets", "procurement_offers", "procurement_orders", "procurement_outcomes",
      "procurement_performance", "procurement_requisitions", "procurement_savings",
    ]);
    for (const t of tables) {
      assert.equal((await db.query("select count(*)::int as n from orbit." + t)).rows[0].n, 0, `migration must not seed ${t}`);
      assert.equal((await db.query("select relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='orbit' and c.relname=$1", [t])).rows[0].relrowsecurity, true, `RLS enabled for ${t}`);
    }
    // Constraints: negative price rejected; budget invariant enforced.
    await assert.rejects(() => db.query("insert into orbit.procurement_offers(id,supplier_id,supplier_name,origin,capability_id,acceptance_validator_id,method,route,price_micro,network,protocol,source) values('x','s','s','o','c','v','GET','/r',0,'n','p','t')"));
    await db.query("insert into orbit.procurement_budgets(org_id,day,limit_micro,reserved_micro) values('org','2026-12-25',1000,600)");
    await assert.rejects(() => db.query("update orbit.procurement_budgets set reserved_micro=reserved_micro+500 where org_id='org'"));
    await assert.rejects(() => db.query("insert into orbit.procurement_requisitions(id,org_id,created_by,capability_id,task_spec,acceptance_criteria,budget_micro,max_attempts,policy,status) values(gen_random_uuid(),'org','a','c','{}','{}',100,0,'{}','draft')"));
    // Legacy evidence still re-imports cleanly after 003.
    await importArchive(db, evidence, external);
    assert.equal((await db.query("select count(*)::int as n from orbit.allocations")).rows[0].n, 10);
  } finally {
    await db.close();
  }
});
