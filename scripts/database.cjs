// Этот модуль нужен до загрузки Next и Prisma, в том числе при ошибке соединения.
const supported = 6;
const explanations = {
  DB_CONFIG: "Set DATABASE_URL or PGHOST. Use one explicit PostgreSQL schema.",
  DB_SCHEMA: "No active PostgreSQL schema. Check search_path and USAGE permissions.",
  DB_PERMISSIONS: "Check USAGE and CREATE on the application schema and table ownership.",
  DB_NEWER: "VIP Boat schema is newer than this build. Deploy a compatible image. Do not delete migration rows.",
  DB_INCOMPLETE: "Schema and migration history disagree. Verify the selected schema and restore missing objects from a backup.",
  DB_PRISMA: "An unfinished Prisma migration exists. Inspect prisma migrate status before retrying.",
  DB_PENDING: "Required Prisma migrations are missing. Run npm run db:deploy before starting the application.",
  DB_TRANSACTION: "Prisma did not acquire the expected startup transaction. Check the PostgreSQL driver adapter.",
  DB_LEGACY: "Unsupported legacy SQLite data version. Check the original volume.",
  DB_LEGACY_INCOMPLETE: "The legacy SQLite file has no records table. Check the original volume and its WAL file.",
  DB_JSON: "Invalid JSON in the legacy volume. Repair the source file and retry.",
  DB_MIGRATE: "Prisma migration failed. Inspect prisma migrate status and the database logs.",
  '28P01': "PostgreSQL authentication failed. Check the configured application role and password.",
  '3D000': "Database not found. Check the database name.",
  '42501': "Insufficient PostgreSQL privileges. Check schema and object ownership.",
  '42P01': "Missing PostgreSQL table. Check search_path and migration history.",
  '42703': "Missing PostgreSQL column. Check migration history.",
  '23505': "Duplicate data violates a unique constraint. Check the import source.",
  '55P03': "Timed out waiting for a database lock. Check for another deployment.",
  P1000: "Prisma could not authenticate to PostgreSQL. Verify the application credentials.",
  P1001: "Prisma could not reach PostgreSQL. Check the database host and port.",
  P2002: "A duplicate record stopped the import. Check the source and target data before retrying.",
  P2025: "A record changed during the upgrade. Pause concurrent edits and retry.",
  P2028: "The import transaction could not finish. Check database availability and volume size before retrying.",
  P2034: "A concurrent write interrupted the upgrade. Pause concurrent edits and retry.",
  P3005: "Non-empty schema without a recognized VIP Boat baseline. Verify the database and search_path.",
  P3009: "A previous migration failed. Inspect prisma migrate status and the failed migration before retrying.",
  P3018: "A Prisma migration failed. Check the migration name and PostgreSQL error code before retrying.",
  ECONNREFUSED: "PostgreSQL refused the connection. Check host, port and readiness.",
  ENOTFOUND: "Database host could not be resolved.",
  ETIMEDOUT: "PostgreSQL connection timed out. Check network and readiness.",
  EACCES: "Check read and write permissions on the data volume.",
  ENOENT: "A required file is missing. Check the image and the data volume.",
};

function problem(code) {
  return Object.assign(new Error(explanations[code]), { code });
}

function connection() {
  const value = process.env.DATABASE_URL;
  if (!value && !process.env.PGHOST) throw problem("DB_CONFIG");
  if (!value) return {};
  if (!URL.canParse(value)) throw problem("DB_CONFIG");
  const url = new URL(value);
  if (!["postgresql:", "postgres:"].includes(url.protocol)) throw problem("DB_CONFIG");
  const schema = url.searchParams.get("schema");
  if (!schema) return { connectionString: value };
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema) || url.searchParams.get("options")?.includes("search_path")) {
    throw problem("DB_CONFIG");
  }
  url.searchParams.delete("schema");
  url.searchParams.set("options", [url.searchParams.get("options"), "-c search_path=" + schema].filter(Boolean).join(" "));
  return { connectionString: url.href };
}

const core = {
  vip_boat_migrations: "version",
  vip_boat_records: "key payload revision",
  vip_boat_deliveries: "lead channel state attempts due token",
};
const adminQueries = {
  vip_boat_upload_guards: "key",
  vip_boat_lead_search: "key payload revision status search",
  vip_boat_media_sources: "key content",
  vip_boat_media_library: "url name type bytes created_at search_name search_text",
};
async function inspectServer(client, info) {
  info.stage = "inspect-postgres";
  const { rows: [server] } = await client.query(`SELECT current_setting('server_version') AS postgres,
    current_database() AS database, current_schema() AS schema,
    has_schema_privilege(current_schema(), 'USAGE') AND has_schema_privilege(current_schema(), 'CREATE') AS permissions`);
  Object.assign(info, server);
  if (!server.schema) throw problem("DB_SCHEMA");
  if (!server.permissions) throw problem("DB_PERMISSIONS");
}

async function inspect(client, info) {
  await inspectServer(client, info);
  info.stage = "inspect-migrations";
  const { rows } = await client.query(`SELECT c.relname AS name, array_agg(a.attname::text) AS columns
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_attribute a ON c.oid=a.attrelid AND a.attnum>0 AND NOT a.attisdropped
    WHERE n.nspname=current_schema() AND c.relkind IN ('r','p','v')
      AND (c.relname LIKE 'vip_boat_%' OR c.relname='_prisma_migrations') GROUP BY c.relname`);
  const tables = new Map(rows.map(row => [row.name, row.columns]));
  if (tables.has('vip_boat_migrations')) {
    const { rows: [history] } = await client.query("SELECT coalesce(max(version),0) AS version, count(*)::int AS count, min(version) AS first FROM vip_boat_migrations");
    info.version = history.version;
    if (history.version > supported) throw problem("DB_NEWER");
    if (history.count !== history.version || (history.count && history.first !== 1)) throw problem("DB_INCOMPLETE");
  } else info.version = 0;
  const applied = new Set();
  if (tables.has('_prisma_migrations')) {
    const history = await client.query("SELECT migration_name, finished_at FROM _prisma_migrations WHERE rolled_back_at IS NULL");
    for (const migration of history.rows) {
      if (!migration.finished_at) {
        info.migration = migration.migration_name;
        throw problem("DB_PRISMA");
      }
      applied.add(migration.migration_name);
    }
  }
  const required = { ...core };
  const hasAdminQueries = Object.keys(adminQueries).every(name => tables.has(name));
  if (applied.has("0003_admin_queries") || hasAdminQueries) Object.assign(required, adminQueries);
  const level = applied.has("0002_catalog_chat") ? supported : info.version;
  if (level >= 2) required.vip_boat_catalog_media = "url name type bytes hashes titles";
  if (level >= 4) {
    required.vip_boat_chats = "id visitor_hash source mode draft due updated revision" + (level >= 6 ? " last_visitor_page" : "");
    required.vip_boat_chat_messages = "chat id sequence at role body";
  }
  if (applied.size || rows.some(row => row.name.startsWith("vip_boat_"))) {
    for (const [table, columns] of Object.entries(required)) {
      for (const col of columns.split(" ")) if (!tables.get(table)?.includes(col)) {
        info.missing = table + "." + col;
        throw problem("DB_INCOMPLETE");
      }
    }
  }
  if (level >= 5) {
    const trigger = await client.query(`SELECT 1 FROM pg_trigger WHERE tgrelid='vip_boat_chats'::regclass
      AND tgname='vip_boat_chat_changed' AND tgenabled IN ('O','A')`);
    if (!trigger.rowCount) {
      info.missing = "vip_boat_chat_changed";
      throw problem("DB_INCOMPLETE");
    }
  }
  return { hasCore: tables.has("vip_boat_migrations"), hasAdminQueries, applied };
}

async function prepareSchema(client, info) {
  info.stage = "migration-lock";
  if (client?.getTransactionStatus() !== "T") throw problem("DB_TRANSACTION");
  await client.query("SET LOCAL lock_timeout = '60s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtext(current_database()), hashtext(current_schema() || '/vip-boat'))");
  const schema = info.schema;
  const { hasCore, hasAdminQueries, applied } = await inspect(client, info);
  if (schema !== info.schema) throw problem("DB_SCHEMA");
  const migrations = [
    ["0001_core", !hasCore],
    ["0002_catalog_chat", info.version < supported],
    ["0003_admin_queries", !hasAdminQueries],
  ];
  if (applied.size) {
    const pending = migrations.find(([name]) => !applied.has(name));
    if (pending) {
      info.migration = pending[0];
      throw problem("DB_PENDING");
    }
    return;
  }
  // При прямом запуске Next на старом томе используем те же файлы, что и Prisma Migrate.
  const { readFile } = require("node:fs/promises");
  const { join } = require("node:path");
  for (const [name, needed] of migrations) {
    if (!needed) continue;
    info.stage = "bootstrap";
    info.migration = name;
    await client.query(await readFile(join(process.cwd(), "prisma", "migrations", name, "migration.sql"), "utf8"));
  }
  delete info.migration;
}

function diagnostic(info, error) {
  // Сообщения драйвера могут содержать URL, SQL и значения полей.
  const safe = s => typeof s === "string" && /^[\w. -]{1,80}$/.test(s) ? s : undefined;
  const code = error instanceof SyntaxError ? "DB_JSON" : /^[A-Z0-9_]{3,48}$/.test(error?.code) ? error.code : "UNKNOWN";
  return {
    stage: info.stage, postgresServer: safe(info.postgres?.split(" ")[0]), database: safe(info.database),
    schema: safe(info.schema), vipBoatSchema: info.version, supportedVipBoatSchema: supported,
    missing: safe(info.missing), migration: safe(info.migration), sqlState: info.sqlState, elapsedMs: Date.now() - info.started,
    ...(error ? { code, hint: explanations[code] || (info.stage === "prisma" ? explanations.DB_MIGRATE :
      "Check the reported stage and server logs. No database reset is required to diagnose this error.") } : {}),
  };
}
module.exports = { supported, connection, inspectServer, inspect, prepareSchema, problem, diagnostic };
