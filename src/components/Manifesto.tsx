import Link from "next/link";
import { manifesto } from "@/data/site";
import { fleet } from "@/data/rental";
import { Reveal } from "./Reveal";

const stats = [
  { section: "arenda-yachty", label: "Яхты" },
  { section: "arenda-catera", label: "Катера" },
  { section: "arenda-teplohoda", label: "Теплоходы" },
] as const;

export function Manifesto() {
  return (
    <section className="manifesto" id="intro">
      <Reveal>
        <h2 className="manifesto__title">
          {manifesto.title[0]}
          <br />
          {manifesto.title[1]}
        </h2>
      </Reveal>
      <div className="manifesto__row">
        <Reveal delay={100}>
          <p className="manifesto__text">{manifesto.text}</p>
        </Reveal>
        <ul className="stats">
          {stats.map((s, i) => (
            <li key={s.label}>
              <Reveal delay={150 + i * 100}>
                <Link href={"/" + s.section} prefetch={false}>
                  <b>{fleet[s.section].length}</b><span>{s.label} →</span>
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
