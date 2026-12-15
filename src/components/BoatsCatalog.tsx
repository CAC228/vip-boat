import Link from "next/link";
import type { RentalVessel } from "@/data/rental";
import { BoatCard } from "./rental/BoatCard";
import { Reveal } from "./Reveal";
import { localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";

export function BoatsCatalog({ yachts, language = "ru" }: { yachts: RentalVessel[]; language?: Language }) {
  const copy = t(language).home;
  return (
    <section className="listing bg-paper px-page py-section" id="yachts">
      <div className="listing__head fleet-preview grid grid-cols-1 gap-7.5">
        <Reveal className="listing__heading">
          <p className="kicker">{copy.yachtsKicker}</p>
          <h2 className="listing__title font-display font-normal leading-[0.95] uppercase">
            {copy.yachtsTitle[0]}
            <br />
            {copy.yachtsTitle[1]}
          </h2>
        </Reveal>
        <Reveal className="listing__details flex flex-wrap items-center max-w-[560px]" delay={120}>
          <p className="listing__text w-full text-muted text-pretty">{copy.yachtsText}</p>
          <div className="listing__count flex items-center gap-2.5">
            <b>{yachts.length}</b>
            <span>{copy.yachtsCount}</span>
          </div>
          <Link className="btn btn--ghost" href={localized(language, "/arenda-yachty")}>
            {copy.allYachts}
          </Link>
        </Reveal>
      </div>

      <ul className="cards fleet-grid fleet-preview">
        {yachts.map((vessel) => <li key={vessel.slug}><BoatCard vessel={vessel} language={language} /></li>)}
      </ul>
    </section>
  );
}
