import { z } from "zod";
import { documents } from "@/data/editorial";
import { vesselFilters } from "@/data/fleet-filters";
import { publicMediaUrl, httpsUrl, videoSource } from "./media-urls";
import { responsivePhoto } from "./media";
import { heroMediaType } from "./hero-media";
import { inSeason, seasonNames } from "./vessel-rates";

z.config(z.locales.ru());

const text = (limit: number) => z.string().trim().max(limit);
const required = (limit: number) => text(limit).min(1);
export const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, "Нужен адрес из строчных латинских букв, цифр и дефисов.");
const integer = (min: number, max: number) => z.number().int().min(min).max(max);
const fee = integer(0, 10000000);
const link = required(1500).refine((v) => !!publicMediaUrl(v), "Проверьте ссылку HTTPS или локальный путь.");
const photo = required(1500).refine(
  (v) => !!publicMediaUrl(v) || !!responsivePhoto(v, ""),
  "Фотография не найдена. Укажите ссылку или путь к файлу.",
);
const optionalLink = z.union([z.literal(""), link]).optional();
const optionalVideo = text(1500)
  .refine((v) => !v || !!videoSource(v), "Нужен файл MP4/WebM или ссылка VK/RuTube.")
  .optional();
const photos = z.array(photo).max(100);
const nonemptyPhotos = photos.min(1, "Добавьте хотя бы одну фотографию.");
const localized = z.strictObject({ ru: required(5000), en: required(5000), zh: required(5000) });
const published = z.boolean().default(true);
const localizedCopy = z.strictObject({
  name: text(160).optional(),
  description: text(12000).optional(),
  body: text(60000).optional(),
  faq: text(30000).optional(),
  specifications: z.array(required(500)).max(100).optional(),
  amenities: z.array(required(140)).max(80).optional(),
  pier: text(200).optional(),
}).optional();
const originalCopy = {
  en: localizedCopy,
  zh: localizedCopy,
  bodyRu: text(60000).optional(),
  faqRu: text(30000).optional(),
  specifications: z.array(required(500)).max(100).optional(),
  materials: z.array(z.strictObject({
    title: required(500), text: text(6000).optional(),
    href: z.union([z.literal("/"), z.literal(""), link]).optional(),
    photo: z.union([z.literal(""), photo]).optional(),
  })).max(80).optional(),
  guestReviews: z.array(z.strictObject({
    name: required(160), text: required(6000), rating: integer(1, 5),
  })).max(200).optional(),
};
const section = z.enum(["arenda-yachty", "arenda-catera", "arenda-teplohoda", "arenda-parusnyh-yacht"]);
const configuration = z.strictObject({
  decks: z.union([z.literal(1), z.literal(2)]).optional(),
  premium: z.boolean().optional(),
  banquet: integer(0, 1000).optional(),
  buffet: integer(0, 1000).optional(),
  tables: integer(0, 1000).optional(),
  chairs: integer(0, 1000).optional(),
});
const factor = z.number().positive().max(20);
const monthDay = z.string().refine(value => z.iso.date().safeParse("2000-" + value).success, "Укажите существующие день и месяц.");
const seasonRange = z.strictObject({ from: monthDay, to: monthDay, factor }).nullable();
const rentalRates = z.strictObject({
  seasons: z.strictObject({ spring: seasonRange, summer: seasonRange, peak: seasonRange, autumn: seasonRange }),
  weekend: factor,
  timeBand: z.strictObject({ startHour: integer(0, 23), endHour: integer(0, 24), factor })
    .refine(range => range.startHour !== range.endHour, "Начало и конец интервала должны отличаться."),
  specialDates: z.array(z.strictObject({
    label: required(120), from: z.iso.date(), to: z.iso.date(),
    price: integer(1, 10000000).optional(), factor: factor.optional(),
  }).refine(row => (row.price === undefined) !== (row.factor === undefined), "Укажите для события либо цену за час, либо коэффициент.")).max(366),
}).superRefine(({ seasons, specialDates }, ctx) => {
  const regular = ["spring", "summer", "autumn"] as const;
  for (const [index, key] of regular.entries()) {
    const range = seasons[key];
    if (!range) continue;
    for (const other of regular.slice(0, index)) {
      const previous = seasons[other];
      if (previous && (inSeason(range.from, previous) || inSeason(previous.from, range))) {
        ctx.addIssue({ code: "custom", path: ["seasons", key], message: "Пересекаются сезоны «" + seasonNames[other] + "» и «" + seasonNames[key] + "»." });
      }
    }
  }
  const byStart = specialDates.map((row, index) => ({ ...row, index })).sort((a, b) => a.from.localeCompare(b.from));
  let latestEnd = "";
  for (const row of byStart) {
    if (row.from > row.to || row.from <= latestEnd) {
      ctx.addIssue({ code: "custom", path: ["specialDates", row.index], message: "Проверьте даты «" + row.label + "». Конец должен быть не раньше начала, а особые периоды не должны пересекаться." });
    }
    if (row.to > latestEnd) latestEnd = row.to;
  }
});
export const vesselSchema = z
  .strictObject({
    slug,
    published,
    section,
    name: required(160),
    capacity: integer(1, 1000),
    price: integer(1, 10000000),
    rentalRates: rentalRates.nullable().optional(),
    priceOld: fee.nullable().default(null),
    length: text(20)
      .regex(/^$|^\d{1,3}([.,]\d{1,2})?$/)
      .default(""),
    amenities: z.array(required(140)).max(80).default([]),
    description: text(12000).optional(),
    ...originalCopy,
    catalogRating: z.number().min(1).max(5).nullable().optional(),
    companyReviews: z.boolean().optional(),
    images: nonemptyPhotos,
    interiorImages: photos.optional(),
    tags: z.array(text(60)).max(50).optional(),
    configuration: configuration.optional(),
    previewVideo: text(1500)
      .refine((v) => !v || videoSource(v)?.direct, "Для превью нужен файл MP4/WebM.")
      .optional(),
    tourUrl: text(1500)
      .refine((v) => !v || !!httpsUrl(v), "Для 3D-тура нужна ссылка HTTPS.")
      .optional(),
    video: optionalVideo,
    pierVideo: optionalVideo,
    pier: z
      .strictObject({
        name: required(160),
        lat: z.number().min(-90).max(90),
        lon: z.number().min(-180).max(180),
      })
      .nullable()
      .optional(),
    descriptionBlocks: z
      .array(
        z.strictObject({
          title: text(160).optional(),
          text: text(5000).optional(),
          titleEn: text(160).optional(),
          textEn: text(5000).optional(),
          titleZh: text(160).optional(),
          textZh: text(5000).optional(),
          photo: z.union([z.literal(""), photo]).optional(),
          table: z
            .array(z.array(text(500)).min(1).max(12))
            .min(2)
            .max(60)
            .refine(
              (rows) => rows[0].every(Boolean) && rows.every((row) => row.length === rows[0].length),
              "Проверьте заголовки и число столбцов.",
            )
            .optional(),
        }),
      )
      .max(40)
      .optional(),
    deckPlans: z
      .array(z.strictObject({ title: required(80), titleEn: text(80).optional(), titleZh: text(80).optional(), photo }))
      .max(30)
      .optional(),
  })
  .superRefine((item, ctx) => {
    const valid = vesselFilters[item.section].map((tag) => tag.id);
    if (
      item.tags?.some((tag) => !valid.includes(tag)) ||
      (item.tags?.includes("flybridge") && item.tags.includes("no-flybridge"))
    ) {
      ctx.addIssue({ code: "custom", path: ["tags"], message: "Проверьте фильтры для этой категории." });
    }
    if (item.priceOld && item.priceOld < item.price)
      ctx.addIssue({ code: "custom", path: ["priceOld"], message: "Цена до скидки меньше текущей." });
  });
export const partnerSchema = z.strictObject({
  slug,
  published,
  name: required(120),
  description: required(3000),
  en: z.strictObject({ name: text(120).optional(), description: text(3000).optional() }).optional(),
  zh: z.strictObject({ name: text(120).optional(), description: text(3000).optional() }).optional(),
  photos,
  video: optionalVideo,
  menus: z.strictObject({ banquet: optionalLink, reception: optionalLink, lunch: optionalLink }).default({}),
});
export const editorialSchema = z.strictObject({
  ...originalCopy,
  photos: photos.optional(),
  priceFrom: fee.optional(),
  priceOld: fee.optional(),
  capacity: integer(1, 1000).optional(),
  video: optionalVideo,
  slug,
  published,
  name: localized,
  description: localized,
  image: photo,
  duration: localized.optional(),
  menu: optionalLink,
});
const optionalPhoto = z.union([z.literal(""), photo]).optional();
export const routeSchema = editorialSchema.extend({ video: optionalVideo, routeMap: optionalPhoto });
export const cruiseSchema = routeSchema.extend({
  mediaMode: z.enum(["own", "shared"]).default("own"),
  placePhotos: photos.optional(), galleryPhotos: photos.optional(), galleryTitle: localized.optional(),
  cabinDescription: localized.optional(), included: localized.optional(),
  cabinTour: text(1500).refine(v => !v || !!httpsUrl(v), "Для 3D-тура нужна ссылка HTTPS.").optional(),
  deckPlan: optionalPhoto, cabinPhoto: optionalPhoto, pierVideo: optionalVideo,
  pier: z.strictObject({ name: required(200), lat: z.number().min(-90).max(90).optional(), lon: z.number().min(-180).max(180).optional() })
    .superRefine((pier, ctx) => {
      if ((pier.lat === undefined) !== (pier.lon === undefined)) {
        ctx.addIssue({ code: "custom", path: [pier.lat === undefined ? "lat" : "lon"], message: "Введите обе координаты причала." });
      }
    }).optional(),
});
const saleCopy = z.strictObject({
  name: text(160).optional(), meta: text(300).optional(), price: text(100).optional(),
  description: text(20000).optional(), specifications: z.array(required(500)).max(100).optional(),
}).optional();
export const saleSchema = z.strictObject({
  slug,
  published,
  category: z.enum(["motor-yachts", "boats", "sailing"]).optional(),
  name: required(160),
  meta: required(300),
  price: required(100),
  image: photo,
  href: link,
  builder: text(120).optional(),
  model: text(120).optional(),
  year: z.number().int().min(1900).max(2100).optional(),
  length: z.number().positive().max(300).optional(),
  priceEur: z.number().int().positive().optional(),
  description: text(20000).optional(),
  specifications: z.array(required(500)).max(100).optional(),
  photos: z.array(photo).max(80).optional(),
  interiorPhotos: z.array(photo).max(80).optional(),
  deckPlans: z.array(z.strictObject({ title: required(80), titleEn: text(80).optional(), titleZh: text(80).optional(), photo })).max(20).optional(),
  videoLink: optionalLink,
  en: saleCopy,
  zh: saleCopy,
});
export const mediaSchema = z.strictObject({
  social: optionalVideo,
  reels: z.array(required(1500).refine((v) => !!videoSource(v), "Нужен файл MP4/WebM или ссылка VK/RuTube.")).max(12).optional(),
  reviews: text(1500)
    .refine((v) => {
      if (!v) return true;
      const url = httpsUrl(v);
      return (
        !!url &&
        /(^|\.)yandex\.(ru|com)$/.test(new URL(url).hostname) &&
        new URL(url).pathname.startsWith("/maps/")
      );
    }, "Нужна страница организации в Яндекс Картах.")
    .optional(),
  cruisePhotos: photos.optional(),
  cruiseVideo: optionalVideo,
  documents: z
    .record(
      z.string().refine((k) => Object.hasOwn(documents, k)),
      link.refine((v) => !v.startsWith("/") || v.toLowerCase().endsWith(".pdf")),
    )
    .optional(),
});
const headline = z.array(required(140)).length(2);
const foreignLanding = z.strictObject({
  introTitle: z.array(text(140)).max(2).optional(),
  introText: text(4000).optional(),
  occasions: z.array(required(120)).max(50).optional(),
  saleTitle: z.array(text(140)).max(2).optional(),
  saleText: text(4000).optional(),
}).optional();
export const landingSchema = z.strictObject({
  introTitle: headline,
  introText: required(4000),
  occasions: z.array(required(120)).max(50),
  reasons: z
    .array(
      z.strictObject({
        kicker: required(80),
        first: required(140),
        second: required(140),
        text: required(4000),
        image: photo,
        kickerEn: text(80).optional(), firstEn: text(140).optional(), secondEn: text(140).optional(), textEn: text(4000).optional(),
        kickerZh: text(80).optional(), firstZh: text(140).optional(), secondZh: text(140).optional(), textZh: text(4000).optional(),
      }),
    )
    .max(30),
  vesselTypes: z.array(z.strictObject({ title: required(140), text: required(4000), href: link,
    titleEn: text(140).optional(), textEn: text(4000).optional(), titleZh: text(140).optional(), textZh: text(4000).optional() })).max(30),
  reviews: z.array(z.strictObject({ name: required(120), text: required(3000),
    nameEn: text(120).optional(), textEn: text(3000).optional(), nameZh: text(120).optional(), textZh: text(3000).optional() })).max(50),
  saleTitle: headline,
  saleText: required(4000),
  saleImage: photo,
  saleSteps: z.array(z.strictObject({ title: required(140), text: required(3000),
    titleEn: text(140).optional(), textEn: text(3000).optional(), titleZh: text(140).optional(), textZh: text(3000).optional() })).max(30),
  en: foreignLanding,
  zh: foreignLanding,
});
export const maxCalculatorServices = 50;
export const legacyServiceFees = z.strictObject({
  serving: fee.optional(),
  decor: fee.optional(),
  photographer: fee.optional(),
});
const serviceSchema = z.strictObject({
  id: slug,
  label: required(120),
  en: text(120).optional(),
  zh: text(120).optional(),
  price: fee,
  unit: z.enum(["booking", "hour", "guest"]),
  enabled: z.boolean().default(true),
});
export const pricingSchema = z
  .strictObject({
    minHours: integer(1, 24),
    maxHours: integer(1, 24),
    peak: z.number().positive().max(20),
    season: z.number().positive().max(20),
    weekend: z.number().positive().max(20),
    evening: z.number().positive().max(20),
    buffetEnabled: z.boolean(),
    buffetPerGuest: fee,
    buffetMinimum: fee,
    banquetEnabled: z.boolean(),
    banquetPerGuest: fee,
    banquetMinimum: fee,
    rates: rentalRates.nullable().optional(),
    minHoursRules: z.array(z.strictObject({
      days: z.enum(["all", "weekend"]),
      period: z.enum(["any", "season", "peak"]),
      fromHour: integer(0, 23),
      toHour: integer(0, 24),
      hours: integer(1, 24),
    })).max(30).optional(),
    extras: z
      .array(serviceSchema)
      .max(maxCalculatorServices)
      .refine(
        (rows) => new Set(rows.map((s) => s.id)).size === rows.length,
        "У каждой услуги должен быть свой идентификатор.",
      ),
  })
  .refine((config) => config.minHours <= config.maxHours, {
    path: ["minHours"],
    message: "Минимальная длительность больше максимальной.",
  });
export const siteSchema = z.strictObject({
  phone: text(40)
    .regex(/^\+?[\d ()-]{6,40}$/)
    .refine((v) => v.replace(/\D/g, "").length >= 6),
  email: z.union([z.literal(""), z.email().max(160)]),
  city: required(100),
  socials: z.array(z.strictObject({ label: required(50), href: link.refine((v) => !!httpsUrl(v)) })).max(15),
  heroTitle: z.tuple([required(100), required(200)]),
  heroText: required(500),
  en: z.strictObject({ city: text(100).optional(), heroTitle: text(200).optional(), heroText: text(500).optional() }).optional(),
  zh: z.strictObject({ city: text(100).optional(), heroTitle: text(200).optional(), heroText: text(500).optional() }).optional(),
  heroPhotos: z.array(required(1500).refine(v => !!heroMediaType(v),
    "Укажите одно изображение или прямую ссылку на MP4/WebM. Проверьте конец ссылки.")).min(1, "Добавьте хотя бы один кадр.").max(100),
});
export const leadUpdate = z
  .strictObject({ status: z.enum(["new", "in_progress", "done", "cancelled"]), note: text(4000) })
  .partial();
export const statuses = { new: "Новая", in_progress: "В работе", done: "Завершена", cancelled: "Отменена" };
export type Lead = {
  id: string;
  createdAt: string;
  language?: string;
  name: string;
  contact: string;
  message: string;
  estimate?: string;
  consent?: string[];
  campaign?: Record<string, string>;
  boat?: Record<string, string>;
  status?: keyof typeof statuses;
  note?: string;
};
export const selectionSchema = z.strictObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hour: integer(0, 23),
  hours: integer(1, 24),
  guests: integer(1, 1000),
  catering: z.enum(["none", "buffet", "banquet"]),
  extras: z
    .array(slug)
    .max(maxCalculatorServices)
    .refine((ids) => new Set(ids).size === ids.length),
});
