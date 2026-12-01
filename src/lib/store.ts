import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

function storagePath(key: string) {
  return join(resolve(process.env.VIP_BOAT_DATA_DIR || "data"), key + ".json");
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(storagePath(key), "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

export async function writeJson(key: string, value: unknown) {
  const target = storagePath(key);
  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  const temp = target + "." + randomUUID() + ".tmp";
  await writeFile(temp, JSON.stringify(value, null, 2), { mode: 0o600, flag: "wx" });
  try {
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}

export async function listJson<T>(collection: string, limit = 100): Promise<T[]> {
  const directory = dirname(storagePath(collection + "/unused"));
  const names = await readdir(directory).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [] as string[];
    throw error;
  });
  const records = await Promise.all(names.filter(name => name.endsWith(".json")).sort().reverse().slice(0, limit)
    .map(name => readJson<T | null>(collection + "/" + name.slice(0, -5), null)));
  return records.filter(record => record !== null);
}
