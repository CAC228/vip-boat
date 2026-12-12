const { Client } = require("pg");
const { connection, inspect, diagnostic } = require("./database.cjs");

const info = { stage: "configuration", started: Date.now() };
async function check() {
  const client = new Client({ ...connection(), connectionTimeoutMillis: 10000 });
  info.stage = "connect";
  await client.connect();
  try {
    await inspect(client, info);
    info.stage = "checked";
    console.log("VIP Boat PostgreSQL preflight", JSON.stringify(diagnostic(info)));
  } finally { await client.end(); }
}
check().catch(error => {
  console.error("VIP Boat PostgreSQL preflight failed", JSON.stringify(diagnostic(info, error)));
  process.exitCode = 1;
});
