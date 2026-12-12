import { Prisma } from "@prisma/client";
import database, { type StorageInfo } from "../../scripts/database.cjs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { azimutTour, moscowCruiseMedia } from "../data/showcase.ts";
import catalogLibrary from "../data/catalog-library.json" with { type: "json" };
import galleryRepair from "../data/gallery-repair-v3.json" with { type: "json" };
import { photoKey } from "./media.ts";

type StoredGallery = {
  images?: string[]; interiorImages?: string[];
  photos?: string[]; interiorPhotos?: string[]; replacePhotos?: boolean;
  video?: string;
};

function restorePhotos(slug: string, source: { images: string[]; interiorImages: string[] }, payload: StoredGallery, managed: boolean): StoredGallery {
  if (!managed && !payload.replacePhotos) return {};
  const photoField = managed ? "images" : "photos";
  const interiorField = managed ? "interiorImages" : "interiorPhotos";
  const interior = payload[interiorField] ?? [];
  const current = new Map<string, string>();
  for (const photo of [...(payload[photoField] ?? []), ...interior]) {
    const id = photoKey(photo);
    if (!current.has(id)) current.set(id, photo);
  }
  const old = [slug, slug + "-salon"];
  const originalPair = current.size === 2 && [...current.keys()].every((id, i) => id === old[i]);
  const missing = source.images.filter(photo => !current.has(photoKey(photo)) && !old.includes(photo));
  if (!missing.length) return {};
  // Restore source order for the two-photo cards and retain any custom cover and sequence.
  const photos = originalPair || !current.size
    ? source.images.map(photo => current.get(photoKey(photo)) ?? photo)
    : [...current.values(), ...missing];
  const restoredInterior = source.interiorImages.filter(photo => !current.has(photoKey(photo)) && photos.includes(photo));
  return { [photoField]: photos, [interiorField]: [...interior, ...restoredInterior] };
}

type Transaction = Prisma.TransactionClient;
const batchSize = 250;
const importTimeout = 120_000;

async function updateRecords(
  client: Transaction,
  keys: string[],
  change: (data: Prisma.JsonObject, key: string) => Prisma.InputJsonObject | undefined,
) {
  const rows = await client.boatRecord.findMany({ where: { key: { in: keys } } });
  for (const { key, payload, revision } of rows) {
    if (!payload || Array.isArray(payload) || typeof payload !== "object") continue;
    const updated = change(payload, key);
    if (!updated) continue;
    // Если редактор успел сохранить новую версию, откатываем весь импорт.
    await client.boatRecord.update({
      where: { key, revision }, data: { payload: updated, revision: { increment: 1 } },
    });
  }
}

async function restoreVesselMedia(client: Transaction) {
  for (const [slug, source] of Object.entries(galleryRepair)) {
    const managedKey = "catalog-vessels/" + slug;
    await updateRecords(client, [managedKey, "vessels/" + slug], (data, key) => {
      const payload = data as StoredGallery;
      const patch = restorePhotos(slug, source, payload, key === managedKey);
      if (slug === "montferrand" && payload.video?.split("?")[0] === "https://vkvideo.ru/video-232653947_456239024") {
        patch.video = "https://storage.yandexcloud.net/vip-boat-images/Катер Монферран vip-boat.mp4";
      }
      if (Object.keys(patch).length) return { ...data, ...patch };
    });
  }
  await updateRecords(client, ["vessels/meridian-381", "catalog-vessels/meridian-381"], ({ tourUrl, ...data }) => {
    if (typeof tourUrl === "string" && tourUrl.trim().replace(/\/+$/, "") === azimutTour.replace(/\/+$/, "")) return data;
  });
}

function parsePayload(json: string): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return JSON.parse(json) ?? Prisma.JsonNull;
}

async function importSqlite(client: Transaction, url: string) {
  const { PrismaClient: LegacyClient } = await import("@vip-boat/legacy-client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const source = new LegacyClient({
    adapter: new PrismaBetterSqlite3({ url, readonly: true, fileMustExist: true }),
  });
  try {
    // Одна транзакция чтения сохраняет согласованность записей и очереди между страницами.
    return await source.$transaction(async snapshot => {
      const { version } = await snapshot.fileFormat.findFirstOrThrow();
      if (version < 0 || version > 2) throw database.problem("DB_LEGACY");
      const tables = await snapshot.schemaObject.findMany({
        where: { type: "table", name: { in: ["records", "deliveries"] } }, select: { name: true },
      });
      const has = (name: string) => tables.some(row => row.name === name);
      if (!has("records")) {
        if (version !== 0 || has("deliveries")) throw database.problem("DB_LEGACY_INCOMPLETE");
        return null;
      }
      for (let skip = 0; ; skip += batchSize) {
        const records = await snapshot.legacyRecord.findMany({ orderBy: { key: "asc" }, skip, take: batchSize });
        if (records.length) await client.boatRecord.createMany({
          data: records.map(({ key, payload, revision }) => ({ key, payload: parsePayload(payload), revision })),
        });
        if (records.length < batchSize) break;
      }
      if (has("deliveries")) {
        for (let skip = 0; ; skip += batchSize) {
          const data = await snapshot.legacyDelivery.findMany({
            orderBy: [{ lead: "asc" }, { channel: "asc" }], skip, take: batchSize,
          });
          if (data.length) await client.delivery.createMany({ data });
          if (data.length < batchSize) break;
        }
      }
      return version;
    }, { timeout: importTimeout });
  } finally { await source.$disconnect(); }
}

async function importLegacy(client: Transaction, root: string) {
  const entries = new Set(await readdir(root));
  if (entries.has("vip-boat.sqlite")) {
    const version = await importSqlite(client, join(root, "vip-boat.sqlite"));
    if (version !== null) return version;
  }
  const pending: Prisma.BoatRecordCreateManyInput[] = [];
  async function importFile(key: string) {
    const json = await readFile(join(root, key + ".json"), "utf8");
    pending.push({ key, payload: parsePayload(json.replace(/^\uFEFF/, "")), revision: 1 });
    if (pending.length === batchSize) await client.boatRecord.createMany({ data: pending.splice(0) });
  }
  if (entries.has("media.json")) await importFile("media");
  for (const group of ["vessels", "partners", "sailing", "leads"]) {
    if (!entries.has(group)) continue;
    for (const file of await readdir(join(root, group), { withFileTypes: true }))
      if (file.isFile() && file.name.endsWith(".json")) await importFile(group + "/" + file.name.slice(0, -5));
  }
  if (pending.length) await client.boatRecord.createMany({ data: pending });
  return 0;
}

async function updateCatalogIndex(client: Transaction) {
  const key = "index/catalog-media";
  const index = await client.boatRecord.findUnique({ where: { key }, select: { payload: true } });
  if (index?.payload === catalogLibrary.digest) return;
  await client.catalogMedia.deleteMany();
  for (let i = 0; i < catalogLibrary.assets.length; i += batchSize) {
    await client.catalogMedia.createMany({ data: catalogLibrary.assets.slice(i, i + batchSize) });
  }
  await client.boatRecord.upsert({
    where: { key },
    create: { key, payload: catalogLibrary.digest, revision: 1 },
    update: { payload: catalogLibrary.digest, revision: { increment: 1 } },
  });
}

export async function migrate(client: Transaction, root: string, info: StorageInfo) {
  const version = info.version!;
  if (version === 0) {
    info.stage = "import-legacy";
    const previous = await importLegacy(client, root);
    if (previous < 2) {
      await updateRecords(client, ["sailing/pauline", "catalog-vessels/pauline"], data => {
        if (data.description === "Пример парусной прогулки на Beason 31. В кокпите удобно смотреть на залив, а в каюте есть стол и камбуз.") {
          return { ...data, description: "Pauline — парусная яхта Beason 31. Из кокпита открывается вид на залив, а в каюте есть стол и камбуз." };
        }
      });
    }
  }
  if (version < 2) {
    info.stage = "import-cruise-media";
    await updateRecords(client, ["catalog-cruises/sankt-peterburg-moskva"], data => {
      const missing = Object.entries(moscowCruiseMedia).filter(([field]) =>
        (field !== "video" || data.mediaMode === "own") && !Object.hasOwn(data, field));
      if (missing.length) return { ...data, ...Object.fromEntries(missing) };
    });
  }
  if (version < 3) {
    info.stage = "restore-vessel-media";
    await restoreVesselMedia(client);
  }
  info.stage = "catalog-index";
  await updateCatalogIndex(client);
  if (version < database.supported) {
    info.stage = "record-legacy-version";
    // Журнал остаётся на 6 для совместимости со сборками до Prisma.
    await client.legacyMigration.createMany({
      data: Array.from({ length: database.supported - version }, (_, i) => ({ version: version + i + 1 })),
    });
  }
  await client.legacyMigration.findUniqueOrThrow({ where: { version: database.supported } });
}
