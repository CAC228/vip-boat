import Link from "next/link";
import type { Category } from "@/data/site";
import { Photo } from "./Photo";

export function CategoryTiles({ categories, kicker = "Каталог услуг", title = "Аренда яхт, катеров и теплоходов" }: { categories: Category[]; kicker?: string; title?: string }) {
  return (
    <section className="tiles bg-sand px-page py-section" id="catalog">
      <div className="tiles__head">
        <p className="kicker">{kicker}</p>
        <h2 className="h2">{title}</h2>
      </div>
      <ul className="tiles__grid grid grid-cols-3 gap-4.5 compact:grid-cols-2 phone:grid-cols-1">
        {categories.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="tile relative block aspect-[4/3] overflow-hidden text-white" prefetch={false}>
              {c.image && <Photo src={c.image} className="tile__photo absolute inset-0" />}
              <span className="tile__shade absolute inset-0" />
              <span className="tile__label absolute flex items-center justify-between text-balance font-display uppercase leading-[1.1]">
                {c.label}
                {c.count !== undefined && <em>{c.count}</em>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
