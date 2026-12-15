import manifest from "../data/media.json" with { type: "json" };
import catalogOriginals from "../data/catalog-originals.json" with { type: "json" };

type Variants = Record<string, [string, number]>;
const aliases = manifest.aliases as Record<string, string>;
const images = manifest.media as unknown as Record<string, { variants: Variants; avifVariants?: Variants; source?: string }>;
const imageKeys = new Map<string, string>();
for (const [key, { variants, avifVariants, source }] of Object.entries(images)) {
  if (source) imageKeys.set(source, key);
  for (const [path] of [...Object.values(variants), ...Object.values(avifVariants ?? {})]) imageKeys.set(path, key);
}

export const cardSizes = "(max-width: 560px) 90vw, (max-width: 1100px) 45vw, 30vw";

export function photoKey(asset: string) {
  const name = asset.normalize("NFC");
  if (/^https?:\/\//i.test(name)) {
    try { const url = new URL(asset).href; return imageKeys.get(url) ?? imageKeys.get(asset) ?? url; } catch { return name; }
  }
  return Object.hasOwn(aliases, name) ? aliases[name] : imageKeys.get(name) ?? name;
}

export function fullSizePhoto(asset: string) {
  const originals: Record<string, string> = catalogOriginals;
  if (Object.hasOwn(originals, asset)) return originals[asset];
  const key = photoKey(asset);
  return Object.hasOwn(images, key) ? Object.values(images[key].variants).at(-1)![0] : asset;
}

export function responsivePhoto(asset: string, sizes: string) {
  const catalog = /^(\/media\/(?:catalog\/[a-f0-9]{24}|sale\/[a-z0-9-]+\/[a-z0-9-]+))-(\d+)x(\d+)\.webp$/.exec(asset);
  if (catalog) {
    const width = Number(catalog[2]), height = Number(catalog[3]);
    const srcSet = width > 480 ? `${catalog[1]}-480.webp 480w, ${asset} ${width}w` : `${asset} ${width}w`;
    return { src: asset, srcSet, sizes, width, height, avifSrcSet: undefined };
  }
  const key = photoKey(asset);
  if (!Object.hasOwn(images, key)) return null;
  const media = images[key];
  const variants = Object.entries(media.variants);
  const [width, [src, height]] = (variants.find(([size]) => Number(size) >= 800) || variants.at(-1))!;
  const srcSet = (entries: [string, [string, number]][]) => entries.map(([size, [path]]) => `${path} ${size}w`).join(", ");
  return {
    src, srcSet: srcSet(variants), sizes, width: Number(width), height,
    avifSrcSet: media.avifVariants && srcSet(Object.entries(media.avifVariants)),
  };
}
