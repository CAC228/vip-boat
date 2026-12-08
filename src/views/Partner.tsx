import { PageSchema } from "@/components/PageSchema";
import { notFound } from "next/navigation";
import { CateringPartnerDetail } from "@/components/rental/CateringPartners";
import { readPartners } from "@/lib/content";
import type { Language } from "@/data/locale";
import { pageMetadata } from "@/lib/metadata";

export type PartnerProps = { params: Promise<{ slug: string }> };

async function partnerBySlug(params: PartnerProps["params"]) {
  const { slug } = await params;
  const partner = (await readPartners()).find(item => item.slug === slug);
  if (!partner) notFound();
  return partner;
}

export async function partnerMetadata(language: Language, params: PartnerProps["params"]) {
  const partner = await partnerBySlug(params);
  return pageMetadata(language, "/catering/partners/" + partner.slug);
}

export default async function Partner({ language, params }: PartnerProps & { language: Language }) {
  const partner = await partnerBySlug(params);
  return <><PageSchema language={language} path={"/catering/partners/" + partner.slug} /><CateringPartnerDetail partner={partner} language={language} /></>;
}
