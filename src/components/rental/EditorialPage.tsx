import Link from "next/link";
import { type EditorialCard, type EditorialSection } from "@/data/editorial";
import { interfaceText, localized, type Language } from "@/data/locale";
import { readMediaSettings, editorialContent } from "@/lib/content";
import { descriptionTeaser, isLongDescription } from "@/lib/editorial-copy";
import { EnquireButton } from "../EnquireButton";
import { ExternalMedia } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";
import { CateringPartners } from "./CateringPartners";
import { InteriorHeading } from "./InteriorHeading";
import { CruiseDetail, cruiseMaterials } from "./CruiseDetail";
import { RouteMedia } from "./RouteMedia";
import { fullSizePhoto, photoKey } from "@/lib/media";
import { CatalogDetails } from "./CatalogDetails";
import { ProgramTerms } from "./ProgramTerms";

const copy = {
  ru: { details: "Подробнее", menu: "Скачать меню", choose: "Подобрать судно", format: "Обсудить формат" },
  en: { details: "View details", menu: "Download menu (in Russian)", choose: "Explore the fleet", format: "Discuss the event" },
  zh: { details: "查看详情", menu: "下载菜单（俄语）", choose: "选择船只", format: "咨询活动安排" },
};

export async function EditorialPage({ section, language, slug }: { section: EditorialSection; language: Language; slug?: string }) {
  const collection = await editorialContent(section, language);
  const labels = copy[language];
  const nav = interfaceText[language];
  const selected = collection.items.find(item => item.slug === slug);
  const cruise = section === "cruises" ? await readMediaSettings() : undefined;
  if (selected && section === "cruises") return <CruiseDetail item={selected} language={language}
    sectionName={collection.title[language]} media={cruiseMaterials(selected, cruise)} />;
  function cruiseCarousel(item: EditorialCard) {
    if (!cruise) return null;
    const media = cruiseMaterials(item, cruise);
    if (media.images.length === 1 && !media.video) return null;
    const frames = media.images.map(asset => <Photo key={asset} src={asset} label={item.name[language]} sizes="(max-width: 860px) 94vw, 56vw" />);
    if (media.video) frames.push(<ExternalMedia key="video" src={media.video} title={item.name[language]} language={language}
      poster={<Photo src={item.image} sizes="(max-width: 860px) 94vw, 56vw" />} />);
    return <MediaCarousel frames={frames} label={item.name[language]} language={language} autoplay className="editorial-carousel" />;
  }
  const path = localized(language, `/${section}`);
  function routeMedia(item: EditorialCard, priority = false) {
    const image = item.routeMap || item.image;
    return <RouteMedia video={item.video} name={item.name[language]} language={language} priority={priority}
      image={image} cover={item.image} isMap={Boolean(item.routeMap)} href={fullSizePhoto(image)} />;
  }
  const fleet = localized(language, section === "catering" || section === "events" ? "/arenda-teplohoda" : "/arenda-yachty");
  const hasRouteMedia = section === "routes" && Boolean(selected?.video || selected?.routeMap);
  const seen = new Set<string>();
  const assets = selected ? [selected.image, ...(selected.photos ?? [])].filter(asset => {
    const key = photoKey(asset);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }) : [];
  const gallery = selected && assets.length > 1 && <MediaCarousel frames={assets.map((asset, i) =>
    <Photo key={asset} src={asset} label={selected.name[language]} sizes="(max-width: 860px) 94vw, 60vw" priority={!hasRouteMedia && i === 0} />)}
    label={selected.name[language]} language={language} autoplay={section === "catering"} className="editorial-carousel" />;
  return (
    <>
      <InteriorHeading
        title={selected?.name[language] ?? collection.title[language]}
        subtitle={selected ? undefined : collection.description[language]}
        parent={selected ? { href: path, label: collection.title[language] } : undefined}
        home={{ href: localized(language), label: nav.home }}
      />
      <div className="interior-content editorial">
        {selected ? (
          <article className="editorial-feature" data-long-copy={isLongDescription(selected.description[language], language) || undefined}>
            {hasRouteMedia ? routeMedia(selected, true)
              : gallery || <Photo src={selected.image} label={selected.name[language]} sizes="(max-width: 860px) 94vw, 60vw" priority />}
            <div className="editorial-feature__body">
              {selected.duration && <p className="kicker">{selected.duration[language]}</p>}
              <p className="editorial-description">{selected.description[language]}</p>
              <ProgramTerms item={selected} language={language} />
              <div className="editorial-actions">
                {selected.menu && <a className="plain-link" href={selected.menu} download>{labels.menu} ↓</a>}
                <EnquireButton note={selected.name[language]}>{labels.format}</EnquireButton>
                <Link href={fleet} className="link-arrow">{labels.choose} →</Link>
              </div>
            </div>
          </article>
        ) : (
          <ul className="editorial-list">
            {collection.items.map((item, index) => (
              <li key={item.slug}>
                <article className="editorial-feature">
                  {(section === "routes" && item.video && routeMedia(item, index === 0)) || cruiseCarousel(item) || <Link href={`${path}/${item.slug}`} aria-label={item.name[language]}>
                    <Photo src={item.image} sizes="(max-width: 860px) 94vw, 58vw" />
                  </Link>}
                  <div className="editorial-feature__body">
                    {item.duration && <p className="kicker">{item.duration[language]}</p>}
                    <h2>{item.name[language]}</h2>
                    <p>{descriptionTeaser(item.description[language], language)}</p>
                    <div className="editorial-actions">
                      <Link href={`${path}/${item.slug}`} className="link-arrow">{labels.details} →</Link>
                      {item.menu && <a className="plain-link" href={item.menu} download>{labels.menu} ↓</a>}
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
        {hasRouteMedia && gallery}
        {selected && <CatalogDetails item={selected} language={language} />}
        {selected?.video && section !== "routes" && <div className="vessel-video__player"><ExternalMedia src={selected.video} title={selected.name[language]} language={language}
          poster={<Photo src={selected.image} label={selected.name[language]} sizes="(max-width: 860px) 94vw, 960px" />} /></div>}
        {section === "catering" && !selected && <CateringPartners language={language} />}
      </div>
    </>
  );
}
