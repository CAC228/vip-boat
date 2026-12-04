import Link from "next/link";
import { fleetContent, readLanding } from "@/lib/content";
import { Reveal } from "./Reveal";

const stats = [
  { section: "arenda-yachty", label: "Яхты" },
  { section: "arenda-catera", label: "Катера" },
  { section: "arenda-teplohoda", label: "Теплоходы" },
] as const;

export async function Manifesto() {
  const { introTitle, introText } = await readLanding();
  const counts = await Promise.all(stats.map(async stat => (await fleetContent(stat.section)).length));
  return (
    <section className="manifesto" id="intro">
      <Reveal>
        <h2 className="manifesto__title">
          {introTitle[0]}
          <br />
          {introTitle[1]}
        </h2>
      </Reveal>
      <div className="manifesto__row">
        <Reveal delay={100}>
          <p className="manifesto__text">{introText}</p>
        </Reveal>
        <ul className="stats">
          {stats.map((s, i) => (
            <li key={s.label}>
              <Reveal delay={150 + i * 100}>
                <Link href={"/" + s.section} prefetch={false}>
                  <b>{counts[i]}</b><span>{s.label} →</span>
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
