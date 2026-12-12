import Link from "next/link";
import type { EditorialCard } from "@/data/editorial";
import { azimutTour, bocharovVideo } from "@/data/showcase";
import { interfaceText, localized, type Language } from "@/data/locale";
import type { MediaSettings } from "@/lib/content";
import { fullSizePhoto, photoKey } from "@/lib/media";
import { EnquireButton } from "../EnquireButton";
import { ExternalMedia } from "../ExternalMedia";
import { Photo } from "../Photo";
import { PierMap } from "./PierMap";
import { VesselGallery, type VesselGalleryPhoto } from "./VesselGallery";
import { VesselPlans } from "./VesselPlans";
import { VirtualTour } from "./VirtualTour";
import { CatalogDetails } from "./CatalogDetails";
import { ProgramTerms } from "./ProgramTerms";

const copy = {
  ru: { photos: "Фотографии круиза", places: "Посещаемые места", gallery: "На борту", tour: "Тур по каюте", cabin: "Описание каюты", story: "О круизе", included: "Что входит", pier: "Причал отправления", video: "Видеообзор круиза", map: "Схема маршрута", plan: "Планировка судна", plans: "Маршрут и судно", enquire: "Обсудить круиз" },
  en: { photos: "Cruise photos", places: "Places to visit", gallery: "On board", tour: "Cabin tour", cabin: "Cabin accommodation", story: "About the cruise", included: "What's included", pier: "Departure pier", video: "Cruise video", map: "Route map", plan: "Deck plan", plans: "Route and deck plans", enquire: "Enquire about this cruise" },
  zh: { photos: "游轮照片", places: "沿途景点", gallery: "船上设施", tour: "客舱导览", cabin: "客舱介绍", story: "行程介绍", included: "包含项目", pier: "出发码头", video: "游轮视频", map: "线路图", plan: "甲板平面图", plans: "航线与船舶平面图", enquire: "咨询游轮行程" },
};

export function cruiseMaterials(item: EditorialCard, defaults?: MediaSettings) {
  const shared = item.mediaMode === "shared" ? defaults : undefined;
  const places = item.placePhotos ?? [];
  const onboard = item.galleryPhotos?.length ? item.galleryPhotos : shared?.cruisePhotos ?? [];
  const unique = new Map<string, string>();
  for (const asset of [item.image, ...places, ...onboard]) {
    const key = photoKey(asset);
    if (!unique.has(key)) unique.set(key, asset);
  }
  return { places, onboard, images: [...unique.values()], video: item.video || shared?.cruiseVideo };
}

export function CruiseDetail({ item, sectionName, media, language }: {
  item: EditorialCard; sectionName: string; media: ReturnType<typeof cruiseMaterials>; language: Language;
}) {
  const l = copy[language];
  const name = item.name[language];
  const groupLabels = { title: l.photos, exterior: l.places, interior: item.galleryTitle?.[language] || l.gallery };
  const places = new Set(media.places.map(photoKey));
  const onboard = new Set(media.onboard.map(photoKey));
  const photos: VesselGalleryPhoto[] = media.images.map(asset => {
    const key = photoKey(asset);
    const areas: VesselGalleryPhoto["areas"] = [];
    if (places.has(key)) areas.push("exterior");
    if (onboard.has(key)) areas.push("interior");
    const label = areas.length ? groupLabels[areas[0]] + " · " + name : name;
    return { asset, areas, frame: <Photo src={asset} label={label} sizes="(max-width: 860px) 96vw, 1120px" /> };
  });
  const previews = (["exterior", "interior"] as const).flatMap(area => {
    const album = photos.filter(photo => photo.areas.includes(area));
    const photo = album.find(photo => photo.asset !== item.image) ?? album[0];
    return photo ? [{ asset: photo.asset, area, image: <Photo src={photo.asset} sizes="(max-width: 680px) 44vw, 18vw" /> }] : [];
  });
  const plans = [[l.map, item.routeMap], [l.plan, item.deckPlan]].flatMap(([title, asset]) => asset && title
    ? [{ title, href: fullSizePhoto(asset), photo: <Photo src={asset} label={title} sizes="(max-width: 1066px) 90vw, 960px" /> }] : []);
  const paragraphs = (value?: string) => value?.split(/\r?\n/).map(line => line.trim()).filter(Boolean) ?? [];
  const included = paragraphs(item.included?.[language]);
  const programPhoto = item.cabinPhoto || media.onboard.find(asset => photoKey(asset) !== photoKey(item.image));
  return <article className="interior-content vessel-detail cruise-detail">
    <nav className="vessel-detail__trail flex flex-wrap gap-2 mb-3 text-muted text-[13px]" aria-label={sectionName}>
      <Link href={localized(language)}>{interfaceText[language].home}</Link><span aria-hidden="true">/</span>
      <Link href={localized(language, "/cruises")}>{sectionName}</Link>
    </nav>
    <VesselGallery name={name} language={language} groupLabels={groupLabels} photos={photos} previews={previews}
      cover={<Photo src={item.image} label={name} sizes="(max-width: 680px) 94vw, 64vw" priority />}
      galleryPreview={<Photo src={media.images.at(-1)!} sizes="(max-width: 680px) 44vw, 18vw" />}
      tour={item.cabinTour && <VirtualTour url={item.cabinTour} name={item.cabinTour === azimutTour ? "Azimut 62S" : name}
        caption={l.tour} showModel={item.cabinTour === azimutTour} language={language}
        preview={<Photo src={item.cabinPhoto || media.onboard[0] || item.image} sizes="(max-width: 680px) 44vw, 18vw" />} />}>
      <div className="vessel-panorama__info absolute z-2 pointer-events-none"><h1>{name}</h1>
        {item.duration && <p className="vessel-panorama__facts flex flex-wrap mt-2.5">{item.duration[language]}</p>}
      </div>
    </VesselGallery>
    <div className="vessel-actions flex items-center flex-wrap gap-2 pt-3.5 pb-4 px-0 border-b border-b-rule"><EnquireButton note={name}>{l.enquire}</EnquireButton>
      <ProgramTerms item={item} language={language} />
      {media.video && <a className="plain-link" href="#cruise-video">{l.video} ↓</a>}
      {item.menu && <a className="plain-link" href={item.menu} download>{interfaceText[language].menu} ↓</a>}
    </div>
    <div className="cruise-detail__body grid">
      <div className="cruise-detail__story grid min-w-0">
        {item.cabinDescription && <section><h2 className="vessel-section-title">{l.cabin}</h2>
          {paragraphs(item.cabinDescription?.[language]).map((line, i) => <p key={i}>{line}</p>)}
        </section>}
        <section className="cruise-program flow-root">
          {programPhoto && <Photo src={programPhoto} label={(item.cabinPhoto ? l.cabin : groupLabels.interior) + " · " + name}
            sizes="(max-width: 620px) 90vw, 320px" />}
          <div className="vessel-story__body"><h2 className="vessel-section-title">{l.story}</h2>
            {paragraphs(item.description[language]).map((line, i) => <p key={i}>{line}</p>)}
            {included.length > 0 && <><h3>{l.included}</h3>
              <ul>{included.map((line, i) => <li key={i}>{line}</li>)}</ul></>}
          </div>
        </section>
        {media.video && <section id="cruise-video"><h2 className="vessel-section-title">{l.video}</h2>
          <div className="vessel-video__player"><ExternalMedia src={media.video} title={l.video + " · " + name} language={language}
            poster={<Photo src={item.image} sizes="(max-width: 860px) 90vw, 55vw" />} /></div>
          {media.video === bocharovVideo && <p className="media-credit">{{
            ru: "В кадре — прогулка на теплоходе «Политрук Бочаров».",
            en: "Filmed aboard the motor ship Politruk Bocharov.", zh: "拍摄于博恰罗夫号游船。",
          }[language]}</p>}
        </section>}
      </div>
      <PierMap title={l.pier} pier={item.pier} video={item.pierVideo} language={language} />
    </div>
    {plans.length > 0 && <VesselPlans plans={plans} language={language} title={plans.length === 1 ? plans[0].title : l.plans} />}
    <CatalogDetails item={item} language={language} />
  </article>;
}
