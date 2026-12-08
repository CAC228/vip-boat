import Link from "next/link";
import { localized, type Language } from "@/data/locale";
import type { RentalVessel } from "@/data/rental";
import { rub } from "@/lib/img";
import { responsivePhoto } from "@/lib/media";
import { publicMediaUrl, videoSource } from "@/lib/media-urls";
import { BoatCardMedia } from "./BoatCardMedia";
import { CatalogRating } from "./CatalogRating";
import { vesselName } from "@/data/pages";

export function BoatCard({ vessel, language = "ru", heading: Heading = "h3", priority = false }: {
  vessel: RentalVessel;
  language?: Language;
  heading?: "h2" | "h3";
  priority?: boolean;
}) {
  const { capacity, configuration, href, images, length, price, priceOld } = vessel;
  const name = vesselName(vessel, language);
  const video = videoSource(vessel.previewVideo || "") ?? videoSource(vessel.video || "");
  const path = localized(language, href);
  const copy = {
    ru: { from: "от", hour: "час", metre: "м", guests: "гостей", buffet: "Фуршет", banquet: "Банкет", tables: "Столов", chairs: "Стульев", media: "Галерея" },
    en: { from: "from", hour: "hour", metre: "m", guests: "guests", buffet: "Reception", banquet: "Banquet", tables: "Tables", chairs: "Chairs", media: "Gallery" },
    zh: { from: "起价", hour: "小时", metre: "米", guests: "位客人", buffet: "酒会", banquet: "宴会", tables: "桌", chairs: "椅", media: "图片" },
  }[language];
  const photos = images.filter(asset => responsivePhoto(asset, "") || publicMediaUrl(asset));
  const interiorIndex = photos.findIndex(asset => vessel.interiorImages?.includes(asset));
  return (
    <article className="card fleet-card" data-vessel={vessel.slug}>
      <div className="card__media">
        <BoatCardMedia name={name} href={path} label={copy.media + " · " + name} language={language} video={video?.src}
          hoverIndex={interiorIndex > 0 ? interiorIndex : undefined}
          assets={photos} priority={priority} />
      </div>
      <Link href={path} className="card__body" prefetch={false}>
        <Heading>{name}</Heading>
        <p>{length && <>{length} {copy.metre} · </>}{capacity} {copy.guests}<CatalogRating value={vessel.catalogRating} language={language} /></p>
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
