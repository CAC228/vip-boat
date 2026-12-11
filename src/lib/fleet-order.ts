import { cache } from "react";
import { isFleetSection, type FleetSection } from "@/data/rental";
import { Conflict, record, saveRecord } from "./store";

export const salesCatalog = "prodazha-yacht";
export type OrderedCatalog = FleetSection | typeof salesCatalog;
export const isOrderedCatalog = (section: string): section is OrderedCatalog => section === salesCatalog || isFleetSection(section);
const key = (section: OrderedCatalog) => "settings/fleet-order/" + section;
export const readFleetOrder = cache((section: OrderedCatalog) => record<string[]>(key(section)));

export function applyFleetOrder<T extends { slug: string }>(vessels: T[], order: string[]) {
  const ranks = new Map(order.map((slug, index) => [slug, index]));
  return [...vessels].sort((a, b) => (ranks.get(a.slug) ?? order.length) - (ranks.get(b.slug) ?? order.length));
}

export async function saveFleetOrder(section: OrderedCatalog, vessels: { slug: string }[], proposed: string[], revision: number) {
  const existing = new Set(vessels.map(vessel => vessel.slug));
  if (proposed.length !== existing.size || new Set(proposed).size !== existing.size || proposed.some(slug => !existing.has(slug))) {
    throw new Conflict("Список опубликованных судов изменился. Откройте свежий список.");
  }
  return { order: proposed, revision: await saveRecord(key(section), proposed, revision) };
}
