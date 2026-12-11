import type { RentalVessel } from "@/data/rental";
import { rub } from "@/lib/img";
import { FeaturedBoatSelector } from "./FeaturedBoatSelector";
import { Photo } from "./Photo";

export function FeaturedBoats({ yachts }: { yachts: RentalVessel[] }) {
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
    const [{ slug, name, images }] = matches;
    // The reference uses Meridian's overhead photo. Respect a different cover set by the editor.
    const cover = slug === "meridian-381" && images[0] === "meridian-381-river-123" && images.includes(slug) ? slug : images[0];
    return {
      length: String(metres).replace(".", ","),
      photo: cover ? <Photo src={cover} sizes="auto, (max-width: 860px) 68vw, 42vw" label={name} /> : null,
      yachts: matches.map(({ slug, name, href, capacity, price, priceOld }) => ({
        slug, name, href, capacity,
        price: rub(price),
        priceOld: priceOld ? rub(priceOld) : null,
      })),
    };
  });

  return (
    <section className="featured">
      <div className="featured__head">
        <p className="kicker">Популярный выбор</p>
        <h2 className="h2">Яхты по размеру</h2>
      </div>

      <FeaturedBoatSelector sizes={sizes} />
    </section>
  );
}
