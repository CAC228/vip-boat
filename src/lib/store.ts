import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg, { type Pool, type PoolClient } from "pg";
import database, { type StorageInfo } from "../../scripts/database.cjs";
import { migrate } from "./postgres-migration.ts";

export class Conflict extends Error {
  constructor(message = "Запись изменилась. Откройте свежую версию перед сохранением.") { super(message); }
}

type Store = { pool: Pool; db: PrismaClient; schema: string };
const shared = globalThis as typeof globalThis & { vipBoatPostgres?: Promise<Store> };

async function initializeData(pool: Pool, db: PrismaClient, root: string, info: StorageInfo) {
  // До окончания запуска пул доступен только Prisma. Проверки схемы и DDL
  // должны работать на том же соединении, чтобы откатить и таблицы, и данные.
  let connection: PoolClient | undefined;
  const acquired = (client: PoolClient) => { connection = client; };
  pool.on("acquire", acquired);
  try {
    await db.$transaction(async tx => {
      const client = connection;
      if (!client || pool.totalCount - pool.idleCount !== 1) throw database.problem("DB_TRANSACTION");
      await database.prepareSchema(client, info);
      await migrate(tx, root, info);
      if (info.version! < database.supported) await database.inspect(client, info);
      info.stage = "commit";
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10_000, timeout: 120_000 });
  } finally { pool.off("acquire", acquired); }
}

async function initialize(): Promise<Store> {
  const info: StorageInfo = { stage: "configuration", started: Date.now() };
  let pool: Pool | undefined;
  let db: PrismaClient | undefined;
  try {
    pool = new pg.Pool({ ...database.connection(), max: 8, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
    pool.on("error", error => console.error("VIP Boat PostgreSQL connection error",
      JSON.stringify(database.diagnostic({ ...info, stage: "pool" }, error))));
    info.stage = "data-volume";
    const root = resolve(process.env.VIP_BOAT_DATA_DIR || "data");
    await mkdir(root, { recursive: true, mode: 0o700 });
    await access(root, constants.R_OK | constants.W_OK | constants.X_OK);
    info.stage = "connect";
    await database.inspectServer(pool, info);
    info.stage = "prisma-client";
    db = new PrismaClient({ adapter: new PrismaPg(pool, { schema: info.schema }) });
    await initializeData(pool, db, root, info);
    info.stage = "ready";
    console.info("VIP Boat storage", JSON.stringify(database.diagnostic(info)));
    return { db, pool, schema: info.schema! };
  } catch (error) {
    console.error("VIP Boat storage initialization failed", JSON.stringify(database.diagnostic(info, error)));
    await db?.$disconnect().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    throw error;
  }
}

function store() {
  if (!shared.vipBoatPostgres) {
    const ready = initialize().catch(error => {
      if (shared.vipBoatPostgres === ready) delete shared.vipBoatPostgres;
      throw error;
    });
    shared.vipBoatPostgres = ready;
  }
  return shared.vipBoatPostgres;
}

export async function openStore() { return (await store()).db; }

// LISTEN должен оставаться на одном соединении независимо от запросов Prisma.
export async function notificationPool() {
  const { pool, schema } = await store();
  return { pool, schema };
}

export async function closeStore() {
  const current = shared.vipBoatPostgres;
  if (!current) return;
  delete shared.vipBoatPostgres;
  const { db, pool } = await current;
  try { await db.$disconnect(); } finally { await pool.end(); }
}

export async function transaction<T>(operation: (client: Prisma.TransactionClient) => Promise<T>) {
  return (await openStore()).$transaction(operation, { maxWait: 10000, timeout: 15000 });
}

export async function withUploadGuards<T>(keys: string[], operation: (client: Prisma.TransactionClient) => Promise<T>) {
  // Конкурирующие вставки одного ключа ждут завершения транзакции. При откате ключи исчезнут сами.
  const ordered = [...new Set(keys)].sort();
  return transaction(async client => {
    await client.uploadGuard.createMany({ data: ordered.map(key => ({ key })) });
    const result = await operation(client);
    await client.uploadGuard.deleteMany({ where: { key: { in: ordered } } });
    return result;
  });
}

type Entry<T> = { value: T; revision: number };

export async function record<T>(key: string): Promise<Entry<T> | undefined> {
  if (process.env.NEXT_PHASE === "phase-production-build") return undefined;
  const db = await openStore();
  const row = await db.boatRecord.findUnique({ where: { key } });
  if (row) return { value: row.payload as T, revision: row.revision };
}

export async function saveRecord(key: string, value: unknown, revision: number) {
  const json = JSON.stringify(value);
  const payload = JSON.parse(json) ?? Prisma.JsonNull;
  const media = /^(?:catalog-|settings\/|vessels\/|sailing\/|partners\/|media$)/.test(key) ? photoReferences(json) : [];
  async function save(db: Prisma.TransactionClient) {
    const result = revision === 0
      ? await db.boatRecord.createMany({ data: [{ key, payload, revision: 1 }], skipDuplicates: true })
      : await db.boatRecord.updateMany({ where: { key, revision }, data: { payload, revision: { increment: 1 } } });
    if (!result.count) throw new Conflict();
    return revision + 1;
  }
  if (!media.length) return save(await openStore());
  return withUploadGuards(media, async client => {
    const found = await client.boatRecord.findMany({ where: { key: { in: media } }, select: { key: true } });
    if (found.length < media.length) {
      const previous = await client.boatRecord.findUnique({ where: { key } });
      const known = new Set([...found.map(row => row.key), ...photoReferences(JSON.stringify(previous?.payload ?? ""))]);
      if (media.some(asset => !known.has(asset))) throw new Conflict("Фотография удалена из медиатеки. Выберите другой файл.");
    }
    return save(client);
  });
}

function photoReferences(payload: string) {
  return [...new Set(Array.from(payload.matchAll(/\/uploads\/([a-f0-9]{64}\.(?:jpg|png|webp))(?![\w.])/g), match => "assets/" + match[1]))];
}

export async function collection<T>(group: string, limit = 2147483647, offset = 0): Promise<Entry<T>[]> {
  if (process.env.NEXT_PHASE === "phase-production-build") return [];
  const db = await openStore();
  const rows = await db.boatRecord.findMany({
    where: { key: { gte: group + "/", lt: group + "0" } }, orderBy: { key: "desc" },
    select: { payload: true, revision: true }, take: limit, skip: offset,
  });
  return rows.map(({ payload, revision }) => ({ value: payload as T, revision }));
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  return (await record<T>(key))?.value ?? fallback;
}

export async function listJson<T>(group: string, limit?: number): Promise<T[]> {
  return (await collection<T>(group, limit)).map(entry => entry.value);
}

// contains в PostgreSQL использует LIKE. Для поиска подстроки нужны буквальные %, _ и \.
export function literalSearch(query: string) {
  return query.toLowerCase().replace(/[\\%_]/g, "\\$&");
}

export async function leadPage<T>(query: string, status: string, page: number, limit: number) {
  const db = await openStore();
  const where: Prisma.LeadSearchWhereInput = {
    ...(status && { status }),
    ...(query && { search: { contains: literalSearch(query) } }),
  };
  const [total, rows] = await db.$transaction([
    db.leadSearch.count({ where }),
    db.leadSearch.findMany({
      where, orderBy: { key: "desc" }, take: limit, skip: (page - 1) * limit,
      select: { payload: true, revision: true },
    }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const items = rows.map(row => ({ status: "new", note: "", ...(row.payload as T), revision: row.revision }));
  return { total, page, limit, items };
}

type Receipt = { id: string; fingerprint: string };
function originalEnquiry(receipt: Receipt | undefined, fingerprint: string) {
  if (receipt && receipt.fingerprint !== fingerprint) throw new Conflict("Ключ повторной отправки уже использован для другой заявки.");
  return receipt?.id;
}
export async function priorEnquiry(key: string | null, fingerprint: string) {
  if (key) return originalEnquiry((await record<Receipt>("receipts/" + key))?.value, fingerprint);
}

export function saveEnquiry(value: { id: string }, key: string | null, fingerprint: string, channels: string[] = []) {
  return transaction(async client => {
    if (key) {
      const receiptKey = "receipts/" + key;
      const inserted = await client.boatRecord.createMany({
        data: [{ key: receiptKey, payload: { id: value.id, fingerprint }, revision: 1 }], skipDuplicates: true,
      });
      if (!inserted.count) {
        const original = await client.boatRecord.findUniqueOrThrow({ where: { key: receiptKey } });
        return originalEnquiry(original.payload as Receipt, fingerprint)!;
      }
    }
    await client.boatRecord.create({ data: { key: "leads/" + value.id, payload: value, revision: 1 } });
    if (channels.length) await client.delivery.createMany({ data: channels.map(channel => ({ lead: value.id, channel })) });
    return value.id;
  });
}

export type Delivery = { channel: string; state: "pending" | "sending" | "sent" | "failed"; attempts: number };
export async function deliveries(id: string) {
  const db = await openStore();
  return await db.delivery.findMany({ where: { lead: id }, select: { channel: true, state: true, attempts: true },
    orderBy: { channel: "asc" } }) as Delivery[];
}
export async function claimDelivery(channels: string[], now = Date.now()) {
  if (!channels.length) return undefined;
  const db = await openStore();
  const candidates = await db.delivery.findMany({
    where: { channel: { in: channels }, state: { in: ["pending", "sending"] }, due: { lte: now } },
    orderBy: [{ due: "asc" }, { lead: "asc" }, { channel: "asc" }], take: 8,
  });
  const token = randomUUID();
  for (const job of candidates) {
    // Только один обработчик может заменить ранее прочитанный статус и токен.
    const claimed = await db.delivery.updateMany({
      where: job,
      data: { state: "sending", token, due: now + 120_000, attempts: { increment: 1 } },
    });
    if (claimed.count) return { lead: job.lead, channel: job.channel, token, attempts: job.attempts + 1 };
  }
}
export async function finishDelivery(token: string, success: boolean, attempts: number) {
  const db = await openStore();
  await db.delivery.updateMany({ where: { state: "sending", token }, data: {
    state: success ? "sent" : attempts >= 8 ? "failed" : "pending", token: null,
    due: Date.now() + Math.min(3600, 15 * 2 ** (attempts - 1)) * 1000,
  } });
}
export async function retryDelivery(id: string) {
  const db = await openStore();
  return (await db.delivery.updateMany({ where: { lead: id, state: "failed" },
    data: { state: "pending", attempts: 0, due: 0 } })).count;
}
