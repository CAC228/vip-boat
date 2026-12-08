import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { collection, openStore, record, saveRecord, Conflict } from "./store";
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
export type Asset = { name: string; url: string; type: string; bytes: number; createdAt: string };
export const uploadDir = () => join(resolve(process.env.VIP_BOAT_DATA_DIR || "data"), "uploads");
export const listUploads = async () =>
  (await collection<Asset>("assets"))
    .map((r) => r.value)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.url.localeCompare(b.url));
export async function uploadPage(value: string | null) {
  const requested = Number(value);
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, 2147483647) : 1;
  const limit = 12;
  const db = await openStore();
  const result = await db.query<{ total: number; page: number; pages: number; items: Asset[] }>(`
    WITH assets AS (SELECT key, payload FROM vip_boat_records WHERE key >= 'assets/' AND key < 'assets0'),
    totals AS (SELECT count(*)::int AS total, greatest(1, ceil(count(*)::numeric / $2::int)::int) AS pages FROM assets),
    bounds AS (SELECT total, pages, least($1::int, pages) AS page FROM totals),
    batch AS (SELECT key, payload FROM assets ORDER BY payload->>'createdAt' DESC, key ASC
      LIMIT $2::int OFFSET (SELECT (page - 1)::bigint * $2::int FROM bounds))
    SELECT total, page, pages, COALESCE((SELECT jsonb_agg(payload ORDER BY payload->>'createdAt' DESC, key ASC) FROM batch), '[]'::jsonb) AS items
    FROM bounds`, [page, limit]);
  return { ...result.rows[0], limit };
}
export async function assetInfo(name: string) {
  return /^[a-f0-9]{64}\.(jpg|png|webp|mp4|webm|pdf)$/.test(name)
    ? (await record<Asset>("assets/" + name))?.value
    : undefined;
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
    if (!ext && /\.mp4$/i.test(name))
      throw new Problem(415, "Не удалось прочитать видеодорожку MP4. Проверьте исходный ролик или экспортируйте его в MP4 (H.264).");
    if (!ext) throw new Problem(415, "Поддерживаются JPG, PNG, WebP, MP4, WebM и PDF.");
    const id = digest.digest("hex") + "." + ext;
    const existing = await assetInfo(id);
    if (existing) return { ...existing, duplicate: true };
    try {
      await link(tmp, join(dir, id));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const asset = { name, url: "/uploads/" + id, type: types[ext], bytes, createdAt: new Date().toISOString() };
    try {
      await saveRecord("assets/" + id, asset, 0);
    } catch (error) {
      if (!(error instanceof Conflict)) throw error;
      return { ...(await assetInfo(id))!, duplicate: true };
    }
    return asset;
  } finally {
    await unlink(tmp).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
