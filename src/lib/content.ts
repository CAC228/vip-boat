import { cache } from "react";
import { restoreHeroSlide } from "./hero-media";
import { fleetSections, fleet, type FleetSection, type RentalVessel } from "@/data/rental";
import { mediaExamples, partnerExamples, sailingExamples, vesselExamples } from "@/data/showcase";
import type { VesselDeckPlan, VesselDescriptionBlock } from "@/data/types";
import { managedRows, settings } from "./managed";
import { editorial, type EditorialSection } from "@/data/editorial";
import { saleListings, site, manifesto, reasons, reviews, vessels, occasions, sale } from "@/data/site";
import { photoKey } from "./media";
import { gallerySelection } from "./vessel-photos";
import { importedFleet, importedPrograms } from "./imported-catalog";
import { listJson, readJson } from "./store";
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
};
export type Partner = {
  slug: string;
  name: string;
  description: string;
  photos: string[];
  video?: string;
  menus: { banquet?: string; reception?: string; lunch?: string };
};
export type MediaSettings = {
  social?: string;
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

const savedVesselMedia = cache(() => listJson<VesselMedia>("vessels"));
const oldSailing = cache(() => editableCollection("sailing", sailingExamples));
export const partnerRows = cache(async () => managedRows("partners", await editableCollection("partners", partnerExamples)));
export const readPartners = cache(async () => (await partnerRows()).filter(item => item.published));
export const readMediaSettings = cache(async () => settings("media", { ...mediaExamples, ...await readJson<MediaSettings>("media", {}) }));

const originalFleet = cache(async (section: FleetSection) => {
  const [updates, listed] = await Promise.all([savedVesselMedia(), section === "arenda-parusnyh-yacht" ? oldSailing() : []]);
  const vessels: RentalVessel[] = section === "arenda-parusnyh-yacht"
    ? listed.map(vessel => ({ ...vessel, section, href: "/" + section + "/" + vessel.slug, amenities: [], priceOld: null }))
    : importedFleet(section, fleet[section]);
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

export const vesselRows = cache(async () => {
  const sections = Object.keys(fleetSections) as FleetSection[];
  const seeds = (await Promise.all(sections.map(originalFleet))).flat();
  const original = new Map(seeds.map(item => [item.slug, item]));
  return (await managedRows("vessels", seeds)).map(item => {
    const seed = original.get(item.slug);
    return { ...item, bodyRu: item.bodyRu ?? seed?.bodyRu, faqRu: item.faqRu ?? seed?.faqRu, specifications: item.specifications ?? seed?.specifications,
      interiorImages: item.interiorImages ?? gallerySelection(item.images, seed?.interiorImages),
      catalogRating: item.catalogRating === undefined ? seed?.catalogRating : item.catalogRating,
      companyReviews: item.companyReviews ?? seed?.companyReviews,
      materials: item.materials ?? seed?.materials, guestReviews: item.guestReviews ?? seed?.guestReviews,
      seo: seed?.seo, href: "/" + item.section + "/" + item.slug };
  });
});

export const fleetContent = cache(async (section: FleetSection) => {
  const [rows, saved] = await Promise.all([vesselRows(), readFleetOrder(section)]);
  const published = rows.filter(v => v.published && v.section === section);
  return saved ? applyFleetOrder(published, saved.value) : published;
});
export const readSailing = cache(() => fleetContent("arenda-parusnyh-yacht"));
export const editorialRows = cache(async (section: EditorialSection) => {
  const seeds = importedPrograms(section, editorial[section].items);
  const rows = await managedRows(section, seeds);
  return rows.map(saved => {
    const seed = seeds.find(item => item.slug === saved.slug);
    const row = {
      ...(saved.revision && !("bodyRu" in saved) && seed && { bodyRu: seed.bodyRu, faqRu: seed.faqRu, specifications: seed.specifications, photos: seed.photos, priceFrom: seed.priceFrom }),
      ...(saved.revision && !("materials" in saved) && seed && { capacity: seed.capacity, priceOld: seed.priceOld, materials: seed.materials, guestReviews: seed.guestReviews }),
      ...saved,
    };
    if (section === "cruises" && row.mediaMode === undefined && row.revision > 0) return { ...row, mediaMode: "shared" as const };
    if (section !== "routes") return row;
    return { ...row, video: row.video ?? seed?.video, routeMap: row.routeMap ?? seed?.routeMap };
  });
});
export const editorialContent = cache(async (section: EditorialSection) => ({
  ...editorial[section], items: (await editorialRows(section)).filter(item => item.published),
}));
export const saleRows = cache(async () => managedRows("sales", saleListings.map((item, index) => ({ ...item, slug: "sale-" + (index + 1) }))));
export const saleContent = cache(async () => {
  const [rows, saved] = await Promise.all([saleRows(), readFleetOrder(salesCatalog)]);
  const published = rows.filter(row => row.published);
  return saved ? applyFleetOrder(published, saved.value) : published;
});
export const catalogForOrder = (section: OrderedCatalog) => section === salesCatalog ? saleContent() : fleetContent(section);
export const readLanding = cache(async () => settings("landing", {
  introTitle: manifesto.title, introText: manifesto.text, occasions,
  reasons: reasons.map(r => ({ kicker:r.kicker, first:r.title[0], second:r.title[1], text:r.text, image:r.image })),
  vesselTypes: vessels, reviews, saleTitle:sale.title, saleText:sale.text, saleImage:sale.image, saleSteps:sale.steps,
}));
export const readSite = cache(async () => {
  const config = await settings("site", {
    phone: site.phone, email: site.email, city: site.city, socials: site.socials,
    heroTitle: site.heroTitle, heroText: "Прогулки с капитаном по Петербургу, Неве и Финскому заливу.",
    heroPhotos: ["hero", "meridian-381", "alta"],
  });
  return { ...site, ...config, heroPhotos: config.heroPhotos.map(restoreHeroSlide), phoneHref: "tel:" + config.phone.replace(/[^+0-9]/g, "") };
});

export const findVessel = cache(async (section: FleetSection, slug: string) =>
  (await fleetContent(section)).find(vessel => vessel.slug === slug));

export async function fleetPaths() {
  return (await vesselRows()).filter(vessel => vessel.published);
}
