import catalog from "@/data/imported-catalog.json";
import catalogImages from "@/data/imported-images.json";
import { isFleetSection, type FleetSection, type RentalVessel } from "@/data/rental";
import type { EditorialCard, EditorialSection } from "@/data/editorial";
import { photoKey } from "./media";

type SourceCard = typeof catalog[number];
const byPath = new Map(catalog.map(card => ["/" + card.section + "/" + card.slug, card]));
function localImages(urls: string[]) {
  const assets = catalogImages as Record<string, string | null>;
  return urls.flatMap(url => assets[url] ? [assets[url]!] : []);
}

export function sourceSeo(path: string) {
  return byPath.get(path)?.seo;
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
    const images = uniquePhotos([...(seed?.images ?? []), ...localImages(card.images)]);
    const interiorImages = uniquePhotos([...(seed?.interiorImages ?? []), ...localImages(card.images.filter(src => /(?:салон|кают|интерьер|salon|cabin)/i.test(src)))]);
    rows.set(card.slug, {
      ...seed, section, slug: card.slug, href: "/" + section + "/" + card.slug,
      name: card.name, description: card.description, bodyRu: card.body, faqRu: card.faqRu, specifications: card.attributes ?? [],
      price: card.price!, priceOld: card.priceOld ?? null, capacity: card.capacity!, length: card.length || seed?.length || "",
      amenities: card.amenities?.length ? card.amenities : seed?.amenities ?? [], images, interiorImages,
      video: seed?.video || card.video,
      tourUrl: seed?.tourUrl || card.tourUrl,
      pier: seed?.pier ?? card.pier,
    });
  }
  return [...rows.values()];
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
  return {
    ...seed, slug: card.slug, name, image: seed?.image || photos[0],
    description: { ru: card.description.length > 30 || !seed ? card.description : seed.description.ru, en: seed?.description.en ?? en, zh: seed?.description.zh ?? zh },
    bodyRu: card.body, faqRu: card.faqRu, specifications: card.attributes ?? [], priceFrom: card.price,
    ...(card.section === "cruises" ? { placePhotos: uniquePhotos([...(seed?.placePhotos ?? []), ...photos]) } : { photos }),
    video: seed?.video || card.video,
  };
}

export function importedPrograms(section: EditorialSection, existing: EditorialCard[]) {
  const rows = new Map(existing.map(item => [item.slug, item]));
  for (const card of catalog) {
    if (card.section === section) rows.set(card.slug, program(card, rows.get(card.slug)));
  }
  return [...rows.values()];
}
