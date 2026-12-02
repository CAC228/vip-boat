import Link from "next/link";
import { localized, type Language } from "@/data/locale";
import type { RentalVessel } from "@/data/rental";
import { rub } from "@/lib/img";
import { responsivePhoto } from "@/lib/media";
import { publicMediaUrl } from "@/lib/media-urls";
import { ExternalMedia } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";

export function BoatCard({ vessel, language = "ru", heading: Heading = "h3", priority = false }: {
  vessel: RentalVessel;
  language?: Language;
  heading?: "h2" | "h3";
  priority?: boolean;
}) {
  const { capacity, configuration, href, images, length, name, price, priceOld } = vessel;
  const video = vessel.previewVideo ?? vessel.video;
  const path = localized(language, href);
  const copy = {
    ru: { from: "от", hour: "час", metre: "м", guests: "гостей", buffet: "Фуршет", banquet: "Банкет", tables: "Столов", chairs: "Стульев", media: "Галерея" },
    en: { from: "from", hour: "hour", metre: "m", guests: "guests", buffet: "Reception", banquet: "Banquet", tables: "Tables", chairs: "Chairs", media: "Gallery" },
    zh: { from: "起价", hour: "小时", metre: "米", guests: "位客人", buffet: "酒会", banquet: "宴会", tables: "桌", chairs: "椅", media: "图片" },
  }[language];
  const photos = images.filter(asset => responsivePhoto(asset, "") || publicMediaUrl(asset));
  const interiorIndex = photos.findIndex(asset => vessel.interiorImages?.includes(asset));
  const frames = photos.map((asset, index) => (
    <Link className="card__image-link" key={asset} href={path} aria-label={name} prefetch={false} tabIndex={-1}>
      <Photo src={asset} priority={priority && index === 0} />
    </Link>
  ));
  if (video) frames.push(<ExternalMedia key="video" src={video} title={name} language={language} />);
  return (
    <article className="card fleet-card" data-vessel={vessel.slug}>
      <div className="card__media">
        <MediaCarousel frames={frames} label={copy.media + " · " + name} hoverIndex={interiorIndex > 0 ? interiorIndex : undefined}
          language={language} className="card__carousel" />
      </div>
      <Link href={path} className="card__body" prefetch={false}>
        <Heading>{name}</Heading>
        <p>{length && <>{length} {copy.metre} · </>}{capacity} {copy.guests}</p>
        <p className="card__price">{priceOld ? <s>{rub(priceOld)}</s> : null}{copy.from} {rub(price)} / {copy.hour}</p>
        {configuration && (configuration.buffet || configuration.banquet) ? (
          <dl className="fleet-card__specs">
            {configuration.buffet && <div><dt>{copy.buffet}</dt><dd>{configuration.buffet}</dd></div>}
            {configuration.banquet && <div><dt>{copy.banquet}</dt><dd>{configuration.banquet}</dd></div>}
            {configuration.tables && <div><dt>{copy.tables}</dt><dd>{configuration.tables}</dd></div>}
            {configuration.chairs && <div><dt>{copy.chairs}</dt><dd>{configuration.chairs}</dd></div>}
          </dl>
        ) : null}
      </Link>
    </article>
  );
}
