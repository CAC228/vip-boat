import { PageSchema } from "@/components/PageSchema";
import { notFound } from "next/navigation";
import { BoatDetail } from "@/components/rental/BoatDetail";
import { EditorialPage } from "@/components/rental/EditorialPage";
import { editorial, isEditorialSection } from "@/data/editorial";
import { allVessels, isFleetSection } from "@/data/rental";
import { findVessel, editorialContent } from "@/lib/content";
import type { Language } from "@/data/locale";
import { pageMetadata } from "@/lib/metadata";

export type DetailProps = { params: Promise<{ section: string; slug: string }> };

export function generateStaticParams() {
  return [
    ...allVessels.map(({ section, slug }) => ({ section, slug })),
    ...Object.entries(editorial).flatMap(([section, collection]) => collection.items.map(({ slug }) => ({ section, slug }))),
  ];
}

export async function detailMetadata(language: Language, params: DetailProps["params"]) {
  const { section, slug } = await params;
  return pageMetadata(language, `/${section}/${slug}`);
}

export default async function Detail({ language, params }: DetailProps & { language: Language }) {
  const { section, slug } = await params;
  const schema = <PageSchema language={language} path={`/${section}/${slug}`} />;
  if (isFleetSection(section)) {
    const vessel = await findVessel(section, slug);
    if (vessel) return <>{schema}<BoatDetail vessel={vessel} language={language} /></>;
  }
  if (isEditorialSection(section) && (await editorialContent(section)).items.some(item => item.slug === slug)) {
    return <>{schema}<EditorialPage section={section} language={language} slug={slug} /></>;
  }
  notFound();
}
