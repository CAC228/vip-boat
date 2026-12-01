import type { MetadataRoute } from "next";
import { languages, localized } from "@/data/locale";
import { fleetSections } from "@/data/rental";
import { editorial } from "@/data/editorial";
import { origin } from "@/lib/metadata";
import { fleetPaths, readPartners } from "@/lib/content";

export const revalidate = 120;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [vessels, partners] = await Promise.all([fleetPaths(), readPartners()]);
  const paths = [
    "/", "/contacts",
    ...Object.keys(fleetSections).map(section => `/${section}`),
    ...vessels.map(vessel => vessel.href),
    ...partners.map(partner => "/catering/partners/" + partner.slug),
    ...Object.entries(editorial).flatMap(([section, collection]) => [
      `/${section}`, ...collection.items.map(({ slug }) => `/${section}/${slug}`),
    ]),
  ];
  return [
    ...paths.flatMap(path => languages.map(language => ({ url: new URL(localized(language, path), origin).toString() }))),
    ...["/prodazha-yacht", "/fotosessiya-na-yachte", "/sudovladeltsam"].map(path => ({ url: new URL(path, origin).toString() })),
  ];
}
