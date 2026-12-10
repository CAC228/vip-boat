import type { RentalVessel } from "@/data/rental";
import { rub } from "@/lib/img";
import { FeaturedBoatSelector } from "./FeaturedBoatSelector";
import { Photo } from "./Photo";

export function FeaturedBoats({ yachts }: { yachts: RentalVessel[] }) {
  const options = [...yachts]
    .filter(boat => Number(boat.length.trim().replace(",", ".")) > 0)
    .sort((a, b) => Number(a.length.replace(",", ".")) - Number(b.length.replace(",", ".")))
    .map(({ slug, name, href, length, capacity, price, priceOld, amenities, images }) => {
      // The reference uses the overhead photo of Meridian; honor a different cover set by the editor.
      const cover = slug === "meridian-381" && images[0] === "meridian-381-river-123" && images.includes(slug) ? slug : images[0];
      return {
        slug, name, href, length, capacity, amenities,
        price: rub(price),
        priceOld: priceOld ? rub(priceOld) : null,
        photo: cover ? <Photo src={cover} sizes="auto, (max-width: 860px) 68vw, 42vw" label={name} /> : null,
      };
    });
  if (!options.length) return null;

  return (
    <section className="featured">
      <div className="featured__head">
        <p className="kicker">Популярный выбор</p>
        <h2 className="h2">Яхты по размеру</h2>
      </div>

      <FeaturedBoatSelector options={options} />
    </section>
  );
}
