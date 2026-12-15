import { cache } from "react";
import { internationalHome } from "@/data/pages";
import { showcaseText } from "@/data/showcase-copy";
import { restoreHeroSlide } from "./hero-media";
import { fleetSections, fleet, type FleetSection, type RentalVessel } from "@/data/rental";
import { mediaExamples, partnerExamples, sailingExamples, vesselExamples } from "@/data/showcase";
import type { LocalizedCopy, VesselDeckPlan, VesselDescriptionBlock } from "@/data/types";
import type { Language } from "@/data/locale";
import { foreignLanding, translatedRows, withDefaultTranslations, type ForeignLanding } from "@/i18n/landing";
import { managedRows, mergeRows, settings, type Managed } from "./managed";
import { editorial, type EditorialCard, type EditorialSection } from "@/data/editorial";
import { saleListings, site, manifesto, reasons, reviews, vessels, occasions, sale, type SaleListing } from "@/data/site";
import { photoKey } from "./media";
import { gallerySelection } from "./vessel-photos";
import { sourceFleet, sourceOrder, sourcePrograms } from "./catalog-source";
import { collection, listJson, readJson, record } from "./store";
import { applyFleetOrder, readFleetOrder, salesCatalog, type OrderedCatalog } from "./fleet-order";

export type Pier = { name: string; lat: number; lon: number };
export type VesselMedia = {
  slug: string;
  tags: string[];
  photos: string[];
  replacePhotos?: boolean;
  interiorPhotos?: string[];
  previewVideo?: string;
  video?: string;
  tourUrl?: string;
  pierVideo?: string;
  seo?: RentalVessel["seo"];
  descriptionBlocks?: VesselDescriptionBlock[];
  deckPlans?: VesselDeckPlan[];
  pier?: Pier | null;
};
export type SailingListing = {
  slug: string;
  name: string;
  description: string;
  length: string;
  capacity: number;
  price: number;
  images: string[];
  en?: LocalizedCopy;
  zh?: LocalizedCopy;
};
export type Partner = {
  slug: string;
  name: string;
  description: string;
  photos: string[];
  video?: string;
  menus: { banquet?: string; reception?: string; lunch?: string };
  en?: { name?: string; description?: string };
  zh?: { name?: string; description?: string };
};
export function partnerText(partner: Partner, language: "ru" | "en" | "zh") {
  const english = language === "ru" ? undefined : partner[language];
  return {
    name: english?.name?.trim() || partner.name,
    description: english?.description?.trim() || showcaseText(partner.description, language),
  };
}
export type MediaSettings = {
  social?: string;
  reels?: string[];
  reviews?: string;
  cruisePhotos?: string[];
  cruiseVideo?: string;
  documents?: Record<string, string>;
};

async function editableCollection<T extends { slug: string }>(key: string, examples: T[]) {
  const entries = new Map(examples.map(item => [item.slug, item]));
  for (const saved of await listJson<T>(key)) {
    entries.set(saved.slug, { ...entries.get(saved.slug), ...saved });
  }
  return Array.from(entries.values());
}

function filledCopy(copy?: LocalizedCopy) {
  return Boolean(copy && Object.values(copy).some(value => Array.isArray(value) ? value.length : typeof value === "string" && value.trim()));
}
function ownOrSource(own?: LocalizedCopy, source?: LocalizedCopy) {
  return filledCopy(own) ? own : source;
}
function realText(value: string | undefined, placeholder: string | undefined) {
  return value?.trim() && value !== placeholder ? value : undefined;
}
export function vesselShownIn(vessel: RentalVessel, language: Language) {
  return language !== "zh" || Boolean(vessel.zh?.description?.trim());
}
export function programShownIn(item: EditorialCard, language: Language) {
  return language !== "zh" || Boolean(item.description.zh?.trim());
}

const savedVesselMedia = cache(() => listJson<VesselMedia>("vessels"));
const oldSailing = cache(() => editableCollection("sailing", sailingExamples));
export const partnerRows = cache(async () => managedRows("partners", await editableCollection("partners", partnerExamples)));
export const readPartners = cache(async () => (await partnerRows()).filter(item => item.published));
export const readMediaSettings = cache(async () => settings("media", { ...mediaExamples, ...await readJson<MediaSettings>("media", {}) }));

const sections = Object.keys(fleetSections) as FleetSection[];
type SavedVessel = RentalVessel & { published: boolean };
const savedVessels = cache(() => collection<SavedVessel>("catalog-vessels"));

// После переноса в другую категорию переводы и материалы остаются у исходной записи.
const originalSections = cache(async () => {
  const [order, sailing] = await Promise.all([sourceOrder(), oldSailing()]);
  const index = new Map<string, FleetSection>();
  for (const section of sections) {
    for (const slug of order[section] ?? []) index.set(slug, section);
    for (const boat of fleet[section]) index.set(boat.slug, section);
  }
  for (const boat of sailing) index.set(boat.slug, "arenda-parusnyh-yacht");
  return { index, order, sailing };
});

const originalFleet = cache(async (
  section: FleetSection, { order, sailing }: Awaited<ReturnType<typeof originalSections>>, updates: VesselMedia[], slug?: string,
) => {
  const matches = (item: { slug: string }) => !slug || item.slug === slug;
  const vessels: RentalVessel[] = section === "arenda-parusnyh-yacht"
    ? sailing.filter(matches).map(vessel => ({ ...vessel, section, href: "/" + section + "/" + vessel.slug, amenities: [], priceOld: null }))
    : await sourceFleet(section, fleet[section].filter(matches), order[section] ?? [], slug);
  const bySlug = new Map(updates.map(item => [item.slug, item]));
  return vessels.map((vessel) => {
    const example = vesselExamples.find(item => item.slug === vessel.slug);
    const saved = bySlug.get(vessel.slug);
    if (!example && !saved) return vessel;
    const update = { ...example, ...saved };
    const inheritedInterior = update.replacePhotos ? [] : vessel.interiorImages ?? [];
    const photos = new Map<string, string>();
    const inheritedPhotos = update.replacePhotos ? [] : vessel.images;
    for (const asset of [...inheritedPhotos, ...(update.photos ?? []), ...(update.interiorPhotos ?? [])]) {
      const key = photoKey(asset);
      if (!photos.has(key)) photos.set(key, asset);
    }
    const images = Array.from(photos.values());
    return {
      ...vessel,
      tags: saved?.tags ?? [...new Set([...(vessel.tags ?? []), ...(example?.tags ?? [])])],
      images,
      interiorImages: gallerySelection(images, [...inheritedInterior, ...(update.interiorPhotos ?? [])]),
      previewVideo: update.previewVideo,
      video: update.video ?? vessel.video,
      tourUrl: saved?.tourUrl ?? vessel.tourUrl ?? example?.tourUrl,
      pier: saved?.pier === null ? undefined : saved?.pier ?? vessel.pier ?? example?.pier ?? undefined,
      materials: example?.video && example.video !== vessel.video && vessel.video
        ? [...(vessel.materials ?? []), { title: "Исходный видеообзор", href: vessel.video }] : vessel.materials,
      pierVideo: update.pierVideo,
      seo: update.seo ?? vessel.seo,
      descriptionBlocks: update.descriptionBlocks,
      deckPlans: update.deckPlans,
    };
  });
});

function restoreVessel(item: Managed<RentalVessel>, seed?: RentalVessel) {
  return { ...item, bodyRu: item.bodyRu ?? seed?.bodyRu, faqRu: item.faqRu ?? seed?.faqRu, specifications: item.specifications ?? seed?.specifications,
    interiorImages: item.interiorImages ?? gallerySelection(item.images, seed?.interiorImages),
    catalogRating: item.catalogRating === undefined ? seed?.catalogRating : item.catalogRating,
    companyReviews: item.companyReviews ?? seed?.companyReviews,
    materials: item.materials ?? seed?.materials, guestReviews: item.guestReviews ?? seed?.guestReviews,
    en: ownOrSource(item.en, seed?.en), zh: ownOrSource(item.zh, seed?.zh),
    seo: seed?.seo, href: "/" + item.section + "/" + item.slug };
}

export const vesselBySlug = cache(async (slug: string) => {
  const [originals, saved, media] = await Promise.all([
    originalSections(), record<SavedVessel>("catalog-vessels/" + slug), record<VesselMedia>("vessels/" + slug),
  ]);
  const section = originals.index.get(slug);
  const seed = section && (await originalFleet(section, originals, media ? [media.value] : [], slug))[0];
  const item = saved ? { ...saved.value, revision: saved.revision } : seed && { ...seed, published: true, revision: 0 };
  return item && restoreVessel(item, seed);
});

export const vesselRows = cache(async (section?: FleetSection) => {
  const [originals, saved, media] = await Promise.all([originalSections(), savedVessels(), savedVesselMedia()]);
  const needed = new Set(section ? [section] : sections);
  if (section) {
    for (const { value } of saved) {
      const original = originals.index.get(value.slug);
      if (value.section === section && original) needed.add(original);
    }
  }
  const seeds = (await Promise.all(sections.filter(key => needed.has(key)).map(key => originalFleet(key, originals, media)))).flat();
  const original = new Map(seeds.map(item => [item.slug, item]));
  return mergeRows(seeds, saved)
    .filter(item => !section || item.section === section)
    .map(item => restoreVessel(item, original.get(item.slug)));
});

async function orderedFleet(section: FleetSection, rows: Promise<Managed<RentalVessel>[]>, language?: Language) {
  const [items, saved] = await Promise.all([rows, readFleetOrder(section)]);
  const published = items.filter(v => v.section === section && v.published && (!language || vesselShownIn(v, language)));
  return saved ? applyFleetOrder(published, saved.value) : published;
}

export const fleetContent = cache((section: FleetSection, language?: Language) =>
  orderedFleet(section, vesselRows(section), language));

export const fleetGroups = cache(() => {
  const rows = vesselRows();
  return Promise.all(sections.map(section => orderedFleet(section, rows)));
});

export const readSailing = cache(() => fleetContent("arenda-parusnyh-yacht"));
export const editorialRows = cache(async (section: EditorialSection) => {
  const seeds = await sourcePrograms(section, editorial[section].items);
  const rows = await managedRows(section, seeds);
  return rows.map(saved => {
    const seed = seeds.find(item => item.slug === saved.slug);
    const row = {
      ...(saved.revision && !("bodyRu" in saved) && seed && { bodyRu: seed.bodyRu, faqRu: seed.faqRu, specifications: seed.specifications, photos: seed.photos, priceFrom: seed.priceFrom }),
      ...(saved.revision && !("materials" in saved) && seed && { capacity: seed.capacity, priceOld: seed.priceOld, materials: seed.materials, guestReviews: seed.guestReviews }),
      ...saved,
    };
    if (seed && saved.revision) Object.assign(row, {
      en: ownOrSource(saved.en, seed.en), zh: ownOrSource(saved.zh, seed.zh),
      description: {
        ...row.description,
        en: realText(row.description.en, row.name.en) ?? seed.description.en,
        zh: realText(row.description.zh, row.name.zh) ?? seed.description.zh,
      },
    });
    if (section === "cruises" && row.mediaMode === undefined && row.revision > 0) return { ...row, mediaMode: "shared" as const };
    if (section !== "routes") return row;
    return { ...row, video: row.video ?? seed?.video, routeMap: row.routeMap ?? seed?.routeMap };
  });
});
export const editorialContent = cache(async (section: EditorialSection, language?: Language) => ({
  ...editorial[section], items: (await editorialRows(section)).filter(item => item.published && (!language || programShownIn(item, language))),
}));
export const saleRows = cache(async () => managedRows("sales", saleListings.map((item, index) => ({ ...item, slug: "sale-" + (index + 1) }))));
export const saleContent = cache(async () => {
  const [rows, saved] = await Promise.all([saleRows(), readFleetOrder(salesCatalog)]);
  const published = rows.filter(row => row.published);
  return saved ? applyFleetOrder(published, saved.value) : published;
});
export function salePage(item: Pick<SaleListing, "href"> & { slug: string }) {
  return item.href === "/prodazha-yacht/" + item.slug;
}
export function saleShownIn(item: SaleListing, language: Language) {
  return language !== "zh" || !item.description?.trim() || Boolean(item.zh?.description?.trim());
}
export function saleText(item: SaleListing, language: Language) {
  if (language === "ru") return { name: item.name, meta: item.meta, price: item.price, description: item.description, specifications: item.specifications ?? [] };
  const own = item[language];
  const pick = (value?: string) => value?.trim() || undefined;
  return {
    name: pick(own?.name) ?? item.name,
    meta: pick(own?.meta) ?? item.meta,
    price: pick(own?.price) ?? item.price,
    description: pick(own?.description),
    specifications: own?.specifications ?? [],
  };
}
export const catalogForOrder = (section: OrderedCatalog) => section === salesCatalog ? saleContent() : fleetContent(section);
const landingSettings = cache(async () => {
  const landing = await settings("landing", {
    introTitle: manifesto.title, introText: manifesto.text, occasions,
    reasons: reasons.map(r => ({ kicker:r.kicker, first:r.title[0], second:r.title[1], text:r.text, image:r.image })),
    vesselTypes: vessels, reviews, saleTitle:sale.title, saleText:sale.text, saleImage:sale.image, saleSteps:sale.steps,
  });
  return {
    ...landing,
    reasons: withDefaultTranslations("reasons", landing.reasons),
    vesselTypes: withDefaultTranslations("vesselTypes", landing.vesselTypes),
    reviews: withDefaultTranslations("reviews", landing.reviews),
    saleSteps: withDefaultTranslations("saleSteps", landing.saleSteps),
  };
});
export const readLanding = cache(async (language: Language = "ru") => {
  const landing = await landingSettings();
  if (language === "ru") return landing;
  const copy = foreignLanding(language, (landing as { en?: ForeignLanding; zh?: ForeignLanding })[language], landing.occasions);
  return {
    ...landing, ...copy,
    reasons: translatedRows(landing.reasons, language, ["kicker", "first", "second", "text"], ["first", "text"]),
    vesselTypes: translatedRows(landing.vesselTypes, language, ["title", "text"], ["title", "text"]),
    reviews: translatedRows(landing.reviews, language, ["name", "text"], ["text"]),
    saleSteps: translatedRows(landing.saleSteps, language, ["title", "text"], ["title", "text"]),
  };
});
export const readSite = cache(async () => {
  const config = await settings("site", {
    phone: site.phone, email: site.email, city: site.city, socials: site.socials,
    heroTitle: site.heroTitle, heroText: "Прогулки с капитаном по Петербургу, Неве и Финскому заливу.",
    heroPhotos: ["hero", "meridian-381", "alta"],
  });
  return { ...site, ...config, heroPhotos: config.heroPhotos.map(restoreHeroSlide), phoneHref: "tel:" + config.phone.replace(/[^+0-9]/g, "") };
});

type ForeignHome = { city?: string; heroTitle?: string; heroText?: string };
export async function homeHero(language: "en" | "zh") {
  const english = ((await readSite()) as { en?: ForeignHome; zh?: ForeignHome })[language];
  const base = internationalHome[language];
  return {
    city: english?.city?.trim() || (language === "en" ? "St Petersburg" : "圣彼得堡"),
    title: english?.heroTitle?.trim() || base.title,
    description: english?.heroText?.trim() || base.description,
  };
}

export const findVessel = cache(async (section: FleetSection, slug: string, language?: Language) => {
  const vessel = await vesselBySlug(slug);
  if (vessel?.section === section && vessel.published && (!language || vesselShownIn(vessel, language))) return vessel;
});

export async function fleetPaths() {
  return (await vesselRows()).filter(vessel => vessel.published);
}
