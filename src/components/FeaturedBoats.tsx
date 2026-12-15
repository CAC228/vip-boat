import type { RentalVessel } from "@/data/rental";
import { rub } from "@/lib/img";
import { FeaturedBoatSelector } from "./FeaturedBoatSelector";
import { Photo } from "./Photo";
import { localized, type Language } from "@/data/locale";
import { vesselName } from "@/data/pages";
import { t } from "@/i18n/messages";

export function FeaturedBoats({ yachts, language = "ru" }: { yachts: RentalVessel[]; language?: Language }) {
  const copy = t(language).home;
  const byLength = new Map<number, RentalVessel[]>();
  for (const yacht of yachts) {
    const metres = Number(yacht.length.trim().replace(",", "."));
    if (!Number.isFinite(metres) || metres <= 0) continue;
    const matches = byLength.get(metres);
    if (matches) matches.push(yacht);
    else byLength.set(metres, [yacht]);
  }
  if (!byLength.size) return null;

  const sizes = [...byLength].sort(([a], [b]) => a - b).map(([metres, matches]) => {
    const [first] = matches;
    const { slug, images } = first;
    const name = vesselName(first, language);
    const cover = slug === "meridian-381" && images[0] === "meridian-381-river-123" && images.includes(slug) ? slug : images[0];
    return {
      length: language === "ru" ? String(metres).replace(".", ",") : String(metres),
      photo: cover ? <Photo src={cover} sizes="auto, (max-width: 860px) 68vw, 42vw" label={name} /> : null,
      yachts: matches.map(vessel => ({
        slug: vessel.slug, name: vesselName(vessel, language), href: localized(language, vessel.href), capacity: vessel.capacity,
        price: rub(vessel.price),
        priceOld: vessel.priceOld ? rub(vessel.priceOld) : null,
      })),
    };
  });

  return (
    <section className="featured">
      <div className="featured__head">
        <p className="kicker">{copy.featuredKicker}</p>
        <h2 className="h2">{copy.featuredTitle}</h2>
      </div>

      <FeaturedBoatSelector sizes={sizes} language={language} />
    </section>
  );
}
