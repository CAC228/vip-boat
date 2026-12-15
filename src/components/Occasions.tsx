import Link from "next/link";
import { readLanding } from "@/lib/content";
import { extraNav } from "@/data/site";
import { Reveal } from "./Reveal";
import { EnquireButton } from "./EnquireButton";
import { localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";

export async function Occasions({ language = "ru" }: { language?: Language }) {
  const { occasions } = await readLanding(language);
  const copy = t(language).home;
  return (
    <section id="events" className="build grid gap-columns bg-paper px-page">
      <Reveal>
        <h2 className="build__title font-display font-normal leading-[0.9] uppercase">
          {copy.occasionsTitle[0]}
          <br />
          {copy.occasionsTitle[1]}
        </h2>
      </Reveal>
      <Reveal delay={120} className="build__body">
        <p>{copy.occasionsText}</p>
        <ul className="chips flex flex-wrap gap-2.5 mb-5">
          {occasions.map((o) => (
            <li key={o}>
              <a href="#catalog">{o}</a>
            </li>
          ))}
        </ul>
        <ul className="chips chips--links flex flex-wrap gap-2.5 mb-5">
          <li>
            <Link href={localized(language, "/events")}>{copy.events}</Link>
          </li>
          <li>
            <Link href={localized(language, "/cruises")}>{copy.cruises}</Link>
          </li>
          <li>
            <Link href={localized(language, "/catering")}>{copy.catering}</Link>
          </li>
          {(language === "ru" ? extraNav.slice(0, 1) : []).map((l) => (
            <li key={l.href}>
              <Link href={l.href}>{l.label}</Link>
            </li>
          ))}
        </ul>
        <div className="build__cta">
          <Link className="btn btn--ghost" href={localized(language, "/arenda-yachty")} prefetch={false}>{copy.viewCatalogue}</Link>
          <EnquireButton>{copy.pickVessel}</EnquireButton>
        </div>
      </Reveal>
    </section>
  );
}
