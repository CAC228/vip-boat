const { Client } = require("pg");

async function check() {
  if (!process.env.DATABASE_URL && !process.env.PGHOST) throw new Error("Missing database configuration");
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT has_schema_privilege(current_schema(), 'USAGE')
      AND has_schema_privilege(current_schema(), 'CREATE') AS ready`);
    if (!rows[0].ready) throw new Error("Missing schema permissions");
    console.log("VIP Boat PostgreSQL is ready.");
  } finally { await client.end(); }
}
check().catch(error => {
  console.error("VIP Boat requires PostgreSQL connectivity and schema permissions.", error.code || "");
  process.exitCode = 1;
});
