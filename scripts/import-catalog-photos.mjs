import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
if (!process.argv[2]) throw Error("Usage: node scripts/import-catalog-photos.mjs <cache-directory> [--refresh | --offline] [--pages <catalog-cache>]");
const cache = resolve(process.argv[2]);
const pagesOption = process.argv.indexOf("--pages");
const sourcePages = pagesOption >= 0 ? resolve(process.argv[pagesOption + 1]) : resolve(cache, "../pages");
const offline = process.argv.includes("--offline");
const refresh = process.argv.includes("--refresh");
if (offline && refresh) throw Error("Choose either --offline or --refresh.");
const out = join(root, "public/media/catalog");
const documents = join(root, "public/media/catalog-documents");
const manifest = JSON.parse(await readFile(join(root, "src/data/media.json"), "utf8"));
const cards = JSON.parse(await readFile(join(root, "src/data/imported-catalog.json"), "utf8"));
const existing = new Map(Object.entries(manifest.media).filter(([, m]) => m.source).map(([key, m]) => [new URL(m.source).href, key]));
const materials = cards.flatMap(card => card.materials ?? []);
const urls = [...new Set([...cards.flatMap(p => p.images), ...materials.map(m => m.photo).filter(Boolean)])].sort();
const pdfUrls = [...new Set(materials.map(m => m.href).filter(href => href?.toLowerCase().endsWith(".pdf")))].sort();
await Promise.all([cache, out, documents].map(folder => mkdir(folder, { recursive: true })));
const index = new Map();
const failures = [];
const processed = new Map();
const originals = new Map();
const missing = new Set();
const missingFile = join(cache, "unavailable.json");
const previousMissing = offline ? new Set(JSON.parse(await readFile(missingFile, "utf8").catch(e => {
  if (e.code === "ENOENT") return "[]";
  throw e;
}))) : new Set();
const hash = data => createHash("sha256").update(data).digest("hex").slice(0, 24);
async function getBytes(url, extension = ".img") {
  const local = join(cache, hash(url) + extension);
  if (!refresh) {
    try {
      return await readFile(local);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (offline) {
    if (previousMissing.has(url)) return null;
    throw Error("Missing cached source " + url);
  }
  let error;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) throw Error("HTTP " + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(local, bytes);
      return bytes;
    } catch (cause) {
      error = cause;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw error;
}
async function writeVariant(filename, bytes, directory = out) {
  const file = join(directory, filename);
  try {
    if ((await readFile(file)).equals(bytes)) return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
async function writeVariants(id, bytes) {
  const { data, info } = await sharp(bytes).rotate()
    .resize({ width: 1440, height: 1440, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 79, effort: 3 }).toBuffer({ resolveWithObject: true });
  const filename = id + "-" + info.width + "x" + info.height + ".webp";
  await writeVariant(filename, data);
  if (info.width > 480) {
    const thumb = await sharp(bytes).rotate().resize({ width: 480, withoutEnlargement: true })
      .webp({ quality: 74, effort: 3 }).toBuffer();
    await writeVariant(id + "-480.webp", thumb);
  }
  return "/media/catalog/" + filename;
}
async function convert(source) {
  if (/^embedded:[a-f0-9]{64}$/.test(source)) {
    const bytes = await readFile(join(sourcePages, "embedded", source.slice(9)));
    if (createHash("sha256").update(bytes).digest("hex") !== source.slice(9)) throw Error("Embedded photograph checksum mismatch");
    const preview = await converted(bytes);
    const { format } = await sharp(bytes).metadata();
    if (!["png", "jpeg", "webp", "gif", "avif"].includes(format)) throw Error("Unsupported catalog illustration: " + format);
    const filename = hash(bytes) + "-original." + format;
    await writeVariant(filename, bytes);
    originals.set(preview, "/media/catalog/" + filename);
    index.set(source, preview);
    return;
  }
  const url = new URL(source);
  if (url.protocol !== "https:" || url.host !== "storage.yandexcloud.net") throw Error("Unexpected image origin " + url.host);
  const known = existing.get(url.href) || manifest.aliases[decodeURIComponent(url.pathname.split("/").pop()).normalize("NFC")];
  if (known) {
    index.set(source, known);
    return;
  }
  const bytes = await getBytes(url.href);
  if (!bytes) {
    missing.add(url.href);
    index.set(source, null);
    return;
  }
  index.set(source, await converted(bytes));
}
function converted(bytes) {
  const id = hash(bytes);
  if (!processed.has(id)) processed.set(id, writeVariants(id, bytes));
  return processed.get(id);
}
let next = 0;
async function worker() {
  while (next < urls.length) {
    const source = urls[next++];
    try {
      await convert(source);
    } catch (error) {
      failures.push({ source, reason: String(error) });
    }
    const completed = index.size + failures.length;
    if (completed % 150 === 0) console.log(completed, "/", urls.length);
  }
}
await Promise.all(Array.from({ length: 5 }, worker));
await writeFile(join(cache, "failures.json"), JSON.stringify(failures, null, 2));
if (failures.length) throw Error(failures.length + " photos failed. Inspect failures.json before replacing the image index.");
for (const card of cards) {
  if (!card.images.some(url => index.get(url))) throw Error("No usable photograph for " + card.sourcePath);
}
await writeFile(missingFile, JSON.stringify([...missing].sort(), null, 2) + "\n");
const ordered = Object.fromEntries(urls.map(url => [url, index.get(url)]));
const menus = {};
for (const source of pdfUrls) {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.host !== "storage.yandexcloud.net") throw Error("Unexpected PDF origin");
  const bytes = await getBytes(url.href, ".pdf");
  if (!bytes || bytes.subarray(0, 5).toString() !== "%PDF-") throw Error("Unavailable catalog PDF: " + source);
  const filename = hash(bytes) + ".pdf";
  await writeVariant(filename, bytes, documents);
  menus[source] = "/media/catalog-documents/" + filename;
}
const fullSize = Object.fromEntries([...originals].sort(([a], [b]) => a.localeCompare(b)));
for (const [file, contents] of [["imported-images.json", ordered], ["imported-documents.json", menus], ["imported-originals.json", fullSize]]) {
  const target = join(root, "src/data", file);
  await writeFile(target + ".tmp", JSON.stringify(contents, null, 2) + "\n");
  await rename(target + ".tmp", target);
}
console.log("Verified", pdfUrls.length, "PDF menus.");
console.log("Available:", index.size - missing.size, "photographs. Unavailable at the source:", missing.size);
await import("./index-catalog-media.mjs");
