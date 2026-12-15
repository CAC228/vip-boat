import Link from "next/link";
import { editorial } from "@/data/editorial";
import { interfaceText, localized, type Language } from "@/data/locale";
import { partnerText, readPartners, type Partner } from "@/lib/content";
import { descriptionTeaser, isLongDescription } from "@/lib/editorial-copy";
import { EnquireButton } from "../EnquireButton";
import { ExternalMedia } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";
import { InteriorHeading } from "./InteriorHeading";

const copy = {
  ru: { title: "Кейтеринг от партнёров", ask: "Подобрать меню", description: "Подберём меню и формат подачи под ваше мероприятие на воде.", details: "Посмотреть меню", photos: "Фото и видео", menus: { banquet: "Банкетное меню", reception: "Фуршетное меню", lunch: "Меню обедов" } },
  en: { title: "Catering partners", ask: "Discuss your menu", description: "We help you pick a menu and service style for your event on the water.", details: "View menus", photos: "Photos and video", menus: { banquet: "Banquet menu", reception: "Reception menu", lunch: "Lunch menu" } },
  zh: { title: "餐饮合作伙伴", ask: "咨询菜单", description: "我们将为您的水上活动提供菜单及餐饮服务建议。", details: "查看菜单", photos: "图片与视频", menus: { banquet: "宴会菜单", reception: "酒会菜单", lunch: "午餐菜单" } },
};

export async function CateringPartners({ language }: { language: Language }) {
  const partners = await readPartners();
  const labels = copy[language];
  return (
    <section className="catering-partners">
      <h2 className="h2">{labels.title}</h2>
      {partners.length ? <ul className="cards cards--3">
        {partners.map(partner => {
          const href = localized(language, "/catering/partners/" + partner.slug);
          const text = partnerText(partner, language);
          return <li key={partner.slug}><article className="partner-preview flex h-full flex-col bg-sand wrap-anywhere">
            {partner.photos[0] && <Link href={href} tabIndex={-1} aria-label={text.name}>
              <Photo src={partner.photos[0]} />
            </Link>}
            <div className="partner-preview__body flex flex-1 flex-col items-start">
              <h3>{text.name}</h3>
              <p>{descriptionTeaser(text.description, language)}</p>
              <Link className="link-arrow" href={href}>{labels.details} →</Link>
            </div>
          </article></li>;
        })}
      </ul> : <p>{labels.description}</p>}
      <EnquireButton note={labels.title}>{labels.ask}</EnquireButton>
    </section>
  );
}

export function CateringPartnerDetail({ partner: source, language }: { partner: Partner; language: Language }) {
  const labels = copy[language];
  const text = partnerText(source, language);
  const partner = { ...source, name: text.name };
  const frames = partner.photos.map((asset, index) => <Photo key={asset} src={asset} label={partner.name} sizes="(max-width: 860px) 94vw, 55vw" priority={index === 0} />);
  if (partner.video) frames.push(<ExternalMedia key="video" src={partner.video} title={partner.name} language={language}
    poster={partner.photos[0] && <Photo src={partner.photos[0]} sizes="(max-width: 860px) 94vw, 55vw" />} />);
  const menus = Object.entries(partner.menus) as [keyof Partner["menus"], string | undefined][];
  const description = text.description;
  return <>
    <InteriorHeading title={partner.name} home={{ href: localized(language), label: interfaceText[language].home }}
      parent={{ href: localized(language, "/catering"), label: editorial.catering.title[language] }} />
    <div className="interior-content">
      <article className={frames.length ? "editorial-feature" : "partner-note"} data-long-copy={isLongDescription(description, language) || undefined}>
        {frames.length > 0 && <MediaCarousel frames={frames} label={labels.photos} language={language} className="editorial-carousel" />}
        <div className="editorial-feature__body">
          <p className="editorial-description">{description}</p>
          <div className="editorial-actions">
            {menus.map(([kind, url]) => url && <a key={kind} href={url} className="link-arrow" target="_blank" rel="noreferrer"
              download={url.startsWith("/") || undefined}>{labels.menus[kind]} ↗</a>)}
          </div>
          <div className="editorial-actions"><EnquireButton note={partner.name}>{labels.ask}</EnquireButton></div>
        </div>
      </article>
    </div>
  </>;
}
