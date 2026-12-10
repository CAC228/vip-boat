import catalog from "@/data/imported-catalog.json";
import fleetOrder from "@/data/fleet-order.json";
import catalogImages from "@/data/imported-images.json";
import catalogDocuments from "@/data/imported-documents.json";
import type { CatalogCopy } from "@/data/types";
import { isFleetSection, type FleetSection, type RentalVessel } from "@/data/rental";
import type { EditorialCard, EditorialSection } from "@/data/editorial";
import { photoKey } from "./media";

type SourceCard = typeof catalog[number];
const byPath = new Map(catalog.map(card => ["/" + card.section + "/" + card.slug, card]));
function localImages(urls: string[]) {
  const assets = catalogImages as Record<string, string | null>;
  return urls.flatMap(url => assets[url] ? [assets[url]!] : []);
}

const documents: Record<string, string> = catalogDocuments;
function importedCopy(card: SourceCard): CatalogCopy {
  const bodyRu = card.body.replace(/(!\[[^\]\n]*\]\()(embedded:[a-f0-9]{64})\)/g, (_, start, src: string) => {
    const [image] = localImages([src]);
    return image ? start + image + ")" : "";
  });
  return {
    bodyRu, faqRu: card.faqRu, specifications: card.attributes ?? [],
    materials: card.materials?.map(({ title, text, photo, href }) => ({
      title, text: text.trim(), photo: localImages([photo])[0], href: documents[href] || href || undefined,
    })),
    guestReviews: card.guestReviews,
  };
}

const sourceFilters: Record<string, string> = {
  "с флай бриджем": "flybridge", "входят в каналы": "river", "с каютой": "cabin",
  "Венецианские": "venetian", "Современный": "modern", "боурайдер": "bowrider",
};

export function sourceSeo(path: string) {
  return byPath.get(path)?.seo;
}

export function sourceProductSchema(path: string) {
  return byPath.get(path)?.schemaProduct;
}

function uniquePhotos(photos: string[]) {
  const found = new Map<string, string>();
  for (const asset of photos) {
    const key = photoKey(asset);
    if (!found.has(key)) found.set(key, asset);
  }
  return [...found.values()];
}

export function importedFleet(section: FleetSection, existing: RentalVessel[]) {
  const rows = new Map(existing.map(vessel => [vessel.slug, vessel]));
  for (const card of catalog) {
    if (card.section !== section || !isFleetSection(card.section)) continue;
    const seed = rows.get(card.slug);
    const images = uniquePhotos([...localImages(card.images), ...(seed?.images ?? [])]);
    const inside = new Set([...(seed?.interiorImages ?? []), ...localImages(card.images.filter(src => /(?:салон|кают|интерьер|salon|cabin)/i.test(src)))].map(photoKey));
    const interiorImages = images.filter(asset => inside.has(photoKey(asset)));
    const tags = (card.searchTags ?? []).flatMap(tag => sourceFilters[tag] ? [sourceFilters[tag]] : []);
    rows.set(card.slug, {
      ...seed, section, slug: card.slug, href: "/" + section + "/" + card.slug,
      ...importedCopy(card), name: card.name, description: card.description,
      catalogRating: card.catalogRating, companyReviews: card.companyReviews,
      price: card.price!, priceOld: card.priceOld ?? null, capacity: card.capacity!, length: card.length || seed?.length || "",
      amenities: card.amenities?.length ? card.amenities : seed?.amenities ?? [], images, interiorImages,
      tags: [...new Set([...tags, ...(seed?.tags ?? [])])],
      video: card.video || seed?.video,
      tourUrl: card.tourUrl || seed?.tourUrl,
      pier: card.pier ?? seed?.pier,
    });
  }
  const slugs = (fleetOrder as Partial<Record<FleetSection, string[]>>)[section] ?? [];
  const ranks = new Map(slugs.map((slug, index) => [slug, index]));
  return [...rows.values()].sort((a, b) => (ranks.get(a.slug) ?? slugs.length) - (ranks.get(b.slug) ?? slugs.length));
}

// The legacy catalog is in Russian. Keep translations for existing programs and provide names for new ones.
const programNames: Record<string, [string, string]> = {
  "boat-date": ["Romantic motorboat trip", "浪漫快艇之旅"], "yacht-date": ["Romantic yacht trip", "浪漫游艇之旅"],
  "raising-bridges-by-boat": ["Drawbridges by motorboat", "乘快艇观赏开桥"], "navy-day-fireworks": ["Navy Day fireworks", "海军节烟花"],
  "swadebnay-fotosessiya-na-yachte": ["Wedding photography on a yacht", "游艇婚纱摄影"], "fotosessiya-na-katere": ["Motorboat photo shoot", "快艇摄影"],
  "politruk-bocharov": ["Cruises aboard Politruk Bocharov", "博恰罗夫号邮轮之旅"], kizhi: ["St Petersburg to Kizhi", "圣彼得堡至基日岛"],
  valaam: ["St Petersburg to Valaam", "圣彼得堡至瓦拉姆岛"],
};

function program(card: SourceCard, seed?: EditorialCard): EditorialCard {
  const [en, zh] = programNames[card.slug] ?? [card.name, card.name];
  const name = { ru: card.name, en: seed?.name.en ?? en, zh: seed?.name.zh ?? zh };
  const photos = uniquePhotos(localImages(card.images));
  const copy = importedCopy(card);
  return {
    ...seed, ...copy, slug: card.slug, name, image: photos[0] || seed!.image,
    bodyRu: copy.bodyRu || (seed?.description.ru !== card.description ? seed?.description.ru : undefined),
    description: { ru: card.description, en: seed?.description.en ?? en, zh: seed?.description.zh ?? zh },
    priceFrom: card.price, priceOld: card.priceOld, capacity: card.capacity,
    ...(card.section === "cruises" ? { placePhotos: uniquePhotos([...photos, ...(seed?.placePhotos ?? [])]), pier: card.pier ?? seed?.pier } : { photos }),
    video: card.video || seed?.video,
  };
}

export function importedPrograms(section: EditorialSection, existing: EditorialCard[]) {
  const rows = new Map(existing.map(item => [item.slug, item]));
  for (const card of catalog) {
    if (card.section === section) rows.set(card.slug, program(card, rows.get(card.slug)));
  }
  return [...rows.values()];
}
