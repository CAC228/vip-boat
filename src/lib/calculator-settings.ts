import { cache } from "react";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { FleetSection, RentalVessel } from "@/data/rental";
import { defaultCalculator, riverboatMinHours, type CalculatorConfig } from "./estimate";
import { categoryRates } from "./vessel-rates";
import { legacyServiceFees, pricingSchema } from "./admin-schema";
import { Conflict, record, saveRecord } from "./store";

type Edition = { config: CalculatorConfig; revision: number };
type PricingBook = {
  common: Edition;
  categories: Partial<Record<FleetSection, { config: CalculatorConfig | null; revision: number }>>;
};
const key = "settings/pricing";
const legacyIds = ["serving", "decor", "photographer"] as const;

function mergeConfig(current: CalculatorConfig, patch: Record<string, unknown>): CalculatorConfig {
  const { serving, decor, photographer, ...values } = patch;
  const legacy = legacyServiceFees.parse({ serving, decor, photographer });
  if (values.extras === undefined) {
    const removed = legacyIds.find(
      (id) => legacy[id] !== undefined && !current.extras.some((service) => service.id === id),
    );
    if (removed)
      throw new z.ZodError([{ code: "custom", path: [removed], message: "Услуга удалена из калькулятора." }]);
  }
  const extras =
    values.extras === undefined
      ? current.extras.map((service) => {
          const id = legacyIds.find((id) => id === service.id);
          return id && legacy[id] !== undefined ? { ...service, price: legacy[id] } : service;
        })
      : values.extras;
  return pricingSchema.parse({ ...current, ...values, extras });
}

async function readBook() {
  const saved = await record<PricingBook | Record<string, unknown>>(key);
  const revision = saved?.revision ?? 0;
  let book: PricingBook;
  if (saved && "common" in saved.value) {
    book = saved.value as PricingBook;
  } else {
    const config = saved ? mergeConfig(defaultCalculator, saved.value) : defaultCalculator;
    book = { common: { config, revision }, categories: {} };
  }
  return { book, revision };
}

function effective(book: PricingBook, section?: FleetSection) {
  const own = section && book.categories[section];
  if (own?.config) return { config: own.config, revision: own.revision, inherited: false };
  const config = section === "arenda-teplohoda" && book.common.config.minHoursRules === undefined
    ? { ...book.common.config, minHoursRules: riverboatMinHours }
    : book.common.config;
  return {
    config,
    revision: Math.max(book.common.revision, own?.revision ?? 0),
    inherited: !!section,
  };
}

function active(config: CalculatorConfig) {
  return { ...config, extras: config.extras.filter((service) => service.enabled) };
}

export const calculatorFor = cache(async (section: FleetSection) => {
  const { config, revision } = effective((await readBook()).book, section);
  return { ...active(config), revision };
});

export async function calculatorForVessel(vessel: Pick<RentalVessel, "section" | "price" | "rentalRates">) {
  const config = await calculatorFor(vessel.section);
  if (!vessel.rentalRates) return config;
  const shared = categoryRates(config).specialDates;
  const rentalRates = shared.length
    ? { ...vessel.rentalRates, specialDates: [...vessel.rentalRates.specialDates, ...shared] }
    : vessel.rentalRates;
  const signature = JSON.stringify([vessel.section, config.revision, vessel.price, rentalRates]);
  const revision = 2 ** 48 + createHash("sha256").update(signature).digest().readUIntBE(0, 6);
  return { ...config, rentalRates, revision };
}

function view(book: PricingBook, section?: FleetSection, publicOnly = false) {
  const { config, revision, inherited } = effective(book, section);
  const profile = publicOnly ? active(config) : config;
  const prices = Object.fromEntries(
    profile.extras.filter((s) => legacyIds.some((id) => id === s.id)).map((s) => [s.id, s.price]),
  );
  return { ...profile, ...prices, ...(section ? { section, inherited } : {}), revision };
}

export async function pricingSettings(section?: FleetSection, publicOnly = false) {
  return view((await readBook()).book, section, publicOnly);
}

export async function savePricing(
  section: FleetSection | undefined,
  patch: Record<string, unknown>,
  expected: number,
) {
  const { book, revision: storedRevision } = await readBook();
  const current = effective(book, section);
  if (expected !== current.revision) throw new Conflict();
  const revision = storedRevision + 1;
  if (section && patch.inherit === true) {
    z.strictObject({ inherit: z.literal(true) }).parse(patch);
    book.categories[section] = { config: null, revision };
  } else {
    const config = mergeConfig(current.config, patch);
    if (section) book.categories[section] = { config, revision };
    else book.common = { config, revision };
  }
  await saveRecord(key, book, storedRevision);
  return view(book, section);
}
