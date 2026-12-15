import { PageSchema } from "@/components/PageSchema";
import { notFound, redirect } from "next/navigation";
import { BoatDetail } from "@/components/rental/BoatDetail";
import { EditorialPage } from "@/components/rental/EditorialPage";
import { editorial, isEditorialSection } from "@/data/editorial";
import { allVessels, isFleetSection } from "@/data/rental";
import { findVessel, editorialContent, saleContent, salePage, saleShownIn } from "@/lib/content";
import { SaleDetail } from "@/components/SaleDetail";
import { localized, type Language } from "@/data/locale";
import { pageMetadata } from "@/lib/metadata";

export type DetailProps = { params: Promise<{ section: string; slug: string }> };

export function generateStaticParams() {
  return [
    ...allVessels.map(({ section, slug }) => ({ section, slug })),
    ...Object.entries(editorial).flatMap(([section, collection]) => collection.items.map(({ slug }) => ({ section, slug }))),
  ];
}

async function leaveUntranslated(language: Language, section: string, slug: string) {
  if (language !== "zh") return;
  if (section === "prodazha-yacht") {
    const item = (await saleContent()).find(row => row.slug === slug && salePage(row));
    if (item && !saleShownIn(item, language)) redirect(localized(language, "/prodazha-yacht"));
    return;
  }
  const hidden = isFleetSection(section)
    ? Boolean(await findVessel(section, slug)) && !(await findVessel(section, slug, language))
    : isEditorialSection(section) && (await editorialContent(section)).items.some(item => item.slug === slug)
      && !(await editorialContent(section, language)).items.some(item => item.slug === slug);
  if (hidden) redirect(localized(language, "/" + section));
}

export async function detailMetadata(language: Language, params: DetailProps["params"]) {
  const { section, slug } = await params;
  await leaveUntranslated(language, section, slug);
  return pageMetadata(language, `/${section}/${slug}`);
}

export default async function Detail({ language, params }: DetailProps & { language: Language }) {
  const { section, slug } = await params;
  const schema = <PageSchema language={language} path={`/${section}/${slug}`} />;
  if (isFleetSection(section)) {
    const vessel = await findVessel(section, slug, language);
    if (vessel) return <>{schema}<BoatDetail vessel={vessel} language={language} /></>;
  }
  if (isEditorialSection(section) && (await editorialContent(section, language)).items.some(item => item.slug === slug)) {
    return <>{schema}<EditorialPage section={section} language={language} slug={slug} /></>;
  }
  if (section === "prodazha-yacht") {
    const item = (await saleContent()).find(row => row.slug === slug && salePage(row));
    if (item && saleShownIn(item, language)) return <>{schema}<SaleDetail item={item} language={language} /></>;
  }
  await leaveUntranslated(language, section, slug);
  notFound();
}
