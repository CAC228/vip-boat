import { PageSchema } from "@/components/PageSchema";
import { supplementary, vesselName } from "@/data/pages";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { editorial, documents, documentPreviews, isEditorialSection } from "@/data/editorial";
import { interfaceText, localized, type Language } from "@/data/locale";
import { pageMetadata } from "@/lib/metadata";
import { EditorialPage } from "@/components/rental/EditorialPage";
import { InteriorHeading } from "@/components/rental/InteriorHeading";
import { EnquireButton } from "@/components/EnquireButton";
import { EnquireForm } from "@/components/EnquireForm";
import { SaleSection } from "@/components/SaleSection";
import { Photo } from "@/components/Photo";
import { enquiryText } from "@/data/enquiries";
import { editorialContent, fleetPaths, readMediaSettings, readSite } from "@/lib/content";
import { FavoritesList } from "@/components/rental/Favorites";
import { socialLabel, t } from "@/i18n/messages";

export type SectionProps = { params: Promise<{ section: string }> };

function isSupplementary(value: string): value is keyof typeof supplementary {
  return Object.hasOwn(supplementary, value);
}

export function sectionParams(language: Language) {
  const sections = [...Object.keys(editorial), "contacts", "spasibo", "izbrannoe", "prodazha-yacht", "sudovladeltsam"];
  if (language === "ru") sections.push("fotosessiya-na-yachte", "news", ...Object.keys(documents));
  return sections.map((section) => ({ section }));
}

export async function sectionMetadata(language: Language, params: SectionProps["params"]) {
  const { section } = await params;
  return pageMetadata(language, "/" + section);
}

export default async function Section(props: SectionProps & { language: Language }) {
  const { section } = await props.params;
  return <><PageSchema language={props.language} path={"/" + section} /><SectionContent {...props} /></>;
}

async function SectionContent({ language, params }: SectionProps & { language: Language }) {
  const { section } = await params;
  if (isEditorialSection(section)) return <EditorialPage section={section} language={language} />;
  const copy = interfaceText[language];
  const home = { href: localized(language), label: copy.home };
  if (section === "spasibo") return (
    <>
      <InteriorHeading home={home} title={enquiryText[language].title} subtitle={enquiryText[language].received} />
      <div className="interior-content"><Link className="btn btn--solid" href={home.href}>{copy.home}</Link></div>
    </>
  );
  if (section === "izbrannoe") return (
    <>
      <InteriorHeading home={home} title={copy.favorites} />
      <div className="interior-content">
        <FavoritesList language={language} vessels={(await fleetPaths()).map(vessel => ({ name: vesselName(vessel, language), href: vessel.href }))} />
      </div>
    </>
  );
  const site = await readSite();
  if (section === "contacts") return (
    <>
      <InteriorHeading home={home} title={copy.contact} />
      <div className="interior-content contact-page">
        <a href={site.phoneHref}>{site.phone}</a>
        {site.email && <a href={"mailto:" + site.email}>{site.email}</a>}
        {language === "ru" && <p>{site.legal.owner}</p>}
        <div className="editorial-actions">{site.socials.slice(0, 2).map(item => <a key={item.label} className="link-arrow" href={item.href}>{socialLabel(item.label, language)} ↗</a>)}</div>
      </div>
    </>
  );
  const pages = t(language).pages;
  if (section === "sudovladeltsam") return (
    <>
      <InteriorHeading home={home} title={pages.sudovladeltsam.title} subtitle={pages.sudovladeltsam.description} />
      <section className="interior-content owners grid">
        <div>
          <h2 className="h2">{t(language).owners.title}</h2>
          <p>{t(language).owners.text}</p>
        </div>
        <EnquireForm owner language={language} />
      </section>
    </>
  );
  if (section === "prodazha-yacht") return (
    <>
      <InteriorHeading home={home} title={pages["prodazha-yacht"].title} subtitle={pages["prodazha-yacht"].description} />
      <SaleSection language={language} />
    </>
  );
  if (language !== "ru") notFound();
  if (Object.hasOwn(documents, section)) {
    const url = (await readMediaSettings()).documents?.[section];
    if (url) redirect(url);
    return (
    <>
      <InteriorHeading title={documents[section]} />
      <div className="interior-content document-page max-w-[860px]">
        <p>{documentPreviews[section]}</p>
        <p className="media-credit">Здесь приведена краткая информация. <Link href="/contacts">Запросить полный текст документа</Link></p>
      </div>
    </>
    );
  }
  if (!isSupplementary(section)) notFound();
  const page = supplementary[section];
  const photography = section === "fotosessiya-na-yachte"
    ? (await editorialContent("events")).items.filter(item => item.slug.includes("fotosessiya")) : [];
  return (
    <>
      <InteriorHeading title={page.title} subtitle={page.description} />
      {section === "news" ? (
        <div className="interior-content"><p>Публикаций пока нет.</p></div>
      ) : (
        <div className="interior-content">
          <article className="editorial-feature">
            <Photo src="events" sizes="(max-width: 860px) 94vw, 50vw" priority />
            <div className="editorial-feature__body">
              <h2>Фотографии на воде</h2>
              <p>Согласуйте время, маршрут и подходящее судно. В калькуляторе аренды можно добавить фотографа.</p>
              {photography.length > 0 && <ul>{photography.map(item => <li key={item.slug}>
                <Link className="plain-link" href={"/events/" + item.slug}>{item.name.ru}</Link>
              </li>)}</ul>}
              <div className="editorial-actions"><EnquireButton note={page.title}>{copy.enquiry}</EnquireButton><Link href="/arenda-yachty" className="link-arrow">Выбрать яхту →</Link></div>
            </div>
          </article>
        </div>
      )}
    </>
  );
}
