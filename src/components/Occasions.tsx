import Link from "next/link";
import { readLanding } from "@/lib/content";
import { extraNav } from "@/data/site";
import { Reveal } from "./Reveal";
import { EnquireButton } from "./EnquireButton";

/** «Для любого повода» + быстрые ссылки на события, круизы и кейтеринг */
export async function Occasions() {
  const { occasions } = await readLanding();
  return (
    <section id="events" className="build grid gap-columns bg-paper px-page">
      <Reveal>
        <h2 className="build__title font-display font-normal leading-[0.9] uppercase">
          для любого
          <br />
          повода
        </h2>
      </Reveal>
      <Reveal delay={120} className="build__body">
        <p>
          Прогулка по рекам и каналам, романтический вечер вдвоём, день рождения на воде, корпоратив, свадьба,
          рыбалка в заливе или выход на закате — под каждый случай найдётся подходящее судно.
        </p>
        <ul className="chips flex flex-wrap gap-2.5 mb-5">
          {occasions.map((o) => (
            <li key={o}>
              <a href="#catalog">{o}</a>
            </li>
          ))}
        </ul>
        <ul className="chips chips--links flex flex-wrap gap-2.5 mb-5">
          <li>
            <Link href="/events">Мероприятия</Link>
          </li>
          <li>
            <Link href="/cruises">Круизы</Link>
          </li>
          <li>
            <Link href="/catering">Кейтеринг</Link>
          </li>
          {extraNav.slice(0, 1).map((l) => (
            <li key={l.href}>
              <Link href={l.href}>{l.label}</Link>
            </li>
          ))}
        </ul>
        <div className="build__cta">
          <Link className="btn btn--ghost" href="/arenda-yachty" prefetch={false}>Смотреть каталог →</Link>
          <EnquireButton>Подобрать судно</EnquireButton>
        </div>
      </Reveal>
    </section>
  );
}
