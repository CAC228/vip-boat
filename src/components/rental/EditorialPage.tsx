import Link from "next/link";
import { type EditorialSection } from "@/data/editorial";
import { interfaceText, localized, type Language } from "@/data/locale";
import { readMediaSettings, editorialContent } from "@/lib/content";
import { EnquireButton } from "../EnquireButton";
import { ExternalMedia } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";
import { CateringPartners } from "./CateringPartners";
import { InteriorHeading } from "./InteriorHeading";

const copy = {
  ru: { details: "Подробнее", menu: "Скачать пример меню", choose: "Подобрать судно", format: "Обсудить формат" },
  en: { details: "View details", menu: "Download sample menu (RU)", choose: "Explore the fleet", format: "Discuss the event" },
  zh: { details: "查看详情", menu: "下载菜单样本（俄语）", choose: "选择船只", format: "咨询活动安排" },
};

export async function EditorialPage({ section, language, slug }: { section: EditorialSection; language: Language; slug?: string }) {
  const collection = await editorialContent(section);
  const labels = copy[language];
  const nav = interfaceText[language];
  const selected = collection.items.find(item => item.slug === slug);
  const cruise = section === "cruises" ? await readMediaSettings() : undefined;
  const cruisePhotos = cruise?.cruisePhotos ?? [];
  const cruiseFrames = cruisePhotos.map((asset, index) => (
    <Photo key={asset} src={asset} sizes="(max-width: 860px) 94vw, 56vw" priority={index === 0} />
  ));
  if (cruise?.cruiseVideo) cruiseFrames.push(<ExternalMedia key="video" src={cruise.cruiseVideo} title={collection.title[language]} language={language}
    poster={cruisePhotos[0] && <Photo src={cruisePhotos[0]} sizes="(max-width: 860px) 94vw, 56vw" />} />);
  const cruiseCarousel = cruise && cruiseFrames.length > 0 && <MediaCarousel frames={cruiseFrames} label={collection.title[language]} language={language}
    autoplay className="editorial-carousel" />;
  const path = localized(language, `/${section}`);
  const fleet = localized(language, section === "catering" || section === "events" ? "/arenda-teplohoda" : "/arenda-yachty");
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
          <article className="editorial-feature">
            {cruiseCarousel || <Photo src={selected.image} label={selected.name[language]} sizes="(max-width: 860px) 94vw, 60vw" priority />}
            <div className="editorial-feature__body">
              {selected.duration && <p className="kicker">{selected.duration[language]}</p>}
              <p>{selected.description[language]}</p>
              <div className="editorial-actions">
                {selected.menu && <a className="plain-link" href={selected.menu} download>{labels.menu} ↓</a>}
                <EnquireButton note={selected.name[language]}>{labels.format}</EnquireButton>
                <Link href={fleet} className="link-arrow">{labels.choose} →</Link>
              </div>
            </div>
          </article>
        ) : (
          <ul className="editorial-list">
            {collection.items.map(item => (
              <li key={item.slug}>
                <article className="editorial-feature">
                  {cruiseCarousel || <Link href={`${path}/${item.slug}`} aria-label={item.name[language]}>
                    <Photo src={item.image} sizes="(max-width: 860px) 94vw, 58vw" />
                  </Link>}
                  <div className="editorial-feature__body">
                    {item.duration && <p className="kicker">{item.duration[language]}</p>}
                    <h2>{item.name[language]}</h2>
                    <p>{item.description[language]}</p>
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
        {section === "catering" && !selected && <CateringPartners language={language} />}
      </div>
    </>
  );
}
