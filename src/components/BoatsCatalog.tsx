import Link from "next/link";
import type { RentalVessel } from "@/data/rental";
import { BoatCard } from "./rental/BoatCard";
import { Reveal } from "./Reveal";

export function BoatsCatalog({ yachts }: { yachts: RentalVessel[] }) {
  return (
    <section className="listing bg-paper px-page py-section" id="yachts">
      <div className="listing__head fleet-preview grid grid-cols-1 gap-7.5">
        <Reveal className="listing__heading">
          <p className="kicker">Яхты в аренду</p>
          <h2 className="listing__title font-display font-normal leading-[0.95] uppercase">
            арендовать
            <br />
            яхту
          </h2>
        </Reveal>
        <Reveal className="listing__details flex flex-wrap items-center max-w-[560px]" delay={120}>
          <p className="listing__text w-full text-muted text-pretty">
            В стоимость аренды входит топливо. На яхтах с вами работают капитан и команда. Остаётся собраться с
            гостями, подняться на борт и провести время так, как вы запланировали.
          </p>
          <div className="listing__count flex items-center gap-2.5">
            <b>{yachts.length}</b>
            <span>Яхты в каталоге</span>
          </div>
          <Link className="btn btn--ghost" href="/arenda-yachty">
            Все яхты
          </Link>
        </Reveal>
      </div>

      <ul className="cards fleet-grid fleet-preview">
        {yachts.map((vessel) => <li key={vessel.slug}><BoatCard vessel={vessel} /></li>)}
      </ul>
    </section>
  );
}
