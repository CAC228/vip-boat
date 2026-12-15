import Link from "next/link";
import { readLanding } from "@/lib/content";
import { localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";
import { Reveal } from "./Reveal";

export async function Vessels({ language = "ru" }: { language?: Language }) {
  const { vesselTypes: vessels } = await readLanding(language);
  const copy = t(language).home;
  if (!vessels.length) return null;
  return (
    <section className="vessels">
      <Reveal>
        <p className="kicker">{copy.vesselsKicker}</p>
        <h2 className="h2">{copy.vesselsTitle}</h2>
      </Reveal>
      <ul className="vessels__grid grid grid-cols-3 gap-6 compact:grid-cols-2 phone:grid-cols-1">
        {vessels.map((v, i) => (
          <li key={v.title}>
            <Reveal delay={i * 100} className="vessel">
              <h3>{v.title}</h3>
              <p>{v.text}</p>
              <Link className="btn btn--ghost btn--sm" href={localized(language, v.href)} prefetch={false}>{copy.viewCatalogue}</Link>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}
