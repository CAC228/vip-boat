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
import { fleetPaths, readMediaSettings, readSite } from "@/lib/content";
import { FavoritesList } from "@/components/rental/Favorites";

export type SectionProps = { params: Promise<{ section: string }> };

const supplementary = {
  "prodazha-yacht": { title: "Продажа яхт", description: "Подбор яхты, организация осмотра и сопровождение сделки." },
  "fotosessiya-na-yachte": { title: "Фотосессия на яхте", description: "Прогулка с фотографом по Неве и каналам или выход в Финский залив." },
  news: { title: "Новости", description: "Новости навигации, события на воде и рекомендации для прогулок." },
  sudovladeltsam: { title: "Судовладельцам", description: "Предложите судно для размещения в каталоге Vip Boat." },
};

function isSupplementary(value: string): value is keyof typeof supplementary {
  return Object.hasOwn(supplementary, value);
}

export function sectionParams(language: Language) {
  const sections = [...Object.keys(editorial), "contacts", "spasibo", "izbrannoe"];
  if (language === "ru") sections.push(...Object.keys(supplementary), ...Object.keys(documents));
  return sections.map((section) => ({ section }));
}

export async function sectionMetadata(language: Language, params: SectionProps["params"]) {
  const { section } = await params;
  const copy = interfaceText[language];
  let title: string;
  let description: string;
  if (isEditorialSection(section)) {
    title = editorial[section].title[language];
    description = editorial[section].description[language];
  } else if (section === "spasibo") {
    return pageMetadata(language, "/spasibo", enquiryText[language].title, enquiryText[language].received, { draft: true });
  } else if (section === "izbrannoe") {
    return pageMetadata(language, "/izbrannoe", copy.favorites, copy.favorites + " | Vip Boat", { draft: true });
  } else if (section === "contacts") {
    title = copy.contact;
    description = `Vip Boat · ${(await readSite()).phone}`;
  } else if (language === "ru" && isSupplementary(section)) {
    ({ title, description } = supplementary[section]);
  } else if (language === "ru" && Object.hasOwn(documents, section)) {
    return pageMetadata(language, `/${section}`, documents[section], "Документы Vip Boat", { multilingual: false, draft: true });
  } else notFound();
  return pageMetadata(language, `/${section}`, `${title} | Vip Boat`, description, {
    multilingual: !isSupplementary(section),
    draft: section === "news",
  });
}

export default async function Section({ language, params }: SectionProps & { language: Language }) {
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
        <FavoritesList language={language} vessels={(await fleetPaths()).map(({ name, href }) => ({ name, href }))} />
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
        <p>{site.legal.owner}</p>
        <div className="editorial-actions">{site.socials.slice(0, 2).map(item => <a key={item.label} className="link-arrow" href={item.href}>{item.label} ↗</a>)}</div>
      </div>
    </>
  );
  if (language !== "ru") notFound();
  if (section === "sudovladeltsam") return (
    <>
      <InteriorHeading home={home} title={supplementary.sudovladeltsam.title} subtitle={supplementary.sudovladeltsam.description} />
      <section className="interior-content owners">
        <div>
          <h2 className="h2">Добавить судно</h2>
          <p>Расскажите о судне, вместимости, причале и условиях аренды. Если есть галерея или видео, приложите ссылку. Мы свяжемся с вами и согласуем публикацию.</p>
        </div>
        <EnquireForm owner />
      </section>
    </>
  );
  if (Object.hasOwn(documents, section)) {
    const url = (await readMediaSettings()).documents?.[section];
    if (url) redirect(url);
    return (
    <>
      <InteriorHeading title={documents[section]} />
      <div className="interior-content document-page">
        <p>{documentPreviews[section]}</p>
        <p className="media-credit">Предварительная информация для прототипа. Утверждённая редакция появится здесь после согласования.</p>
      </div>
    </>
    );
  }
  if (!isSupplementary(section)) notFound();
  const page = supplementary[section];
  return (
    <>
      <InteriorHeading title={page.title} subtitle={page.description} />
      {section === "prodazha-yacht" ? <SaleSection /> : section === "news" ? (
        <div className="interior-content"><p>Материалы для раздела готовятся.</p></div>
      ) : (
        <div className="interior-content">
          <article className="editorial-feature">
            <Photo src="events" sizes="(max-width: 860px) 94vw, 50vw" priority />
            <div className="editorial-feature__body">
              <h2>Фотографии на воде</h2>
              <p>Согласуйте время, маршрут и подходящее судно. В калькуляторе аренды можно добавить фотографа.</p>
              <div className="editorial-actions"><EnquireButton note={page.title}>{copy.enquiry}</EnquireButton><Link href="/arenda-yachty" className="link-arrow">Выбрать яхту →</Link></div>
            </div>
          </article>
        </div>
      )}
    </>
  );
}
