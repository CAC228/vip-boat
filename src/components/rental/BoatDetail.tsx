import Link from "next/link";
import { fleetSectionCopy, type RentalVessel } from "@/data/rental";
import { similarVessels } from "@/data/fleet-filters";
import { gallerySelection } from "@/lib/vessel-photos";
import { boatSummary, localText, vesselName } from "@/data/pages";
import { CatalogDetails } from "./CatalogDetails";
import { CatalogRating } from "./CatalogRating";
import { Reviews } from "../Reviews";
import { azimutTour } from "@/data/showcase";
import { showcaseText } from "@/data/showcase-copy";
import { interfaceText, localized, type Language } from "@/data/locale";
import { calculatorForVessel } from "@/lib/calculator-settings";
import { fleetContent } from "@/lib/content";
import { rub } from "@/lib/img";
import { fullSizePhoto, responsivePhoto } from "@/lib/media";
import { publicMediaUrl, videoSource } from "@/lib/media-urls";
import { ExternalMedia } from "../ExternalMedia";
import { Photo } from "../Photo";
import { BoatCard } from "./BoatCard";
import { RelatedVessels } from "./RelatedVessels";
import { EstimateDrawer } from "./EstimateDrawer";
import { FavoriteButton } from "./Favorites";
import { PierMap } from "./PierMap";
import { VirtualTour } from "./VirtualTour";
import { VesselGallery, type VesselGalleryPhoto } from "./VesselGallery";
import { VesselFacts } from "./VesselFacts";
import { VesselPlans } from "./VesselPlans";
import { VesselPreview } from "./VesselPreview";
import { VesselStory } from "./VesselStory";

const copy = {
  ru: { exterior: "Внешний вид", interior: "Интерьер", video: "Видеообзор", rate: "от", hour: "час", metre: "м", guests: "гостей", about: "На борту", similar: "Другие суда", pdf: "Скачать PDF", specs: ["Фуршет", "Банкет", "Столы", "Стулья"] },
  en: { exterior: "Exterior", interior: "Interior", video: "Video tour", rate: "from", hour: "hour", metre: "m", guests: "guests", about: "On board", similar: "Other vessels", pdf: "Download PDF", specs: ["Reception", "Banquet", "Tables", "Chairs"] },
  zh: { exterior: "外观", interior: "内部", video: "视频导览", rate: "起价", hour: "小时", metre: "米", guests: "位客人", about: "船上设施", similar: "其他船只", pdf: "下载 PDF", specs: ["酒会", "宴会", "桌", "椅"] },
};

export async function BoatDetail({ vessel, language }: { vessel: RentalVessel; language: Language }) {
  const { section, images, length, capacity, price, priceOld, amenities, configuration } = vessel;
  const name = vesselName(vessel, language);
  const labels = copy[language];
  const assets = images.filter(asset => responsivePhoto(asset, "") || publicMediaUrl(asset));
  const interior = gallerySelection(assets, vessel.interiorImages);
  const inside = new Map(interior.map((asset, index) => [asset, index]));
  const exterior = assets.filter(asset => !inside.has(asset));
  const cover = assets[0];
  const tileSizes = "(max-width: 680px) 44vw, 18vw";
  const options = [exterior.find(asset => asset !== cover), interior.find(asset => asset !== cover), ...assets.filter(asset => asset !== cover)];
  const thumbnails = [...new Set(options.filter(asset => asset !== undefined))].slice(0, vessel.tourUrl ? 2 : 3);
  const photos: VesselGalleryPhoto[] = assets.map(asset => {
    const area = inside.has(asset) ? "interior" : "exterior";
    return {
      asset, areas: [area], interiorRank: inside.get(asset),
      frame: <Photo key={asset} src={asset} label={labels[area] + " · " + name}
        sizes="(max-width: 680px) 100vw, (max-width: 1152px) calc(100vw - 32px), 1120px" />,
    };
  });
  const previews = thumbnails.map(asset => ({
    asset, area: inside.has(asset) ? "interior" as const : "exterior" as const, image: <Photo src={asset} sizes={tileSizes} />,
  }));
  const galleryPreview = [...interior, ...exterior].find(asset => asset !== cover && !thumbnails.includes(asset))
    ?? interior.at(-1) ?? assets.at(-1);
  const tourPreview = interior.find(asset => asset !== galleryPreview) ?? cover;
  const showTourModel = vessel.tourUrl === azimutTour && vessel.slug !== "azimut-62";
  const previewVideo = vessel.previewVideo && videoSource(vessel.previewVideo);
  const planTitle = (plan: { title: string; titleEn?: string; titleZh?: string }) =>
    (language === "en" ? localText(plan.titleEn) : language === "zh" ? localText(plan.titleZh) : undefined) ?? showcaseText(plan.title, language);
  const ownCopy = language === "ru" ? undefined : vessel[language];
  const plans = (vessel.deckPlans ?? []).map(plan => ({
    title: planTitle(plan),
    photo: <Photo src={plan.photo} label={planTitle(plan)} sizes="(max-width: 1066px) 90vw, 960px" />,
    href: fullSizePhoto(plan.photo),
  }));
  const related = similarVessels(vessel, await fleetContent(section, language));
  const description = boatSummary(vessel, language);
  const specs = [configuration?.buffet, configuration?.banquet, configuration?.tables, configuration?.chairs];

  return (
    <div className="interior-content vessel-detail">
      <nav className="vessel-detail__trail flex flex-wrap gap-2 mb-3 text-muted text-[13px]" aria-label={interfaceText[language].fleet}>
        <Link href={localized(language)}>{interfaceText[language].home}</Link>
        <span aria-hidden="true">/</span>
        <Link href={localized(language, "/" + section)}>{fleetSectionCopy(section, language).name}</Link>
      </nav>
      <VesselGallery name={name} language={language} photos={photos} previews={previews}
        cover={cover && <Photo src={cover} sizes="(max-width: 680px) calc(100vw - max(40px, 10vw)), 57vw" priority />}
        galleryPreview={galleryPreview && <Photo src={galleryPreview} sizes={tileSizes} />}
        previewVideo={previewVideo && previewVideo.direct ? <VesselPreview key={previewVideo.src} url={previewVideo.src} language={language} /> : undefined}
        tour={vessel.tourUrl && <VirtualTour url={vessel.tourUrl} name={showTourModel ? "AZIMUT 62" : name} showModel={showTourModel} language={language}
          preview={tourPreview && <Photo src={showTourModel ? "azimut-62-salon" : tourPreview} sizes={tileSizes} />} />}>
        <div className="vessel-panorama__info absolute z-2 pointer-events-none">
          <h1>{name}</h1>
          <div className="vessel-panorama__facts flex flex-wrap mt-2.5">
            <p>{length && <>{length} {labels.metre} · </>}{capacity} {labels.guests}<CatalogRating value={vessel.catalogRating} language={language} /></p>
            <p>{priceOld && <s>{rub(priceOld)}</s>} {labels.rate} <strong>{rub(price)}</strong> / {labels.hour}</p>
          </div>
        </div>
      </VesselGallery>
      <div className="vessel-actions flex items-center flex-wrap gap-2 pt-3.5 pb-4 px-0 border-b border-b-rule">
        <EstimateDrawer key={vessel.slug} config={await calculatorForVessel(vessel)} vessel={{ name, slug: vessel.slug, price, capacity, configuration }} language={language} />
        <FavoriteButton href={vessel.href} language={language} />
        <a className="btn btn--ghost btn--sm" href={`/api/vessels/${section}/${vessel.slug}/pdf`}>{labels.pdf} ↓</a>
      </div>
      <div className="vessel-detail__body">
        <section>
          <h2 className="vessel-section-title">{labels.about}</h2>
          <p>{description}</p>
          {specs.some(Boolean) && <dl className="fleet-card__specs grid grid-cols-2 gap-x-3 mt-2.5 mb-0 mx-0 text-[13px]">
            {specs.map((value, index) => value ? <div key={labels.specs[index]}><dt>{labels.specs[index]}</dt><dd>{value}</dd></div> : null)}
          </dl>}
          {language === "ru" && <VesselFacts specifications={vessel.specifications} amenities={amenities} />}
          {ownCopy && language !== "ru" && Boolean(ownCopy.specifications?.length || ownCopy.amenities?.length) &&
            <VesselFacts specifications={ownCopy.specifications} amenities={ownCopy.amenities ?? []} language={language} />}
        </section>
        <PierMap pier={vessel.pier && { ...vessel.pier, name: localText(ownCopy?.pier) ?? showcaseText(vessel.pier.name, language) }} video={vessel.pierVideo} language={language} />
        {vessel.descriptionBlocks?.length ? <VesselStory blocks={vessel.descriptionBlocks} language={language} /> : null}
      </div>
      {plans.length > 0 && <VesselPlans plans={plans} language={language} />}
      <CatalogDetails item={vessel} language={language} vessel />
      {vessel.companyReviews && <Reviews onVessel language={language} />}
      {vessel.video && (
        <section className="vessel-video">
          <h2 className="vessel-section-title">{labels.video}</h2>
          <div className="vessel-video__player">
            <ExternalMedia src={vessel.video} title={labels.video + " · " + name} language={language}
              poster={cover && <Photo src={cover} sizes="(max-width: 860px) 90vw, 55vw" />} />
          </div>
        </section>
      )}
      {related.length > 0 && <RelatedVessels title={labels.similar} language={language} count={related.length}>
        {related.map(item => <li key={item.slug}><BoatCard vessel={item} language={language} /></li>)}
      </RelatedVessels>}
    </div>
  );
}
