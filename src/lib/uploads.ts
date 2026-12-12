import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Prisma } from "@prisma/client";
import { literalSearch, openStore, record, withUploadGuards } from "./store.ts";
import { Problem } from "./problem.ts";
import { hasMp4Video } from "./mp4.ts";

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
const fields = { name: true, url: true, type: true, bytes: true, createdAt: true } as const;
const orderBy: Prisma.MediaLibraryOrderByWithRelationInput[] = [
  { createdAt: { sort: "desc", nulls: "last" } }, { name: "asc" }, { url: "asc" },
];

async function library(query: string, requested?: number) {
  const db = await openStore();
  const search = literalSearch(query.trim());
  const limit = 12;
  const byName: Prisma.MediaLibraryWhereInput = search ? { searchName: { contains: search } } : {};
  const byTitle: Prisma.MediaLibraryWhereInput = { searchText: { contains: search }, NOT: byName };
  return db.$transaction(async client => {
    const media = client.mediaLibrary;
    const named = await media.count({ where: byName });
    const total = named + (search ? await media.count({ where: byTitle }) : 0);
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requested ?? 1, pages);
    const offset = (page - 1) * limit;
    const size = requested === undefined ? total : limit;
    // Сначала совпадения имени файла, потом названия судна. Страница может пересекать границу.
    const items = offset < named ? await media.findMany({
      where: byName, select: fields, orderBy, skip: offset, take: size,
    }) : [];
    if (total > named && items.length < size) {
      items.push(...await media.findMany({
        where: byTitle, select: fields, orderBy, skip: Math.max(0, offset - named), take: size - items.length,
      }));
    }
    return { total, page, pages, items, limit };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function listUploads(query = "") {
  return (await library(query)).items;
}

export async function uploadPage(value: string | null, query = "") {
  const requested = Number(value);
  return library(query, Number.isSafeInteger(requested) && requested > 0 ? requested : 1);
}

export async function assetInfo(name: string) {
  return /^[a-f0-9]{64}\.(jpg|png|webp|mp4|webm|pdf)$/.test(name)
    ? (await record<Asset>("assets/" + name))?.value
    : undefined;
}
const photoId = /^[a-f0-9]{64}\.(jpg|png|webp)$/;

export async function deleteUploadedPhoto(url: string) {
  const id = url.slice("/uploads/".length);
  if (!url.startsWith("/uploads/") || !photoId.test(id)) throw new Problem(422, "Можно удалять только загруженные фотографии.");
  const key = "assets/" + id;
  await withUploadGuards([key], async client => {
    const reference = await client.mediaSource.findFirst({
      where: { content: { contains: url } }, select: { key: true },
    });
    if (reference) throw new Problem(409, "Фотография используется на сайте. Сначала уберите её из карточки или настроек.");
    await client.boatRecord.deleteMany({ where: { key } });
  });
  // За время между транзакциями тот же файл могли снова загрузить.
  await withUploadGuards([key], async client => {
    const current = await client.boatRecord.findUnique({ where: { key }, select: { key: true } });
    if (current) return;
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
    const catalogMatch = await db.catalogMedia.findFirst({
      where: { hashes: { hasSome: [hash, hash.slice(0, 24)] } }, orderBy: { url: "asc" },
      select: { name: true, url: true, type: true, bytes: true },
    });
    if (catalogMatch) return { ...catalogMatch, createdAt: null, duplicate: true };
    if (!ext && /\.mp4$/i.test(name))
      throw new Problem(415, "Не удалось прочитать видеодорожку MP4. Проверьте исходный ролик или экспортируйте его в MP4 (H.264).");
    if (!ext) throw new Problem(415, "Поддерживаются JPG, PNG, WebP, MP4, WebM и PDF.");
    const id = hash + "." + ext;
    const key = "assets/" + id;
    return await withUploadGuards([key], async client => {
      const saved = await client.boatRecord.findUnique({ where: { key } });
      if (saved) return { ...saved.payload as Asset, duplicate: true };
      try { await link(tmp, join(dir, id)); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      const asset = { name, url: "/uploads/" + id, type: types[ext], bytes, createdAt: new Date().toISOString() };
      await client.boatRecord.create({ data: { key, payload: asset, revision: 1 } });
      return asset;
    });
  } finally {
    await unlink(tmp).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
