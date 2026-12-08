import { boats } from "./boats";
import { interfaceText, type Language } from "./locale";
import type { Boat, CatalogCopy, VesselDeckPlan, VesselDescriptionBlock } from "./types";
import type { VesselRates } from "@/lib/vessel-rates";

export const fleetSections = {
  "arenda-yachty": {
    title: "Аренда яхт",
    nav: "yachts",
    description: {
      ru: "Выберите моторную яхту для прогулки с капитаном по Неве или выхода в Финский залив.",
      en: "Choose a yacht with a skipper for the Neva River and the Gulf of Finland.",
      zh: "乘坐配备船长的游艇，畅游涅瓦河与芬兰湾。",
    },
  },
  "arenda-catera": {
    title: "Аренда катеров",
    nav: "boats",
    description: {
      ru: "Прогулки по рекам и каналам Петербурга для небольших компаний. Подберите катер по вместимости и цене.",
      en: "Find a motorboat for a small group exploring St Petersburg’s rivers and canals.",
      zh: "适合小团体的快艇之旅，探索圣彼得堡的河流与运河。",
    },
  },
  "arenda-teplohoda": {
    title: "Аренда теплоходов",
    nav: "ships",
    description: {
      ru: "Теплоходы с открытыми палубами и банкетными залами для свадеб, корпоративов и других событий на воде.",
      en: "Explore event boats with open decks and banquet rooms for weddings and corporate receptions.",
      zh: "适合婚礼、私人庆典及企业活动的宴会船，配有开放式甲板和宴会厅。",
    },
  },
  "arenda-parusnyh-yacht": {
    title: "Парусные яхты",
    nav: "sailing",
    description: {
      ru: "Подбор парусной яхты с капитаном для прогулки по Финскому заливу.",
      en: "Sailing yachts with a skipper for trips in the Gulf of Finland.",
      zh: "选择配备船长的帆船，在芬兰湾航行。",
    },
  },
} as const;

export type FleetSection = keyof typeof fleetSections;
export type RentalVessel = Boat & CatalogCopy & {
  section: FleetSection;
  catalogRating?: number | null;
  companyReviews?: boolean;
  rentalRates?: VesselRates | null;
  description?: string;
  seo?: { title?: string; description?: string };
  tourUrl?: string;
  video?: string;
  previewVideo?: string;
  pierVideo?: string;
  interiorImages?: string[];
  descriptionBlocks?: VesselDescriptionBlock[];
  deckPlans?: VesselDeckPlan[];
  tags?: string[];
  pier?: { name: string; lat: number; lon: number };
  configuration?: { decks?: 1 | 2; premium?: boolean; banquet?: number; buffet?: number; tables?: number; chairs?: number };
};

export function isFleetSection(section: string): section is FleetSection {
  return Object.hasOwn(fleetSections, section);
}

export const defaultFleetPageSize = 6;

export function fleetPagePath(section: FleetSection, page = 1) {
  return "/" + section + (page > 1 ? "?page=" + page : "");
}

export function fleetSectionCopy(section: FleetSection, language: Language, page = 1) {
  const entry = fleetSections[section];
  const name = interfaceText[language][entry.nav];
  const title = language === "ru" ? entry.title : name;
  const pageLabel = { ru: "Страница " + page, en: "Page " + page, zh: "第 " + page + " 页" }[language];
  return {
    name,
    title: page > 1 ? title + " · " + pageLabel : title,
    description: entry.description[language],
  };
}

type ExtraVessel = Pick<RentalVessel, "slug" | "name" | "capacity" | "price"> &
  Partial<Pick<RentalVessel, "priceOld" | "length" | "configuration" | "description">>;

function examples(section: FleetSection, entries: ExtraVessel[]): RentalVessel[] {
  return entries.map((entry) => ({
    priceOld: null,
    length: "",
    amenities: [],
    ...entry,
    href: `/${section}/${entry.slug}`,
    section,
    images: [entry.slug, `${entry.slug}-salon`],
    interiorImages: [`${entry.slug}-salon`],
  }));
}

const motorboats = examples("arenda-catera", [
  { slug: "nord", name: "Катер «Норд»", capacity: 7, price: 7500 },
  { slug: "moulin-rouge", name: "Катер «Мулен Руж»", capacity: 7, price: 8000 },
  { slug: "sea-ray-270", name: "Катер Sea Ray 270 «Светлана»", capacity: 11, price: 13000 },
  { slug: "montferrand", name: "Катер «Монферран»", capacity: 10, price: 26000 },
]);

// The operator confirms seating capacity for each event layout.
const ships = examples("arenda-teplohoda", [
  {
    slug: "siesta", name: "Теплоход «Сиеста»", capacity: 30, price: 14500,
    configuration: { decks: 1, buffet: 30, banquet: 20 },
    description: "Камерный теплоход с закрытым салоном и местом на открытом воздухе. Подойдёт для дня рождения или небольшой свадьбы.",
  },
  {
    slug: "alta", name: "Теплоход «Альта»", capacity: 50, price: 23000, priceOld: 30000,
    configuration: { decks: 2, buffet: 50, banquet: 35, tables: 8, chairs: 35 },
    description: "Теплоход с банкетным залом и открытой палубой. Можно разместить гостей за столами и выделить место для музыки и танцев.",
  },
  {
    slug: "ameli", name: "Теплоход «Амели»", capacity: 100, price: 34000,
    configuration: { decks: 2, buffet: 100, banquet: 84, premium: true },
  },
  {
    slug: "mirazh", name: "Теплоход «Мираж»", capacity: 149, price: 36000,
    configuration: { decks: 2, buffet: 149, premium: true },
  },
  {
    slug: "vasiliy", name: "Теплоход «Василий»", capacity: 164, price: 38000,
    configuration: { decks: 2, buffet: 164 },
  },
]);

const meridianInterior = ["meridian-381-salon", "meridian-381-salon-1", "meridian-381-salon-3", "meridian-381-salon-4", "meridian-381-salon-5"];
const meridianPhotos = [
  "meridian-381", "meridian-381-river-1", meridianInterior[0], "meridian-381-deck-14",
  "meridian-381-deck-2", "meridian-381-deck-6", "meridian-381-deck-8", "meridian-381-deck-10",
  "meridian-381-deck-1", "meridian-381-deck-11", "meridian-381-river-123", ...meridianInterior.slice(1),
];

const yachts: RentalVessel[] = boats.map((boat) => ({
  ...boat,
  section: "arenda-yachty",
  images: boat.slug === "meridian-381" ? meridianPhotos : [boat.slug, `${boat.slug}-salon`],
  interiorImages: boat.slug === "meridian-381" ? meridianInterior : [`${boat.slug}-salon`],
  ...(boat.slug === "azimut-62" ? {
    description: "Моторная яхта длиной 19 метров для компании до 10 гостей. На борту панорамный салон, открытая палуба и каюты. Подойдёт для прогулки по Неве, выхода в залив или камерного праздника.",
    tourUrl: "https://3dmytour.ru/3d/azimut62s/",
  } : {}),
}));

export const fleet: Record<FleetSection, RentalVessel[]> = {
  "arenda-yachty": yachts,
  "arenda-catera": motorboats,
  "arenda-teplohoda": ships,
  "arenda-parusnyh-yacht": [],
};

export const allVessels = Object.values(fleet).flat();

export function vesselDescription(vessel: RentalVessel) {
  return vessel.description ??
    `${vessel.name} для прогулки с капитаном в Санкт-Петербурге. Вместимость до ${vessel.capacity} гостей.`;
}
