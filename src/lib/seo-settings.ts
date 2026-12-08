import { cache } from "react";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { collection, record, saveRecord } from "./store";
import { origin, pageInfo, splitPage } from "./seo-pages";
import { localized } from "@/data/locale";

export type SchemaNode = Record<string, unknown>;
export type PageSchemaValue = SchemaNode | SchemaNode[];
const nonemptyType = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const schemaNode = z.record(z.string(), z.unknown()).refine(n =>
  nonemptyType(n["@type"]) || (Array.isArray(n["@type"]) && n["@type"].length > 0 && n["@type"].every(nonemptyType)) ||
  (Array.isArray(n["@graph"]) && n["@graph"].length > 0 && n["@graph"].every(v => v && typeof v === "object" && !Array.isArray(v))),
  "В объекте Schema укажите @type или массив @graph.");
function canonicalAddress(s: string) {
  if (!s) return true;
  if (/[\s\\#]/.test(s) || (!s.startsWith("/") && !/^https?:\/\//i.test(s)) || s.startsWith("//")) return false;
  try { const u = new URL(s, origin); return /^https?:$/.test(u.protocol) && !u.username && !u.password; } catch { return false; }
}
const values = z.strictObject({
  title: z.string().trim().max(500), description: z.string().trim().max(12000),
  indexing: z.enum(["default", "index", "noindex"]), following: z.enum(["follow", "nofollow"]),
  canonical: z.string().trim().max(2000).refine(canonicalAddress, "Укажите адрес HTTPS/HTTP или путь от корня сайта."),
  schema: z.union([schemaNode, z.array(schemaNode).min(1)]).nullable()
    .refine(v => !v || JSON.stringify(v).length <= 60000, "Разметка должна быть короче 60 000 символов."),
});
export type SeoValues = z.infer<typeof values>;
export type SavedSeo = SeoValues & { path: string };
const empty: SeoValues = { title: "", description: "", indexing: "default", following: "follow", canonical: "", schema: null };
export const pageOverride = cache((address: string) => record<SavedSeo>("seo-pages/" + address));
export async function savedOverrides() {
  return new Map((await collection<SavedSeo>("seo-pages")).map(row => [row.value.path, row.value]));
}
export function isIndexable(noindex: boolean | undefined, indexing?: SeoValues["indexing"]) {
  return indexing === "index" || (!noindex && indexing !== "noindex");
}
export function isSelfCanonical(address: string, canonical?: string) {
  return !canonical || new URL(canonical, origin).href === new URL(address, origin).href;
}
export const pageEditor = cache(async (address: string) => {
  const { language, path } = splitPage(address);
  if (localized(language, path) !== address) return;
  const info = await pageInfo(language, path);
  if (!info) return;
  const entry = await pageOverride(address);
  const config: SeoValues = entry ? values.strip().parse(entry.value) :
    { ...empty, title: info.legacy?.title || "", description: info.legacy?.description || "" };
  return { info, config, revision: entry?.revision ?? 0 };
});
export async function saveSeo(address: string, patch: unknown, revision: number) {
  const current = await pageEditor(address);
  if (!current) return;
  const data = values.parse({ ...current.config, ...values.partial().parse(patch) });
  const result = await saveRecord("seo-pages/" + address, { ...data, path: address }, revision);
  revalidatePath(address.split("?")[0]);
  // A page's language alternatives and sitemap entries also depend on its indexability.
  revalidatePath("/", "layout"); revalidatePath("/sitemap.xml");
  return { ...data, revision: result };
}

export const defaultRobots = "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin";
export const robotsEditor = cache(async () => {
  const stored = await record<{ rules: string }>("settings/robots-txt");
  return { rules: stored?.value.rules ?? defaultRobots, revision: stored?.revision ?? 0 };
});
export function robotsDocument(rules: string) {
  const sitemap = new URL("/sitemap.xml", origin).href;
  const already = rules.split(/\r?\n/).some(line => /^sitemap\s*:/i.test(line) && line.replace(/^sitemap\s*:\s*/i, "").trim() === sitemap);
  return rules.trim() + (already ? "\n" : "\n\nSitemap: " + sitemap + "\n");
}
export async function saveRobots(input: unknown, revision: number) {
  const rules = z.string().trim().max(50000).refine(s => !s || (/^\s*user-agent\s*:\s*\S/im.test(s) &&
    s.split(/\r?\n/).every(line => /^\s*(?:#.*|[a-z][a-z-]*\s*:\s*[^<>]*)?$/i.test(line)) && !s.includes("\u0000")),
    "Добавьте группу User-agent и запишите каждую директиву на отдельной строке.").parse(input) || defaultRobots;
  const next = await saveRecord("settings/robots-txt", { rules }, revision);
  revalidatePath("/robots.txt");
  return { rules, revision: next };
}
