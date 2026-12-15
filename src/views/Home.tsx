import { PageSchema } from "@/components/PageSchema";
import { Hero } from "@/components/Hero";
import { CategoryStrip } from "@/components/CategoryStrip";
import { Manifesto } from "@/components/Manifesto";
import { Reasons } from "@/components/Reasons";
import { FeaturedBoats } from "@/components/FeaturedBoats";
import { Vessels } from "@/components/Vessels";
import { CategoryTiles } from "@/components/CategoryTiles";
import { BoatsCatalog } from "@/components/BoatsCatalog";
import { Occasions } from "@/components/Occasions";
import { Reviews } from "@/components/Reviews";
import { SocialVideos } from "@/components/SocialVideos";
import { isEditorialSection } from "@/data/editorial";
import { isFleetSection } from "@/data/rental";
import { localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";
import { categories } from "@/data/site";
import { pageMetadata } from "@/lib/metadata";
import { fleetContent, editorialContent } from "@/lib/content";

export function homeMetadata(language: Language) {
  return pageMetadata(language, "/");
}

export default function Home({ language }: { language: Language }) {
  return <><PageSchema language={language} path="/" /><HomeContent language={language} /></>;
}

async function HomeContent({ language }: { language: Language }) {
  const copy = t(language);
  const yachts = await fleetContent("arenda-yachty", language);
  const homeCategories = await Promise.all(categories.map(async category => {
    const section = category.href.slice(1);
    const label = language === "ru" ? category.label : copy.categories[category.href] ?? category.label;
    const href = localized(language, category.href);
    if (isFleetSection(section)) {
      const vessels = await fleetContent(section, language);
      return { ...category, label, href, count: vessels.length, image: section === "arenda-parusnyh-yacht" ? vessels[0]?.images[0] ?? category.image : category.image };
    }
    if (isEditorialSection(section)) return { ...category, label, href, count: (await editorialContent(section, language)).items.length };
    return { ...category, label, href };
  }));
  return (
    <>
      <Hero language={language} />
      <CategoryStrip categories={homeCategories} label={copy.home.categories} />
      <Manifesto language={language} />
      <Reasons language={language} />
      {yachts.length > 0 && <FeaturedBoats yachts={yachts} language={language} />}
      <Vessels language={language} />
      <CategoryTiles categories={homeCategories} kicker={copy.home.tilesKicker} title={copy.home.tilesTitle} />
      <BoatsCatalog yachts={yachts} language={language} />
      <Occasions language={language} />
      <SocialVideos language={language} />
      <Reviews language={language} />
    </>
  );
}
