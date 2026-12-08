import { cache } from "react";
import { documents, documentPreviews, editorial, isEditorialSection, type EditorialSection } from "@/data/editorial";
import { interfaceText, languages, localized, type Language } from "@/data/locale";
import { fleetSectionCopy, fleetSections, isFleetSection } from "@/data/rental";
import { supplementary, internationalHome, boatSummary } from "@/data/pages";
import { enquiryText } from "@/data/enquiries";
import { vesselRows, editorialRows, readSite, partnerRows, readMediaSettings } from "./content";
import { sourceSeo } from "./imported-catalog";

export const origin = new URL(process.env.VIP_BOAT_SITE_URL || "https://rentmarine.ru");

export type PageInfo = {
  name: string; description: string; type?: string; image?: string; price?: number;
  capacity?: number; length?: string; sectionName?: string; hourly?: boolean;
  legacy?: { title?: string; description?: string }; noindex?: boolean; singleLanguage?: boolean; draft?: boolean;
};

export function splitPage(address: string) {
  const match = /^\/(en|zh)(\/.*)?$/.exec(address);
  return match ? { language: match[1] as Language, path: match[2] || "/" } : { language: "ru" as const, path: address };
}

export const pageInfo = cache(async (language: Language, path: string): Promise<PageInfo | undefined> => {
  const copy = interfaceText[language];
  if (path === "/") {
    const site = await readSite();
    const text = language === "ru" ? { title: site.heroTitle.join(" "), description: site.heroText } : internationalHome[language];
    return { name: text.title, description: text.description, image: site.heroPhotos[0] };
  }
  const [section, slug, sub] = path.slice(1).split("/");
  if (!section || !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+){0,2}$/.test(path)) return;
  if (isFleetSection(section) && !sub) {
    if (!slug) {
      const c = fleetSectionCopy(section, language);
      return { name: c.title, description: c.description, type: "CollectionPage" };
    }
    const boat = (await vesselRows()).find(v => v.section === section && v.slug === slug);
    if (boat) return { name: boat.name, description: boatSummary(boat, language), image: boat.images[0],
      price: boat.price, capacity: boat.capacity, length: boat.length, hourly: true, sectionName: fleetSectionCopy(section, language).title,
      draft: !boat.published, legacy: language === "ru" ? { ...sourceSeo(path), ...boat.seo } : undefined };
    return;
  }
  if (section === "catering" && slug === "partners" && sub) {
    const partner = (await partnerRows()).find(p => p.slug === sub);
    if (partner) return { name: partner.name, description: partner.description, image: partner.photos[0], draft: !partner.published };
    return;
  }
  if (isEditorialSection(section) && !sub) {
    const collection = editorial[section];
    if (!slug) return { name: collection.title[language], description: collection.description[language], type: "CollectionPage" };
    const item = (await editorialRows(section)).find(i => i.slug === slug);
    if (item) return { name: item.name[language], description: item.description[language], image: item.image,
      price: item.priceFrom, draft: !item.published, legacy: language === "ru" ? sourceSeo(path) : undefined };
    return;
  }
  if (slug || sub) return;
  if (section === "contacts") return { name: copy.contact, description: "Vip Boat · " + (await readSite()).phone, type: "ContactPage" };
  if (section === "spasibo") return { name: enquiryText[language].title, description: enquiryText[language].received, noindex: true };
  if (section === "izbrannoe") return { name: copy.favorites, description: copy.favorites, noindex: true };
  if (language !== "ru") return;
  if (Object.hasOwn(supplementary, section)) {
    const p = supplementary[section as keyof typeof supplementary];
    return { name: p.title, description: p.description, singleLanguage: true, noindex: section === "news" };
  }
  if (Object.hasOwn(documents, section)) return { name: documents[section], description: documentPreviews[section], noindex: true, singleLanguage: true };
});

export type PageLink = { address: string; name: string; noindex?: boolean; redirected?: boolean; draft?: boolean };
export const pageDirectory = cache(async (): Promise<PageLink[]> => {
  const [boats, partners, media, sections, home] = await Promise.all([
    vesselRows(), partnerRows(), readMediaSettings(),
    Promise.all((Object.keys(editorial) as EditorialSection[]).map(async key => [key, await editorialRows(key)] as const)),
    readSite(),
  ]);
  const pages: PageLink[] = [];
  for (const language of languages) {
    const copy = interfaceText[language];
    const add = (path: string, name: string, noindex = false, draft = false) => pages.push({ address: localized(language, path), name, noindex, draft });
    add("/", language === "ru" ? home.heroTitle.join(" ") : internationalHome[language].title);
    add("/contacts", copy.contact); add("/izbrannoe", copy.favorites, true); add("/spasibo", enquiryText[language].title, true);
    for (const section of Object.keys(fleetSections)) if (isFleetSection(section)) add("/" + section, fleetSectionCopy(section, language).title);
    for (const boat of boats) add(boat.href, boat.name, false, !boat.published);
    for (const [section, entries] of sections) {
      add("/" + section, editorial[section].title[language]);
      for (const entry of entries) add("/" + section + "/" + entry.slug, entry.name[language], false, !entry.published);
    }
    for (const partner of partners) add("/catering/partners/" + partner.slug, partner.name, false, !partner.published);
  }
  for (const [slug, p] of Object.entries(supplementary)) pages.push({ address: "/" + slug, name: p.title, noindex: slug === "news" });
  for (const [slug, name] of Object.entries(documents)) pages.push({ address: "/" + slug, name, noindex: true, redirected: Boolean(media.documents?.[slug]) });
  return pages;
});
