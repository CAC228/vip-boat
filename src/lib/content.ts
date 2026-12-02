import { cache } from "react";
import { allVessels, fleet, type FleetSection, type RentalVessel } from "@/data/rental";
import { mediaExamples, partnerExamples, sailingExamples, vesselExamples } from "@/data/showcase";
import type { VesselDeckPlan, VesselDescriptionBlock } from "@/data/types";
import { photoKey } from "./media";
import { listJson, readJson } from "./store";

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

async function editableCollection<T extends { slug: string }>(key: string, examples: T[], limit: number) {
  const entries = new Map(examples.map(item => [item.slug, item]));
  for (const saved of await listJson<T>(key, limit)) {
    entries.set(saved.slug, { ...entries.get(saved.slug), ...saved });
  }
  return Array.from(entries.values());
}

export const readVesselMedia = cache(() => editableCollection("vessels", vesselExamples, 300));
export const readSailing = cache(() => editableCollection("sailing", sailingExamples, 300));
export const readPartners = cache(() => editableCollection("partners", partnerExamples, 100));
export const readMediaSettings = cache(async () => ({ ...mediaExamples, ...await readJson<MediaSettings>("media", {}) }));

export const fleetContent = cache(async (section: FleetSection) => {
  const [updates, listed] = await Promise.all([readVesselMedia(), section === "arenda-parusnyh-yacht" ? readSailing() : []]);
  const vessels: RentalVessel[] = section === "arenda-parusnyh-yacht"
    ? listed.map(vessel => ({ ...vessel, section, href: "/" + section + "/" + vessel.slug, amenities: [], priceOld: null }))
    : fleet[section];
  const bySlug = new Map(updates.map(item => [item.slug, item]));
  return vessels.map((vessel) => {
    const update = bySlug.get(vessel.slug);
    if (!update) return vessel;
    const inheritedInterior = update.replacePhotos ? [] : vessel.interiorImages ?? [];
    const interior = new Set([...inheritedInterior, ...(update.interiorPhotos ?? [])].map(photoKey));
    const photos = new Map<string, string>();
    const inheritedPhotos = update.replacePhotos ? [] : vessel.images;
    for (const asset of [...inheritedPhotos, ...update.photos, ...(update.interiorPhotos ?? [])]) {
      const key = photoKey(asset);
      if (!photos.has(key)) photos.set(key, asset);
    }
    return {
      ...vessel,
      tags: update.tags,
      images: Array.from(photos.values()),
      interiorImages: Array.from(photos).filter(([key]) => interior.has(key)).map(([, asset]) => asset),
      previewVideo: update.previewVideo,
      video: update.video,
      tourUrl: update.tourUrl ?? vessel.tourUrl,
      pier: update.pier ?? undefined,
      pierVideo: update.pierVideo,
      seo: update.seo ?? vessel.seo,
      descriptionBlocks: update.descriptionBlocks,
      deckPlans: update.deckPlans,
    };
  });
});

export const findVessel = cache(async (section: FleetSection, slug: string) =>
  (await fleetContent(section)).find(vessel => vessel.slug === slug));

export async function fleetPaths() {
  const sail = await readSailing();
  return [...allVessels, ...sail.map(item => ({
    ...item, section: "arenda-parusnyh-yacht" as const,
    href: "/arenda-parusnyh-yacht/" + item.slug,
  }))];
}
