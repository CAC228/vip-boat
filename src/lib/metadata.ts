import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { languages, localized, type Language } from "@/data/locale";
import { responsivePhoto } from "./media";
import { publicMediaUrl } from "./media-urls";
import { origin, pageInfo } from "./seo-pages";
import { sourceProductSchema } from "./catalog-source";
import { readSite } from "./content";
import { pageEditor, pageOverride, isIndexable, isSelfCanonical, type SchemaNode } from "./seo-settings";

export { origin };
const effectivePage = cache(async (language: Language, path: string, previewDraft = false) => {
  const address = localized(language, path);
  const result = await pageEditor(address);
  if (!result || (result.info.draft && !previewDraft)) notFound();
  const { config, info } = result;
  const title = config.title || info.name;
  const description = config.description || info.description;
  const canonical = new URL(config.canonical || address, origin).href;
  const asset = info.image && (responsivePhoto(info.image, "100vw")?.src || publicMediaUrl(info.image));
  return { address, title, description, canonical, config, info, image: new URL(asset || "/media/hero-1200.webp", origin).href };
});

export async function pageMetadata(language: Language, path: string): Promise<Metadata> {
  const { title, description, canonical, config, info, image } = await effectivePage(language, path);
  const alternates: Record<string, string> = {};
  if (!info.singleLanguage) {
    await Promise.all(languages.map(async lang => {
      const address = localized(lang, path);
      if (lang !== language && lang === "zh" && !(await pageInfo(lang, path))) return;
      const settings = (await pageOverride(address))?.value;
      if (isIndexable(info.noindex, settings?.indexing) && isSelfCanonical(address, settings?.canonical)) {
        alternates[lang === "zh" ? "zh-Hans" : lang] = new URL(address, origin).href;
      }
    }));
    if (alternates.ru) alternates["x-default"] = alternates.ru;
  }
  return {
    title: { absolute: title }, description,
    robots: { index: isIndexable(info.noindex, config.indexing), follow: config.following === "follow" },
    alternates: { canonical, languages: alternates },
    openGraph: { title, description, url: canonical, type: "website", siteName: "Vip Boat",
      locale: { ru: "ru_RU", en: "en_GB", zh: "zh_CN" }[language], images: [{ url: image, alt: info.name }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export async function structuredPage(language: Language, path: string, previewDraft = false) {
  const { info, config, canonical, image, title, description } = await effectivePage(language, path, previewDraft);
  const withContext = (node: SchemaNode) => ({ "@context": "https://schema.org", ...node });
  if (config.schema) return Array.isArray(config.schema) ? config.schema.map(withContext) : withContext(config.schema);
  const page: SchemaNode = { "@type": info.type || "WebPage", "@id": canonical + "#webpage", url: canonical,
    name: title, description, inLanguage: language === "zh" ? "zh-Hans" : language,
    isPartOf: { "@id": new URL("/#website", origin).href } };
  const graph: SchemaNode[] = [page];
  const product = language === "ru" ? await sourceProductSchema(path) : undefined;
  const organization = new URL("/#organization", origin).href;
  if (path === "/" || product) graph.push({ "@type": "WebSite", "@id": new URL("/#website", origin).href,
    url: origin.origin + "/", name: "Vip Boat", ...(product && { publisher: { "@id": organization } }) });
  if (product) {
    const site = await readSite();
    graph.push({ "@type": ["LocalBusiness", "TravelAgency"], "@id": organization, name: "Vip Boat", url: origin.origin + "/",
      telephone: site.phone, logo: new URL("/icon.png", origin).href, address: { "@type": "PostalAddress", addressCountry: "RU", addressLocality: site.city } });
    page.breadcrumb = { "@id": canonical + "#breadcrumb" };
    const trail = [["Главная", origin.origin + "/"], [info.sectionName, new URL("/" + path.split("/")[1], origin).href], [info.name, canonical]];
    graph.push({ "@type": "BreadcrumbList", "@id": canonical + "#breadcrumb", itemListElement: trail.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) });
  }
  if (info.price !== undefined) {
    page.mainEntity = { "@id": canonical + "#rental" };
    const additionalProperty = product?.additionalProperty.map(property => {
      if (property.name === "Вместимость") return { ...property, value: String(info.capacity) };
      if (property.name === "Длина" && info.length) return { ...property, value: info.length + " м" };
      return property;
    });
    graph.push({ ...product, ...(product && { additionalProperty, provider: { "@id": organization } }),
      "@type": product ? ["Product", "Service"] : "Service", "@id": canonical + "#rental", name: info.name,
      description: info.description, url: canonical, image, offers: { "@type": "Offer", url: canonical, price: info.price, priceCurrency: "RUB",
        ...(info.hourly && { priceSpecification: { "@type": "UnitPriceSpecification", price: info.price, priceCurrency: "RUB", unitCode: "HUR" } }) } });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}
