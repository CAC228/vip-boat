import Link from "next/link";
import type { Category } from "@/data/site";

/** Полоса категорий сразу под hero (как у образца) */
export function CategoryStrip({ categories }: { categories: Category[] }) {
  return (
    <section className="strip bg-paper border-b border-b-rule py-5 px-page" aria-label="Категории">
      <ul className="strip__list flex gap-1.5 flex-wrap">
        {categories.map((c) => (
          <li key={c.href} className="flex-[1_0_auto] phone:basis-full phone:min-w-0">
            <Link href={c.href} className="strip__tab flex items-center justify-center gap-1.5 min-h-11 p-2 border border-rule text-xs tracking-[.06em] uppercase phone:justify-between" prefetch={false}>
              {c.label}
              {c.count !== undefined && <em>{c.count}</em>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
