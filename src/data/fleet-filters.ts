import type { Language } from "./locale";
import type { FleetSection, RentalVessel } from "./rental";

type FilterChoice = { id: string; asset: string; text: Record<Language, string> };
export const vesselFilters: Record<FleetSection, FilterChoice[]> = {
  "arenda-teplohoda": [
    { id: "single-deck", asset: "siesta", text: { ru: "Одна палуба", en: "Single deck", zh: "单层甲板" } },
    { id: "double-deck", asset: "alta", text: { ru: "Две палубы", en: "Two decks", zh: "双层甲板" } },
    { id: "electric", asset: "ameli", text: { ru: "Электротяга", en: "Electric", zh: "电动" } },
  ],
  "arenda-catera": [
    { id: "cabin", asset: "sea-ray-270", text: { ru: "С каютой", en: "Cabin", zh: "带船舱" } },
    { id: "toilet", asset: "nord", text: { ru: "С туалетом", en: "Toilet", zh: "带洗手间" } },
    { id: "venetian", asset: "moulin-rouge", text: { ru: "Венецианские", en: "Venetian", zh: "威尼斯式" } },
    { id: "modern", asset: "nord", text: { ru: "Современные", en: "Modern", zh: "现代型" } },
    { id: "bowrider", asset: "sea-ray-270", text: { ru: "Боурайдеры", en: "Bowriders", zh: "开放式船首" } },
    { id: "large-group", asset: "montferrand", text: { ru: "От 10 гостей", en: "10 guests or more", zh: "十位以上" } },
  ],
  "arenda-yachty": [
    { id: "river", asset: "meridian-381", text: { ru: "Речные", en: "River", zh: "河上航行" } },
    { id: "flybridge", asset: "majesty-44", text: { ru: "С флайбриджем", en: "Flybridge", zh: "带飞桥" } },
    { id: "no-flybridge", asset: "fairline-65", text: { ru: "Без флайбриджа", en: "Without flybridge", zh: "无飞桥" } },
  ],
  "arenda-parusnyh-yacht": [],
};

export function meetsVesselFilter(vessel: RentalVessel, filter: string) {
  if (!filter) return true;
  if (vessel.tags?.includes(filter)) return true;
  switch (filter) {
    case "single-deck": return vessel.configuration?.decks === 1;
    case "double-deck": return vessel.configuration?.decks === 2;
    case "large-group": return vessel.capacity >= 10;
    case "toilet": return vessel.amenities.some(value => /туалет|уборн/i.test(value) && !/без |нет /i.test(value));
    case "cabin": return vessel.amenities.some(value => /кают|спальн/i.test(value));
    default: return false;
  }
}

export function similarVessels(vessel: RentalVessel, fleet: RentalVessel[]) {
  const features = vesselFilters[vessel.section].filter(({ id }) =>
    id !== "large-group" && meetsVesselFilter(vessel, id));
  // Compare features within similar party sizes, including large passenger ships.
  const capacityStep = Math.max(2, Math.ceil(vessel.capacity / 4));
  const index = fleet.findIndex(item => item.slug === vessel.slug);
  const ordered = index < 0 ? fleet : [...fleet.slice(index + 1), ...fleet.slice(0, index)];
  return ordered.filter(item => item.section === vessel.section && item.slug !== vessel.slug)
    .map(item => {
      const difference = Math.abs(item.capacity - vessel.capacity);
      return { item, band: Math.floor(difference / capacityStep), difference,
        matches: features.filter(({ id }) => meetsVesselFilter(item, id)).length };
    })
    .sort((a, b) => a.band - b.band || b.matches - a.matches || a.difference - b.difference ||
      b.item.capacity - a.item.capacity)
    .map(({ item }) => item);
}
