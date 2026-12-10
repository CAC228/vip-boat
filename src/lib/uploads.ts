import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { PoolClient } from "pg";
import { openStore, record, transaction } from "./store";
import { Problem } from "./management";
import { hasMp4Video } from "./mp4";

const types: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  webm: "video/webm",
  pdf: "application/pdf",
};
const limit = 128 * 1024 * 1024;
export type Asset = { name: string; url: string; type: string; bytes: number; createdAt: string | null };
export const uploadDir = () => join(resolve(process.env.VIP_BOAT_DATA_DIR || "data"), "uploads");
const catalogPayload = "jsonb_build_object('name', name, 'url', url, 'type', type, 'bytes', bytes, 'createdAt', NULL)";
// Old upload URLs remain valid when the same bytes also appear in the imported catalog.
const library = `SELECT payload, payload->>'createdAt' AS uploaded, payload->>'name' AS name, payload->>'url' AS url
  FROM vip_boat_records r WHERE key >= 'assets/' AND key < 'assets0'
  AND position(lower($1) in lower(payload->>'name')) > 0
  AND NOT EXISTS (SELECT FROM vip_boat_catalog_media c
    WHERE c.hashes && ARRAY[substring(r.key FROM 8 FOR 64), substring(r.key FROM 8 FOR 24)])
  UNION ALL SELECT ${catalogPayload}, NULL, name, url FROM vip_boat_catalog_media
    WHERE position(lower($1) in lower(name || ' ' || titles)) > 0`;
const assetOrder = "(position(lower($1) in lower(name)) > 0) DESC, uploaded DESC NULLS LAST, name, url";
export async function listUploads(query = "") {
  const db = await openStore();
  const { rows } = await db.query<{ payload: Asset }>(`WITH assets AS (${library})
    SELECT payload FROM assets ORDER BY ${assetOrder}`, [query.trim()]);
  return rows.map(row => row.payload);
}
export async function uploadPage(value: string | null, query = "") {
  const requested = Number(value);
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, 2147483647) : 1;
  const limit = 12;
  const db = await openStore();
  const result = await db.query<{ total: number; page: number; pages: number; items: Asset[] }>(`
    WITH assets AS (${library}),
    totals AS (SELECT count(*)::int AS total, greatest(1, ceil(count(*)::numeric / $3::int)::int) AS pages FROM assets),
    bounds AS (SELECT total, pages, least($2::int, pages) AS page FROM totals),
    batch AS (SELECT * FROM assets ORDER BY ${assetOrder}
      LIMIT $3::int OFFSET (SELECT (page - 1)::bigint * $3::int FROM bounds))
    SELECT total, page, pages, COALESCE((SELECT jsonb_agg(payload ORDER BY ${assetOrder}) FROM batch), '[]'::jsonb) AS items
    FROM bounds`, [query.trim(), page, limit]);
  return { ...result.rows[0], limit };
}
export async function assetInfo(name: string) {
  return /^[a-f0-9]{64}\.(jpg|png|webp|mp4|webm|pdf)$/.test(name)
    ? (await record<Asset>("assets/" + name))?.value
    : undefined;
}
const photoId = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
function lockAsset(client: PoolClient, id: string) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["vip-boat-upload/" + id]);
}

export async function deleteUploadedPhoto(url: string) {
  const id = url.slice("/uploads/".length);
  if (!url.startsWith("/uploads/") || !photoId.test(id)) throw new Problem(422, "Можно удалять только загруженные фотографии.");
  const key = "assets/" + id;
  await transaction(async client => {
    await lockAsset(client, id);
    const asset = await client.query("SELECT key FROM vip_boat_records WHERE key=$1 FOR UPDATE", [key]);
    if (!asset.rowCount) return;
    const reference = await client.query(`SELECT key FROM vip_boat_records
      WHERE key <> $1 AND (key LIKE 'catalog-%' OR key LIKE 'settings/%' OR key LIKE 'vessels/%'
        OR key LIKE 'sailing/%' OR key LIKE 'partners/%' OR key = 'media')
      AND strpos(payload::text, $2) > 0 LIMIT 1`, [key, url]);
    if (reference.rowCount) throw new Problem(409, "Фотография используется на сайте. Сначала уберите её из карточки или настроек.");
    await client.query("DELETE FROM vip_boat_records WHERE key=$1", [key]);
  });
  // Metadata is authoritative. A new upload of the same bytes can win before cleanup starts.
  await transaction(async client => {
    await lockAsset(client, id);
    const current = await client.query("SELECT key FROM vip_boat_records WHERE key=$1", [key]);
    if (current.rowCount) return;
    try { await unlink(join(uploadDir(), id)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  });
}
function format(b: Buffer) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpg";
  if (b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (b.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) && b.includes(Buffer.from("webm"))) return "webm";
  if (b.toString("ascii", 0, 5) === "%PDF-") return "pdf";
}
export async function upload(request: Request) {
  if (Number(request.headers.get("content-length")) > limit)
    throw new Problem(413, "Предел файла — 128 МБ.");
  if (!request.body) throw new Problem(400, "Файл пуст. Выберите файл с содержимым.");
  let name = "Материал";
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") || name)
      .trim()
      .slice(0, 200);
  } catch {
    throw new Problem(400, "Проверьте название файла.");
  }
  const dir = uploadDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, randomUUID() + ".part");
  const file = await open(tmp, "wx+", 0o600);
  try {
    let bytes = 0;
    let signature = Buffer.alloc(0);
    let ext: string | undefined;
    const digest = createHash("sha256");
    const reader = request.body.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
          await reader.cancel();
          throw new Problem(413, "Предел файла — 128 МБ.");
        }
        if (signature.length < 512)
          signature = Buffer.concat([signature, value.subarray(0, 512 - signature.length)]);
        digest.update(value);
        await file.writeFile(value);
      }
      if (!bytes) throw new Problem(400, "Файл пуст. Выберите файл с содержимым.");
      ext = format(signature) ?? ((await hasMp4Video(file, bytes)) ? "mp4" : undefined);
    } finally {
      reader.releaseLock();
      await file.close();
    }
    const hash = digest.digest("hex");
    const db = await openStore();
    const catalogMatch = await db.query<{ asset: Asset }>(`SELECT ${catalogPayload} AS asset FROM vip_boat_catalog_media
      WHERE hashes && ARRAY[$1::text, left($1, 24)] ORDER BY url LIMIT 1`, [hash]);
    if (catalogMatch.rows.length) return { ...catalogMatch.rows[0].asset, duplicate: true };
    if (!ext && /\.mp4$/i.test(name))
      throw new Problem(415, "Не удалось прочитать видеодорожку MP4. Проверьте исходный ролик или экспортируйте его в MP4 (H.264).");
    if (!ext) throw new Problem(415, "Поддерживаются JPG, PNG, WebP, MP4, WebM и PDF.");
    const id = hash + "." + ext;
    return await transaction(async client => {
      await lockAsset(client, id);
      const key = "assets/" + id;
      const saved = await client.query<{ payload: Asset }>("SELECT payload FROM vip_boat_records WHERE key=$1", [key]);
      if (saved.rows[0]) return { ...saved.rows[0].payload, duplicate: true };
      try { await link(tmp, join(dir, id)); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      const asset = { name, url: "/uploads/" + id, type: types[ext], bytes, createdAt: new Date().toISOString() };
      await client.query("INSERT INTO vip_boat_records (key,payload,revision) VALUES ($1,$2,1)", [key, JSON.stringify(asset)]);
      return asset;
    });
  } finally {
    await unlink(tmp).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
