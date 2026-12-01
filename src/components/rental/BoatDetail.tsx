import Link from "next/link";
import { fleetSectionCopy, vesselDescription, type RentalVessel } from "@/data/rental";
import { interfaceText, localized, type Language } from "@/data/locale";
import { fleetContent } from "@/lib/content";
import { rub } from "@/lib/img";
import { responsivePhoto } from "@/lib/media";
import { publicMediaUrl } from "@/lib/media-urls";
import { ExternalMedia } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";
import { BoatCard } from "./BoatCard";
import { EstimateDrawer } from "./EstimateDrawer";
import { FavoriteButton } from "./Favorites";
import { PierMap } from "./PierMap";
import { VirtualTour } from "./VirtualTour";

const copy = {
  ru: { gallery: "Фото судна", rate: "от", hour: "час", metre: "м", guests: "гостей", about: "На борту", similar: "Другие суда", pdf: "Скачать PDF", specs: ["Фуршет", "Банкет", "Столы", "Стулья"] },
  en: { gallery: "Vessel photos", rate: "from", hour: "hour", metre: "m", guests: "guests", about: "On board", similar: "Other vessels", pdf: "Download PDF", specs: ["Reception", "Banquet", "Tables", "Chairs"] },
  zh: { gallery: "船只照片", rate: "起价", hour: "小时", metre: "米", guests: "位客人", about: "船上设施", similar: "其他船只", pdf: "下载 PDF", specs: ["酒会", "宴会", "桌", "椅"] },
};

export async function BoatDetail({ vessel, language }: { vessel: RentalVessel; language: Language }) {
  const { name, section, images, length, capacity, price, priceOld, amenities, configuration } = vessel;
  const labels = copy[language];
  const frames = images.filter(asset => responsivePhoto(asset, "") || publicMediaUrl(asset)).map((asset, index) => (
    <Photo key={asset} src={asset} label={name + " · " + (index + 1)}
      sizes="(max-width: 860px) 94vw, 90vw" priority={index === 0} />
  ));
  if (vessel.video) frames.push(<ExternalMedia key="video" src={vessel.video} title={name} language={language} />);
  const related = (await fleetContent(section)).filter(item => item.slug !== vessel.slug).slice(0, 3);
  const description = language === "ru" ? vesselDescription(vessel) : language === "en" ?
    "A private charter with a skipper in St Petersburg." : "配备船长的圣彼得堡私人包船。";
  const specs = [configuration?.buffet, configuration?.banquet, configuration?.tables, configuration?.chairs];

  return (
    <div className="interior-content vessel-detail">
      <nav className="vessel-detail__trail" aria-label={interfaceText[language].fleet}>
        <Link href={localized(language)}>{interfaceText[language].home}</Link>
        <span aria-hidden="true">/</span>
        <Link href={localized(language, "/" + section)}>{fleetSectionCopy(section, language).name}</Link>
      </nav>
      <section className="vessel-panorama">
        <MediaCarousel frames={frames} label={labels.gallery} language={language} className="vessel-panorama__media" />
        {vessel.tourUrl && <VirtualTour url={vessel.tourUrl} name={name} language={language} />}
        <div className="vessel-panorama__info">
          <h1>{name}</h1>
          <div className="vessel-panorama__facts">
            <p>{length && <>{length} {labels.metre} · </>}{capacity} {labels.guests}</p>
            <p>{priceOld && <s>{rub(priceOld)}</s>} {labels.rate} <strong>{rub(price)}</strong> / {labels.hour}</p>
          </div>
        </div>
      </section>
      <div className="vessel-actions">
        <EstimateDrawer vessel={{ name, price, capacity, configuration }} language={language} />
        <FavoriteButton href={vessel.href} language={language} />
        <a className="btn btn--ghost btn--sm" href={`/api/vessels/${section}/${vessel.slug}/pdf`}>{labels.pdf} ↓</a>
      </div>
      <div className="vessel-detail__body">
        <section>
          <h2 className="h2">{labels.about}</h2>
          <p>{description}</p>
          {specs.some(Boolean) && <dl className="fleet-card__specs">
            {specs.map((value, index) => value ? <div key={labels.specs[index]}><dt>{labels.specs[index]}</dt><dd>{value}</dd></div> : null)}
          </dl>}
          {language === "ru" && amenities.length > 0 && <ul className="tags" aria-label={labels.about}>
            {amenities.map(item => <li key={item}>{item}</li>)}
          </ul>}
        </section>
        <PierMap pier={vessel.pier} language={language} />
      </div>
      {related.length > 0 && <section className="related-vessels">
        <h2 className="h2">{labels.similar}</h2>
        <ul className="cards cards--3">
          {related.map(item => <li key={item.slug}><BoatCard vessel={item} language={language} /></li>)}
        </ul>
      </section>}
    </div>
  );
}
