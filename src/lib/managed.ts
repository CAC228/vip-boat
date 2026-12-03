import { collection, record } from "./store";

export type Managed<T> = T & { published: boolean; revision: number };

export function managedRows<T extends { slug: string }>(resource: string, seeds: T[]): Managed<T>[] {
  const rows = new Map(seeds.map((item) => [item.slug, { ...item, published: true, revision: 0 }]));
  for (const { value, revision } of collection<T & { published: boolean }>("catalog-" + resource).reverse()) {
    rows.set(value.slug, { ...value, revision });
  }
  return [...rows.values()];
}

export function settings<T>(name: string, defaults: T) {
  const entry = record<T>("settings/" + name);
  return { ...defaults, ...entry?.value, revision: entry?.revision ?? 0 };
}
