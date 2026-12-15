import { cache } from "react";
import type { CatalogCopy, LocalizedCopy } from "@/data/types";
import { isFleetSection, type FleetSection, type RentalVessel } from "@/data/rental";
import type { EditorialCard, EditorialSection } from "@/data/editorial";
import { photoKey } from "./media";
import { catalogInteriors } from "./vessel-photos";
import { listJson, readJson } from "./store";
import manualTranslations from "@/data/catalog-translations-manual.json";

type SchemaProperty = { "@type"?: string; name: string; value: string };
export type CatalogCard = {
  position: number;
  sourcePath: string;
  section: string;
  slug: string;
  name: string;
  description: string;
  body: string;
  images: string[];
  attributes?: string[];
  faqRu?: string;
  materials?: { title: string; text: string; photo?: string; href?: string }[];
  pier?: { name: string; lat: number; lon: number };
  price?: number;
  priceOld?: number;
  capacity?: number;
  catalogRating?: number;
  companyReviews?: boolean;
  length?: string;
  amenities?: string[];
  searchTags?: string[];
  seo?: { title?: string; description?: string };
  schemaProduct?: Record<string, unknown> & { additionalProperty: SchemaProperty[] };
  video?: string;
  tourUrl?: string;
  guestReviews?: CatalogCopy["guestReviews"];
  en?: LocalizedCopy;
  zh?: LocalizedCopy;
};

export type CardTranslation = { path: string; en?: LocalizedCopy; zh?: LocalizedCopy };

const refusal = /языков\S* модел|не облада\S* собственн\S* мнени|не транслиру\S* мнени|ответ сгенерирован/i;
const chineseTypes: [RegExp, string][] = [[/\s+sailing yacht$/i, " 帆船"], [/\s+motorboat$/i, " 快艇"], [/\s+riverboat$/i, " 游船"], [/\s+yacht$/i, " 游艇"]];

function cleanCopy(copy: LocalizedCopy | undefined, language: "en" | "zh", english?: LocalizedCopy) {
  if (!copy) return undefined;
  const clean: LocalizedCopy = {};
  for (const [field, value] of Object.entries(copy) as [keyof LocalizedCopy, LocalizedCopy[keyof LocalizedCopy]][]) {
    const text = Array.isArray(value) ? value.join("\n") : value ?? "";
    if (refusal.test(text)) continue;
    if (language === "zh" && field === "name" && /[а-яё]/i.test(text)) {
      const rule = english?.name && !/[а-яё]/i.test(english.name) && chineseTypes.find(([pattern]) => pattern.test(english.name!));
      if (rule) clean.name = english!.name!.replace(rule[0], rule[1]);
      continue;
    }
    Object.assign(clean, { [field]: value });
  }
  return Object.keys(clean).length ? clean : undefined;
}

export const catalogSource = cache(async () => {
  const [rows, order, translations] = await Promise.all([
    listJson<string>("source-catalog"),
    readJson<string | null>("source-catalog-order", null),
    listJson<CardTranslation>("source-translation"),
  ]);
  const translated = new Map(translations.map(item => [item.path, item]));
  const cards = rows.map(row => JSON.parse(row) as CatalogCard).sort((a, b) => a.position - b.position)
    .map(card => {
      const path = "/" + card.section + "/" + card.slug;
      const translation = (manualTranslations as Record<string, Omit<CardTranslation, "path">>)[path] ?? translated.get(path);
      if (!translation) return card;
      const en = cleanCopy(translation.en, "en");
      return { ...card, en, zh: cleanCopy(translation.zh, "zh", en) };
    });
  const byPath = new Map(cards.map(card => ["/" + card.section + "/" + card.slug, card]));
  const fleetOrder = (order ? JSON.parse(order) : {}) as Partial<Record<FleetSection, string[]>>;
  return { cards, byPath, fleetOrder };
});

function catalogCopy(card: CatalogCard): CatalogCopy {
  return {
    bodyRu: card.body, faqRu: card.faqRu, specifications: card.attributes ?? [],
    materials: card.materials?.map(({ title, text, photo, href }) => ({ title, text: text.trim(), photo, href })),
    guestReviews: card.guestReviews,
    ...(card.en && { en: card.en }),
    ...(card.zh && { zh: card.zh }),
  };
}

function articleCopy(copy?: LocalizedCopy): LocalizedCopy | undefined {
  if (!copy) return undefined;
  const { body, faq, specifications } = copy;
  return { body, faq, specifications };
}

const sourceFilters: Record<string, string> = {
  "с флай бриджем": "flybridge", "входят в каналы": "river", "с каютой": "cabin",
  "Венецианские": "venetian", "Современный": "modern", "боурайдер": "bowrider",
};

export async function sourceSeo(path: string) {
  return (await catalogSource()).byPath.get(path)?.seo;
}

export async function sourceProductSchema(path: string) {
  return (await catalogSource()).byPath.get(path)?.schemaProduct;
}

function uniquePhotos(photos: string[]) {
  const found = new Map<string, string>();
  for (const asset of photos) {
    const key = photoKey(asset);
    if (!found.has(key)) found.set(key, asset);
  }
  return [...found.values()];
}

export async function sourceFleet(section: FleetSection, existing: RentalVessel[]) {
  const { cards, fleetOrder } = await catalogSource();
  const rows = new Map(existing.map(vessel => [vessel.slug, vessel]));
  for (const card of cards) {
    if (card.section !== section || !isFleetSection(card.section)) continue;
    const seed = rows.get(card.slug);
    const images = uniquePhotos([...card.images, ...(seed?.images ?? [])]);
    const interiorImages = catalogInteriors(card.slug, images, seed?.interiorImages);
    const tags = (card.searchTags ?? []).flatMap(tag => sourceFilters[tag] ? [sourceFilters[tag]] : []);
    rows.set(card.slug, {
      ...seed, section, slug: card.slug, href: "/" + section + "/" + card.slug,
      ...catalogCopy(card), name: card.name, description: card.description,
      catalogRating: card.catalogRating, companyReviews: card.companyReviews,
      price: card.price!, priceOld: card.priceOld ?? null, capacity: card.capacity!, length: card.length || seed?.length || "",
      amenities: card.amenities?.length ? card.amenities : seed?.amenities ?? [], images, interiorImages,
      tags: [...new Set([...tags, ...(seed?.tags ?? [])])],
      video: card.video || seed?.video,
      tourUrl: card.tourUrl || seed?.tourUrl,
      pier: card.pier ?? seed?.pier,
    });
  }
  const slugs = fleetOrder[section] ?? [];
  const ranks = new Map(slugs.map((slug, index) => [slug, index]));
  return [...rows.values()].sort((a, b) => (ranks.get(a.slug) ?? slugs.length) - (ranks.get(b.slug) ?? slugs.length));
}

const programNames: Record<string, [string, string]> = {
  "boat-date": ["Romantic motorboat trip", "浪漫快艇之旅"], "yacht-date": ["Romantic yacht trip", "浪漫游艇之旅"],
  "raising-bridges-by-boat": ["Drawbridges by motorboat", "乘快艇观赏开桥"], "navy-day-fireworks": ["Navy Day fireworks", "海军节烟花"],
  "swadebnay-fotosessiya-na-yachte": ["Wedding photography on a yacht", "游艇婚纱摄影"], "fotosessiya-na-katere": ["Motorboat photo shoot", "快艇摄影"],
  "politruk-bocharov": ["Cruises aboard Politruk Bocharov", "博恰罗夫号邮轮之旅"], kizhi: ["St Petersburg to Kizhi", "圣彼得堡至基日岛"],
  valaam: ["St Petersburg to Valaam", "圣彼得堡至瓦拉姆岛"],
};

function program(card: CatalogCard, seed?: EditorialCard): EditorialCard {
  const [en, zh] = programNames[card.slug] ?? [card.name, card.name];
  const name = { ru: card.name, en: seed?.name.en ?? card.en?.name ?? en, zh: seed?.name.zh ?? card.zh?.name ?? zh };
  const photos = uniquePhotos(card.images);
  const copy = { ...catalogCopy(card), en: articleCopy(card.en), zh: articleCopy(card.zh) };
  return {
    ...seed, ...copy, slug: card.slug, name, image: photos[0] || seed!.image,
    bodyRu: copy.bodyRu || (seed?.description.ru !== card.description ? seed?.description.ru : undefined),
    description: { ru: card.description, en: seed?.description.en ?? card.en?.description ?? en, zh: seed?.description.zh ?? card.zh?.description ?? "" },
    priceFrom: card.price, priceOld: card.priceOld, capacity: card.capacity,
    ...(card.section === "cruises" ? { placePhotos: uniquePhotos([...photos, ...(seed?.placePhotos ?? [])]), pier: card.pier ?? seed?.pier } : { photos }),
    video: card.video || seed?.video,
  };
}

export async function sourcePrograms(section: EditorialSection, existing: EditorialCard[]) {
  const { cards } = await catalogSource();
  const rows = new Map(existing.map(item => [item.slug, item]));
  for (const card of cards) {
    if (card.section === section) rows.set(card.slug, program(card, rows.get(card.slug)));
  }
  return [...rows.values()];
}
