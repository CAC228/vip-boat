import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const require = createRequire(import.meta.url);
const cli = join(dirname(require.resolve("prisma/package.json")), "build/index.js");

function client(url) {
  const address = new URL(url);
  const schema = address.searchParams.get("schema") || undefined;
  address.searchParams.delete("schema");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: address.href }, schema ? { schema } : undefined) });
}

export async function testDatabase() {
  const base = process.env.VIP_BOAT_TEST_DATABASE_URL;
  if (!base) throw new Error("Set VIP_BOAT_TEST_DATABASE_URL to a dedicated PostgreSQL test database.");
  const schema = "vip_boat_test_" + randomUUID().replaceAll("-", "");
  const admin = client(base);
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const url = new URL(base);
  url.searchParams.set("schema", schema);
  try {
    await promisify(execFile)(process.execPath, [cli, "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: url.href, PRISMA_HIDE_UPDATE_MESSAGE: "true" }, windowsHide: true,
    });
  } catch (error) {
    await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.$disconnect();
    throw error;
  }
  const db = client(url.href);
  return {
    url: url.href, schema, db,
    async close() {
      try {
        await db.$disconnect();
        await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
      } finally { await admin.$disconnect(); }
    },
  };
}
