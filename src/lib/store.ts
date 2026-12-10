import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import pg, { type Pool, type PoolClient } from "pg";
import { migrate } from "./postgres-migration.ts";

export class Conflict extends Error {
  constructor(message = "Запись изменилась. Откройте свежую версию перед сохранением.") { super(message); }
}

const shared = globalThis as typeof globalThis & { vipBoatPostgres?: { pool: Pool; ready: Promise<Pool> } };

export function openStore(): Promise<Pool> {
  if (shared.vipBoatPostgres) return shared.vipBoatPostgres.ready;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString && !process.env.PGHOST) throw new Error("Set DATABASE_URL or PGHOST for Vip Boat PostgreSQL");
  const pool = new pg.Pool({ connectionString, max: 8, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
  pool.on("error", (e: NodeJS.ErrnoException) => console.error("VIP Boat PostgreSQL connection error", e.code));
  const ready = pool.connect().then(async client => {
    try { await migrate(client, resolve(process.env.VIP_BOAT_DATA_DIR || "data")); }
    finally { client.release(); }
    return pool;
  }).catch(async error => {
    if (shared.vipBoatPostgres?.pool === pool) delete shared.vipBoatPostgres;
    await pool.end();
    throw error;
  });
  shared.vipBoatPostgres = { pool, ready };
  return ready;
}

export async function closeStore() {
  const store = shared.vipBoatPostgres;
  if (!store) return;
  delete shared.vipBoatPostgres;
  const pool = await store.ready;
  await pool.end();
}

type Entry<T> = { value: T; revision: number };

export async function record<T>(key: string): Promise<Entry<T> | undefined> {
  if (process.env.NEXT_PHASE === "phase-production-build") return undefined;
  const db = await openStore();
  const result = await db.query<Entry<T>>("SELECT payload AS value, revision FROM vip_boat_records WHERE key=$1", [key]);
  return result.rows[0];
}

export async function saveRecord(key: string, value: unknown, revision: number) {
  const payload = JSON.stringify(value);
  const media = key.startsWith("catalog-") || key.startsWith("settings/") ? photoReferences(payload) : [];
  async function save(db: Pool | PoolClient) {
    const result = revision === 0
      ? await db.query("INSERT INTO vip_boat_records (key,payload,revision) VALUES ($1,$2,1) ON CONFLICT (key) DO NOTHING", [key, payload])
      : await db.query("UPDATE vip_boat_records SET payload=$2,revision=revision+1 WHERE key=$1 AND revision=$3", [key, payload, revision]);
    if (!result.rowCount) throw new Conflict();
    return revision + 1;
  }
  if (!media.length) return save(await openStore());
  return transaction(async client => {
    // Lock referenced photo records until this editor write is committed.
    const found = await client.query<{ key: string }>(
      "SELECT key FROM vip_boat_records WHERE key=ANY($1) ORDER BY key FOR KEY SHARE", [media]);
    if (found.rows.length < media.length) {
      const previous = await client.query<{ payload: string }>("SELECT payload::text FROM vip_boat_records WHERE key=$1", [key]);
      const known = new Set([...found.rows.map(row => row.key), ...photoReferences(previous.rows[0]?.payload ?? "")]);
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
  const result = await db.query<Entry<T>>("SELECT payload AS value,revision FROM vip_boat_records WHERE key >= $1 AND key < $2 ORDER BY key DESC LIMIT $3 OFFSET $4",
    [group + "/", group + "0", limit, offset]);
  return result.rows;
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  return (await record<T>(key))?.value ?? fallback;
}

export async function listJson<T>(group: string, limit?: number): Promise<T[]> {
  return (await collection<T>(group, limit)).map(entry => entry.value);
}

export async function leadPage<T>(query: string, status: string, page: number, limit: number) {
  const db = await openStore();
  const result = await db.query<{ total: number; items: (T & { revision: number })[] }>(`
    WITH filtered AS (
      SELECT key,payload,revision FROM vip_boat_records WHERE key >= 'leads/' AND key < 'leads0'
      AND ($1::text='' OR COALESCE(payload->>'status','new')=$1)
      AND ($2::text='' OR strpos(lower(concat_ws(' ', payload->>'name',payload->>'contact',key) COLLATE "und-x-icu"),$2)>0)
    ), paged AS (SELECT * FROM filtered ORDER BY key DESC LIMIT $3 OFFSET $4)
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT jsonb_agg(payload || jsonb_build_object('revision',revision) ORDER BY key DESC) FROM paged),'[]'::jsonb) AS items`,
    [status, query.toLowerCase(), limit, (page - 1) * limit]);
  const { total, items } = result.rows[0];
  return { total, page, limit, items: items.map(value => ({ status: "new", note: "", ...value })) };
}

type Receipt = { id: string; fingerprint: string };
function originalEnquiry(receipt: Receipt | undefined, fingerprint: string) {
  if (receipt && receipt.fingerprint !== fingerprint) throw new Conflict("Ключ повторной отправки уже использован для другой заявки.");
  return receipt?.id;
}
export async function priorEnquiry(key: string | null, fingerprint: string) {
  if (key) return originalEnquiry((await record<Receipt>("receipts/" + key))?.value, fingerprint);
}

export async function transaction<T>(operation: (client: PoolClient) => Promise<T>) {
  const client = await (await openStore()).connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export function saveEnquiry(value: { id: string }, key: string | null, fingerprint: string, channels: string[] = []) {
  return transaction(async client => {
    if (key) {
      const receiptKey = "receipts/" + key;
      const inserted = await client.query("INSERT INTO vip_boat_records (key,payload,revision) VALUES ($1,$2,1) ON CONFLICT (key) DO NOTHING",
        [receiptKey, JSON.stringify({ id: value.id, fingerprint })]);
      if (!inserted.rowCount) {
        const original = await client.query<{ payload: Receipt }>("SELECT payload FROM vip_boat_records WHERE key=$1", [receiptKey]);
        return originalEnquiry(original.rows[0].payload, fingerprint)!;
      }
    }
    await client.query("INSERT INTO vip_boat_records (key,payload,revision) VALUES ($1,$2,1)", ["leads/" + value.id, JSON.stringify(value)]);
    if (channels.length) await client.query("INSERT INTO vip_boat_deliveries (lead,channel) SELECT $1,unnest($2::text[])", [value.id, channels]);
    return value.id;
  });
}

export type Delivery = { channel: string; state: "pending" | "sending" | "sent" | "failed"; attempts: number };
export async function deliveries(id: string) {
  const db = await openStore();
  return (await db.query<Delivery>("SELECT channel,state,attempts FROM vip_boat_deliveries WHERE lead=$1 ORDER BY channel", [id])).rows;
}
export async function claimDelivery(channels: string[], now = Date.now()) {
  if (!channels.length) return undefined;
  const db = await openStore();
  const result = await db.query<{ lead: string; channel: string; token: string; attempts: number }>(`
    WITH next AS (SELECT lead,channel FROM vip_boat_deliveries WHERE state IN ('pending','sending')
      AND channel=ANY($1::text[]) AND due <= $2 ORDER BY due, lead, channel LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE vip_boat_deliveries d SET state='sending',token=$3,due=$4,attempts=d.attempts+1
    FROM next WHERE d.lead=next.lead AND d.channel=next.channel RETURNING d.lead,d.channel,d.token,d.attempts`,
    [channels, now, randomUUID(), now + 120000]);
  return result.rows[0];
}
export async function finishDelivery(token: string, success: boolean, attempts: number) {
  const db = await openStore();
  await db.query("UPDATE vip_boat_deliveries SET state=$1,due=$2,token=NULL WHERE state='sending' AND token=$3",
    [success ? "sent" : attempts >= 8 ? "failed" : "pending", Date.now() + Math.min(3600, 15 * 2 ** (attempts - 1)) * 1000, token]);
}
export async function retryDelivery(id: string) {
  const db = await openStore();
  return (await db.query("UPDATE vip_boat_deliveries SET state='pending',attempts=0,due=0 WHERE lead=$1 AND state='failed'", [id])).rowCount;
}
