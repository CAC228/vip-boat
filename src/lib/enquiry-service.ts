import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { consentDocuments, pastRentalDateText } from "@/data/enquiries";
import { calculatorForVessel } from "./calculator-settings";
import { fleetPaths, vesselBySlug } from "./content";
import { estimateRental, moscowRentalTime } from "./estimate";
import { selectionSchema, slug } from "./admin-schema";
import { Problem } from "./management";
import { enabledChannels } from "./notification-channels";
import { priorEnquiry, saveEnquiry } from "./store";
import { campaignParams } from "./campaign";
import { log } from "./log";

const quoteInput = z.object({
  slug,
  selection: selectionSchema,
  pricingRevision: z.number().int().nonnegative().optional(),
  expectedTotal: z.number().int().nonnegative().optional(),
});
export class PastRentalDate extends Problem {
  constructor() { super(422, pastRentalDateText.ru); }
}

export async function quote(input: unknown) {
  const values = quoteInput.parse(input);
  if (values.selection.date < moscowRentalTime(new Date()).date) throw new PastRentalDate();
  const vessel = await vesselBySlug(values.slug);
  if (!vessel?.published) throw new Problem(404, "Судно недоступно.");
  const config = await calculatorForVessel(vessel);
  const stale = () =>
    new Problem(409, "Условия аренды изменились. Откройте калькулятор и проверьте новую смету.");
  if (values.pricingRevision !== undefined && values.pricingRevision !== config.revision) throw stale();
  const totals = estimateRental(vessel, values.selection, config);
  if (!totals)
    throw new Problem(
      422,
      "Проверьте дату, длительность, число гостей и доступные для этой категории услуги.",
    );
  if (values.expectedTotal !== undefined && values.expectedTotal !== totals.total) throw stale();
  const s = values.selection;
  return {
    slug: vessel.slug,
    pricingRevision: config.revision,
    vessel: vessel.name,
    date: s.date,
    start: String(s.hour).padStart(2, "0") + ":00",
    duration: s.hours + " ч",
    guests: s.guests,
    options: [
      { none: "Без кейтеринга", buffet: "Фуршет", banquet: "Банкет" }[s.catering],
      ...totals.extras.map((e) => e.label),
    ],
    selection: s,
    ...totals,
  };
}

async function oldQuote(raw: Record<string, unknown>) {
  const boat = (await fleetPaths()).find((v) => v.name === raw.vessel);
  const options = z.array(z.string()).min(1).max(4).parse(raw.options);
  const foods = [
    ["Без кейтеринга", "No catering", "无需餐饮"],
    ["Фуршет", "Reception", "酒会"],
    ["Банкет", "Banquet", "宴会"],
  ];
  const extras = [
    ["Сервировка", "Table setup", "餐桌布置"],
    ["Оформление палубы", "Deck décor", "甲板装饰"],
    ["Фотограф", "Photographer", "摄影师"],
  ];
  return {
    slug: boat?.slug,
    selection: {
      date: raw.date,
      guests: raw.guests,
      hour: Number(/^(\d{1,2}):00$/.exec(String(raw.start))?.[1]),
      hours: Number(/^(\d{1,2})\s/.exec(String(raw.duration))?.[1]),
      catering: ["none", "buffet", "banquet"][foods.findIndex((labels) => labels.includes(options[0]))],
      extras: options
        .slice(1)
        .map(
          (label) =>
            ["serving", "decor", "photographer"][extras.findIndex((labels) => labels.includes(label))],
        ),
    },
  };
}

const short = (max: number) => z.string().trim().min(1).max(max);
const schema = z.object({
  name: short(80),
  contact: short(120),
  message: z.string().trim().max(800).default(""),
  language: z.enum(["ru", "en", "zh"]).default("ru"),
  kind: z.enum(["owner", "charter"]).optional(),
  privacy: z.literal("1"),
  terms: z.literal("1"),
  data: z.literal("1"),
  boat: short(100).optional(),
  type: short(70).optional(),
  capacity: z
    .string()
    .regex(/^[1-9]\d{0,6}$/)
    .optional(),
  pier: short(150).optional(),
  rate: z.string().trim().max(80).optional(),
  photos: z.string().trim().max(800).optional(),
  estimate: z.record(z.string(), z.unknown()).optional(),
});
export async function acceptEnquiry(form: URLSearchParams, idempotencyKey: string | null) {
  const fields: Record<string, unknown> = Object.fromEntries(form);
  if (fields.estimate) {
    try {
      fields.estimate = JSON.parse(String(fields.estimate));
    } catch {
      throw new Problem(400, "Проверьте формат сметы.");
    }
  } else delete fields.estimate;
  const v = schema.parse(fields);
  if (v.kind === "owner" && !(v.boat && v.type && v.capacity && v.pier))
    throw new Problem(422, "Заполните сведения о судне и причале.");
  if (idempotencyKey && !/^[a-zA-Z0-9._-]{8,100}$/.test(idempotencyKey))
    throw new Problem(400, "Проверьте ключ повторного запроса.");
  const campaign = Object.fromEntries(campaignParams(form));
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([v, campaign]))
    .digest("hex");
  const existing = await priorEnquiry(idempotencyKey, fingerprint);
  if (existing) {
    log("info", "enquiry.repeated", { id: existing });
    return existing;
  }
  const estimate =
    v.estimate && (await quote(v.estimate.selection ? v.estimate : await oldQuote(v.estimate)));
  const createdAt = new Date();
  const id = createdAt.getTime() + "-" + randomUUID();
  const value = {
    id,
    createdAt: createdAt.toISOString(),
    status: "new",
    name: v.name,
    contact: v.contact,
    language: v.language,
    message: v.message,
    estimate: estimate ? JSON.stringify(estimate) : "",
    consent: consentDocuments.map(([key]) => key),
    ...(Object.keys(campaign).length ? { campaign } : {}),
    ...(v.kind === "owner"
      ? {
          boat: {
            boat: v.boat,
            type: v.type,
            capacity: v.capacity,
            pier: v.pier,
            rate: v.rate,
            photos: v.photos,
          },
        }
      : {}),
  };
  const channels = enabledChannels();
  const saved = await saveEnquiry(value, idempotencyKey, fingerprint, channels);
  log(channels.length ? "info" : "warn", "enquiry.saved", {
    id: saved, kind: v.kind ?? "charter", vessel: estimate ? estimate.vessel : undefined, channels,
    hint: channels.length ? undefined : "VIP_BOAT_NOTIFY_CHANNELS is empty: nothing will be sent",
  });
  return saved;
}
