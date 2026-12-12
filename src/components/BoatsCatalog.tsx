import Link from "next/link";
import type { RentalVessel } from "@/data/rental";
import { BoatCard } from "./rental/BoatCard";
import { Reveal } from "./Reveal";

export function BoatsCatalog({ yachts }: { yachts: RentalVessel[] }) {
  return (
    <section className="listing listing--dark" id="yachts">
      <div className="listing__head fleet-preview">
        <Reveal className="listing__heading">
          <p className="kicker">Яхты в аренду</p>
          <h2 className="listing__title">
            арендовать
            <br />
            яхту
          </h2>
        </Reveal>
        <Reveal className="listing__details" delay={120}>
          <p className="listing__text">
            В стоимость аренды входит топливо. На яхтах с вами работают капитан и команда. Остаётся собраться с
            гостями, подняться на борт и провести время так, как вы запланировали.
          </p>
          <div className="listing__count">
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
