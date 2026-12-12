const { Client } = require("pg");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { join, dirname } = require("node:path");
const { inspect, connection, diagnostic, problem } = require("./database.cjs");

const info = { stage: "configuration", started: Date.now() };

function prismaUrl(client) {
  const url = new URL(process.env.DATABASE_URL || "postgresql://localhost");
  if (!process.env.DATABASE_URL) {
    url.hostname = client.host;
    url.port = String(client.port);
    url.username = encodeURIComponent(client.user);
    url.password = encodeURIComponent(client.password || "");
    url.pathname = "/" + encodeURIComponent(client.database);
  }
  // CLI и pg должны работать в одной схеме, включая изолированные схемы тестов.
  url.searchParams.set("schema", info.schema);
  return url.href;
}

async function deploy() {
  const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");
  const client = new Client({ ...connection(), connectionTimeoutMillis: 10000 });
  info.stage = "connect";
  await client.connect();
  try {
    info.stage = "migration-lock";
    await client.query("SET lock_timeout = '60s'");
    await client.query("SELECT pg_advisory_lock(hashtext(current_database()), hashtext(current_schema() || '/vip-boat'))");
    const { hasCore, applied } = await inspect(client, info);
    const env = { ...process.env, DATABASE_URL: prismaUrl(client), PRISMA_HIDE_UPDATE_MESSAGE: "true" };
    async function run(...args) {
      info.stage = "prisma";
      info.migration = args.at(-1);
      console.log("VIP Boat storage", JSON.stringify(diagnostic(info)));
      try {
        await promisify(execFile)(process.execPath, [cli, "migrate", ...args], { env, windowsHide: true, timeout: 120000 });
      } catch (error) {
        const failure = problem("DB_MIGRATE");
        const code = error.stderr?.match(/\bP[0-9]{4}\b/)?.[0];
        if (code) failure.code = code;
        info.sqlState = error.stderr?.match(/Database error code:\s*([A-Z0-9]{5})\b/)?.[1];
        const migration = error.stderr?.match(/Migration name:\s*([a-zA-Z0-9_-]+)/)?.[1];
        if (migration) info.migration = migration;
        throw failure;
      }
    }
    // До Prisma в базе уже были основные таблицы. Повторно создавать их нельзя.
    if (hasCore && !applied.has("0001_core")) await run("resolve", "--applied", "0001_core");
    if (info.version === 6 && !applied.has("0002_catalog_chat")) await run("resolve", "--applied", "0002_catalog_chat");
    await run("deploy");
    info.stage = "deployed";
    console.log("VIP Boat storage", JSON.stringify(diagnostic(info)));
  } finally { await client.end(); }
}
deploy().catch(error => {
  console.error("VIP Boat migration failed", JSON.stringify(diagnostic(info, error)));
  process.exitCode = 1;
});
