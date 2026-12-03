import type { MetadataRoute } from "next";
import { languages, localized } from "@/data/locale";
import { fleetSections } from "@/data/rental";
import { editorial, type EditorialSection } from "@/data/editorial";
import { origin } from "@/lib/metadata";
import { fleetPaths, readPartners, editorialContent } from "@/lib/content";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [vessels, partners] = await Promise.all([fleetPaths(), readPartners()]);
  const articles = await Promise.all((Object.keys(editorial) as EditorialSection[]).map(async section =>
    ["/" + section, ...(await editorialContent(section)).items.map(item => "/" + section + "/" + item.slug)]));
  const paths = [
    "/", "/contacts",
    ...Object.keys(fleetSections).map(section => `/${section}`),
    ...vessels.map(vessel => vessel.href),
    ...partners.map(partner => "/catering/partners/" + partner.slug),
    ...articles.flat(),
  ];
  return [
    ...paths.flatMap(path => languages.map(language => ({ url: new URL(localized(language, path), origin).toString() }))),
    ...["/prodazha-yacht", "/fotosessiya-na-yachte", "/sudovladeltsam"].map(path => ({ url: new URL(path, origin).toString() })),
  ];
}
