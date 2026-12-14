import Link from "next/link";
import { readLanding } from "@/lib/content";
import { Reveal } from "./Reveal";

/** «Три типа судов — любой повод на воде» */
export async function Vessels() {
  const { vesselTypes: vessels } = await readLanding();
  if (!vessels.length) return null;
  return (
    <section className="vessels">
      <Reveal>
        <p className="kicker">Три типа судов</p>
        <h2 className="h2">Любой повод на воде</h2>
      </Reveal>
      <ul className="vessels__grid grid grid-cols-3 gap-6 compact:grid-cols-2 phone:grid-cols-1">
        {vessels.map((v, i) => (
          <li key={v.title}>
            <Reveal delay={i * 100} className="vessel">
              <h3>{v.title}</h3>
              <p>{v.text}</p>
              <Link className="btn btn--ghost btn--sm" href={v.href} prefetch={false}>Смотреть каталог →</Link>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}
