import { testDatabase } from "../database.mjs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const build = join(root, ".next");
await access(join(build, "standalone", "server.js")).catch(() => {
  throw new Error("Run npm run build before the layout audit.");
});

const database = await testDatabase();
const runtime = await mkdtemp(join(tmpdir(), "vip-boat-layout-"));
try {
  await cp(join(build, "standalone"), runtime, { recursive: true });
  await Promise.all([
    cp(join(build, "static"), join(runtime, ".next/static"), { recursive: true }),
    cp(join(root, "certs"), join(runtime, "certs"), { recursive: true }),
    cp(join(root, "public"), join(runtime, "public"), { recursive: true }),
  ]);
  await cp(join(root, "test/layout/fixtures"), join(runtime, "public/layout-fixtures"), { recursive: true });

  const cli = fileURLToPath(import.meta.resolve("@playwright/test/cli"));
  const result = spawnSync(process.execPath, [cli, "test", "-c", "test/layout/playwright.config.mjs", ...process.argv.slice(2)], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: database.url, VIP_BOAT_LAYOUT_DIR: runtime, VIP_BOAT_DATA_DIR: join(runtime, "audit-data"), VIP_BOAT_ADMIN_PASSWORD: randomUUID() },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await database.close();
  await rm(runtime, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
