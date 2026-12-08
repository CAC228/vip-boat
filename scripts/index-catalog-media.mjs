import { createHash } from "node:crypto";
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const json = async name => JSON.parse(await readFile(join(root, "src/data", name + ".json"), "utf8"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const [cards, imported, originals, manifest] = await Promise.all(["imported-catalog", "imported-images", "imported-originals", "media"].map(json));
const entries = new Map();
const types = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml" };

function include(asset, name, owner) {
  if (!asset) return;
  const variants = manifest.media[asset];
  const files = variants ? Object.values(variants.variants).map(([file]) => file) : [asset];
  const url = files.at(-1);
  if (!url.startsWith("/media/")) throw Error("Unknown catalog photo " + asset);
  const entry = entries.get(url) ?? { url, name, owners: new Set(), files: new Set(), originalHash: null };
  if (owner) entry.owners.add(owner);
  for (const file of files) entry.files.add(file);
  for (const [file] of Object.values(variants?.avifVariants ?? {})) entry.files.add(file);
  if (originals[url]) entry.files.add(originals[url]);
  const converted = /^\/media\/catalog\/([a-f0-9]{24})-(\d+)x\d+\.webp$/.exec(url);
  if (converted) {
    // The importer names each photograph after the original bytes, before conversion.
    entry.originalHash = converted[1];
    if (Number(converted[2]) > 480) entry.files.add("/media/catalog/" + converted[1] + "-480.webp");
  }
  entries.set(url, entry);
}

function sourceName(source, owner) {
  return source.startsWith("embedded:") ? (owner || "Иллюстрация каталога") : decodeURIComponent(basename(new URL(source).pathname)).normalize("NFC");
}
for (const card of cards) {
  for (const source of [...card.images, ...(card.materials ?? []).map(item => item.photo).filter(Boolean)]) {
    include(imported[source], sourceName(source, card.name), card.name);
  }
}
for (const [source, asset] of Object.entries(imported)) include(asset, sourceName(source));
for (const [key, media] of Object.entries(manifest.media)) include(key, media.source ? sourceName(media.source) : key);
for (const file of (await readdir(join(root, "public/media/showcase"))).sort()) {
  if (types[extname(file)]) include("/media/showcase/" + file, file);
}

const rows = new Map();
for (const entry of entries.values()) {
  const primary = await readFile(join(root, "public", entry.url));
  const digest = sha(primary);
  const owner = [...entry.owners][0];
  const name = owner && !entry.name.toLowerCase().includes(owner.toLowerCase()) ? owner + " · " + entry.name : entry.name;
  const row = rows.get(digest) ?? { url: entry.url, name, type: types[extname(entry.url)], bytes: primary.length, hashes: new Set(), titles: new Set() };
  if (!row.type) throw Error("Unexpected catalog media format " + entry.url);
  for (const title of entry.owners) row.titles.add(title);
  if (entry.originalHash) row.hashes.add(entry.originalHash);
  for (const file of entry.files) row.hashes.add(file === entry.url ? digest : sha(await readFile(join(root, "public", file))));
  rows.set(digest, row);
}
const assets = [...rows.values()].map(({ hashes, titles, ...asset }) => ({
  ...asset, hashes: [...hashes].sort(), titles: [...titles].sort().join(" "),
})).sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
const contents = assets.map(asset => JSON.stringify(asset)).join(",\n");
const output = join(root, "src/data/catalog-library.json");
await writeFile(output + ".tmp", '{"digest":"' + sha(contents) + '","assets":[\n' + contents + '\n]}\n');
await rename(output + ".tmp", output);
console.log("Indexed", assets.length, "catalog photographs.");
