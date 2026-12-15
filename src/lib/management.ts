import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isFleetSection, type RentalVessel } from "@/data/rental";
import { photoKey } from "./media";
import { pricingSettings, savePricing } from "./calculator-settings";
import { isEditorialSection } from "@/data/editorial";
import {
  partnerRows,
  vesselRows,
  vesselBySlug,
  editorialRows,
  readMediaSettings,
  readSite,
  saleRows,
  readLanding,
} from "./content";
import { Conflict, record, saveRecord, deliveries } from "./store";
import { Problem } from "./problem";
import {
  editorialSchema,
  cruiseSchema,
  routeSchema,
  partnerSchema,
  vesselSchema,
  mediaSchema,
  landingSchema,
  siteSchema,
  saleSchema,
  leadUpdate,
  type Lead,
} from "./admin-schema";

export const groups = {
  enquiries: "Заявки",
  vessels: "Флот",
  partners: "Партнёры",
  routes: "Маршруты",
  events: "Мероприятия",
  cruises: "Круизы",
  catering: "Форматы кейтеринга",
  sales: "Продажа яхт",
  pricing: "Калькуляторы",
  media: "Медиа и документы",
  landing: "Блоки сайта",
  site: "Главная и контакты",
} as const;
export type Resource = keyof typeof groups;
export function isResource(s: string): s is Resource {
  return Object.hasOwn(groups, s);
}
export function isSetting(s: Resource) {
  return s === "pricing" || s === "media" || s === "landing" || s === "site";
}
export { Problem };
export function problem(error: unknown): Problem {
  if (error instanceof Problem) return error;
  if (error instanceof Conflict) return new Problem(409, error.message);
  if (error instanceof z.ZodError)
    return new Problem(
      422,
      error.issues.map((i) => [i.path.join("."), i.message].filter(Boolean).join(" — ")).join(". "),
    );
  console.error("VIP Boat storage error", (error as NodeJS.ErrnoException)?.code);
  return new Problem(503, "Хранилище временно недоступно.");
}

const schema = {
  vessels: vesselSchema,
  partners: partnerSchema,
  sales: saleSchema,
  routes: routeSchema,
  events: editorialSchema,
  cruises: cruiseSchema,
  catering: editorialSchema,
  media: mediaSchema,
  site: siteSchema,
  landing: landingSchema,
};
function publicFields({ seo, ...item }: Awaited<ReturnType<typeof vesselRows>>[number]) {
  void seo;
  return item;
}
export async function items(group: Resource) {
  if (group === "vessels") return (await vesselRows()).map(publicFields);
  if (group === "partners") return partnerRows();
  if (group === "sales") return saleRows();
  if (isEditorialSection(group)) return editorialRows(group);
  throw new Problem(404, "Раздел не найден.");
}
function pricingSection(id?: string) {
  if (id === undefined) return undefined;
  if (!isFleetSection(id)) throw new Problem(404, "Категория флота не найдена.");
  return id;
}
export async function setting(group: Resource, id?: string, publicOnly = false) {
  if (group === "pricing") return pricingSettings(pricingSection(id), publicOnly);
  if (id) throw new Problem(404, "Адрес не найден.");
  if (group === "landing") return readLanding();
  if (group === "media") return readMediaSettings();
  if (group === "site") {
    const { phone, email, city, socials, heroTitle, heroText, heroPhotos, revision, ...rest } = await readSite();
    const { en, zh } = rest as { en?: unknown; zh?: unknown };
    return { phone, email, city, socials, heroTitle, heroText, heroPhotos, ...(en ? { en } : {}), ...(zh ? { zh } : {}), revision };
  }
  throw new Problem(404, "Раздел не найден.");
}
export async function lead(id: string) {
  const row = await record<Lead>("leads/" + id);
  if (!row) throw new Problem(404, "Заявка не найдена.");
  return {
    status: "new" as const,
    note: "",
    ...row.value,
    deliveries: await deliveries(id),
    revision: row.revision,
  };
}
export async function item(group: Resource, id: string) {
  if (group === "vessels") {
    const vessel = await vesselBySlug(id);
    if (!vessel) throw new Problem(404, "Карточка не найдена.");
    return publicFields(vessel);
  }
  const row = (await items(group)).find((i) => i.slug === id);
  if (!row) throw new Problem(404, "Карточка не найдена.");
  return row;
}
export function fields(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw new Problem(400, "Ожидается объект JSON.");
  return value as Record<string, unknown>;
}
export function version(input: string | null) {
  if (input === null) throw new Problem(428, "Укажите версию записи.");
  const match = input.match(/^(?:"(\d+)"|(\d+))$/);
  const number = Number(match?.[1] ?? match?.[2]);
  if (!Number.isSafeInteger(number) || number < 0) throw new Problem(400, "Некорректная версия записи.");
  return number;
}
function invalidate() {
  revalidatePath("/", "layout");
  revalidatePath("/sitemap.xml");
}

type Gallery = Pick<RentalVessel, "images" | "interiorImages">;

function formGalleryOrder(previous: Gallery, next: Gallery) {
  const priorInterior = previous.interiorImages ?? [];
  const priorKeys = new Set(priorInterior.map(photoKey));
  const priorSlots = previous.images.map((photo) => priorKeys.has(photoKey(photo)));
  const interior = next.interiorImages ?? [];
  const interiorKeys = new Set(interior.map(photoKey));
  const exterior = next.images.filter((photo) => !interiorKeys.has(photoKey(photo)));
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((photo, i) => photo === b[i]);
  const sameInterior = same(priorInterior, interior);
  if (sameInterior && same(previous.images.filter((_, i) => !priorSlots[i]), exterior)) return previous.images;

  const lastExterior = priorSlots.lastIndexOf(false);
  const lastInterior = priorSlots.lastIndexOf(true);
  if (lastExterior < 0 || lastInterior < 0) return next.images;
  const retained = priorInterior.filter(photo => interiorKeys.has(photoKey(photo)));
  const reordered = !same(retained, interior.filter(photo => priorKeys.has(photoKey(photo))));
  const inGallery = previous.images.filter((photo, i) => priorSlots[i] && interiorKeys.has(photoKey(photo)));
  const inside = interior.map(photo => !reordered && priorKeys.has(photoKey(photo)) ? inGallery.shift() ?? photo : photo);
  return priorSlots.flatMap((wasInterior, index) => {
    const photos = wasInterior ? inside : exterior;
    return photos.splice(0, index === (wasInterior ? lastInterior : lastExterior) ? photos.length : 1);
  });
}

export async function change(
  group: Resource,
  id: string | undefined,
  input: unknown,
  expected: number,
  creating = false,
  replace = false,
) {
  const patch = fields(input);
  if (group === "enquiries") {
    if (!id || creating) throw new Problem(405, "Выберите существующую заявку.");
    const previous = await lead(id);
    const updates = leadUpdate.parse(patch);
    const current = { ...previous, ...updates };
    const { revision: old, deliveries: deliveryState, ...value } = current;
    if (expected !== old) throw new Conflict();
    return { ...value, deliveries: deliveryState, revision: await saveRecord("leads/" + id, value, expected) };
  }
  if (group === "pricing") {
    if (creating) throw new Problem(405, "Выберите существующую категорию.");
    const saved = await savePricing(pricingSection(id), patch, expected);
    invalidate();
    return saved;
  }
  const single = isSetting(group);
  if (single && (id || creating)) throw new Problem(405, "Настройки сохраняются целиком или частично.");
  if (!single && !creating && !id) throw new Problem(405, "Укажите адрес карточки.");
  const original = creating ? undefined : single ? await setting(group) : await item(group, id!);
  const editable: Record<string, unknown> = { ...original };
  if (original) {
    if (original.revision !== expected) throw new Conflict();
    delete editable.revision;
    if (group === "vessels") delete editable.href;
    if (id && patch.slug !== undefined && patch.slug !== id)
      throw new Problem(422, "Адрес существующей карточки изменить нельзя.");
  }
  const candidate = replace ? { ...patch } : { ...editable, ...patch };
  if (group === "vessels" && replace && !Object.hasOwn(patch, "rentalRates")) {
    candidate.rentalRates = editable.rentalRates;
  }
  if (!replace) {
    for (const key of ["configuration", "pier", "menus", "documents", "name", "description", "duration", "galleryTitle", "cabinDescription", "included"]) {
      const previous = editable[key],
        next = patch[key];
      if (
        previous &&
        next &&
        typeof previous === "object" &&
        typeof next === "object" &&
        !Array.isArray(next)
      ) {
        candidate[key] = { ...previous, ...next };
      }
    }
  }
  const value = schema[group].parse(candidate);
  if (replace && original && "images" in original && "images" in value) {
    value.images = formGalleryOrder(original, value);
  }
  const slug = "slug" in value ? value.slug : "";
  if (creating && (await items(group)).some((entry) => entry.slug === slug))
    throw new Problem(409, "Этот адрес уже занят.");
  const revision = await saveRecord(
    single ? "settings/" + group : "catalog-" + group + "/" + slug,
    value,
    expected,
  );
  invalidate();
  return {
    ...value,
    ...(group === "vessels" && "section" in value ? { href: "/" + value.section + "/" + slug } : {}),
    revision,
  };
}
