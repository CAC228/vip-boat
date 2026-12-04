import pg from "pg";
import { randomUUID } from "node:crypto";

export async function testDatabase() {
  const base = process.env.VIP_BOAT_TEST_DATABASE_URL;
  if (!base) throw new Error("Set VIP_BOAT_TEST_DATABASE_URL to a dedicated PostgreSQL test database.");
  const name = "vip_boat_test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try { await admin.query("CREATE SCHEMA " + name); }
  catch (error) { await admin.end(); throw error; }
  const url = new URL(base);
  url.searchParams.set("options", [url.searchParams.get("options"), "-c search_path=" + name].filter(Boolean).join(" "));
  const pool = new pg.Pool({ connectionString: url.href });
  return {
    url: url.href, pool,
    async close() {
      try { await pool.end(); await admin.query("DROP SCHEMA " + name + " CASCADE"); }
      finally { await admin.end(); }
    },
  };
}
