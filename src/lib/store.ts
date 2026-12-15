import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export class Conflict extends Error {
  constructor(message = "Запись изменилась. Откройте свежую версию перед сохранением.") { super(message); }
}

const shared = globalThis as typeof globalThis & { vipBoatPrisma?: Promise<PrismaClient> };

function createClient() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is not set");
  const url = new URL(value);
  const schema = url.searchParams.get("schema") || undefined;
  url.searchParams.delete("schema");
  const adapter = new PrismaPg(
    { connectionString: url.href, max: 8, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 },
    schema ? { schema } : undefined,
  );
  return new PrismaClient({ adapter });
}

async function initialize() {
  const db = createClient();
  try {
    await db.$queryRaw`SELECT 1`;
    console.info("VIP Boat storage ready");
    return db;
  } catch (error) {
    console.error("VIP Boat storage initialization failed", (error as { code?: string }).code ?? "UNKNOWN");
    await db.$disconnect().catch(() => undefined);
    throw error;
  }
}

function store() {
  if (!shared.vipBoatPrisma) {
    const ready = initialize().catch(error => {
      if (shared.vipBoatPrisma === ready) delete shared.vipBoatPrisma;
      throw error;
    });
    shared.vipBoatPrisma = ready;
  }
  return shared.vipBoatPrisma;
}

export async function openStore() { return store(); }

export async function closeStore() {
  const current = shared.vipBoatPrisma;
  if (!current) return;
  delete shared.vipBoatPrisma;
  await (await current).$disconnect();
}

export async function transaction<T>(operation: (client: Prisma.TransactionClient) => Promise<T>) {
  return (await openStore()).$transaction(operation, { maxWait: 10000, timeout: 15000 });
}

export async function withUploadGuards<T>(keys: string[], operation: (client: Prisma.TransactionClient) => Promise<T>) {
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
