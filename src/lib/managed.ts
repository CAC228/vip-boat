import { collection, record } from "./store";

export type Managed<T> = T & { published: boolean; revision: number };

export async function managedRows<T extends { slug: string }>(resource: string, seeds: T[]): Promise<Managed<T>[]> {
  return mergeRows(seeds, await collection<T & { published: boolean }>("catalog-" + resource));
}

export function mergeRows<T extends { slug: string }>(seeds: T[], saved: { value: T & { published: boolean }; revision: number }[]) {
  const rows = new Map(seeds.map((item) => [item.slug, { ...item, published: true, revision: 0 }]));
  for (const { value, revision } of saved.slice().reverse()) {
    rows.set(value.slug, { ...value, revision });
  }
  return [...rows.values()];
}

export async function settings<T>(name: string, defaults: T) {
  const entry = await record<T>("settings/" + name);
  return { ...defaults, ...entry?.value, revision: entry?.revision ?? 0 };
}
