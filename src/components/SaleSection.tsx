import Link from "next/link";
import { saleContent, readLanding, saleShownIn, saleText } from "@/lib/content";
import { sale as defaults, saleCategories, type SaleCategory } from "@/data/site";
import { Photo } from "./Photo";
import { Reveal } from "./Reveal";
import { EnquireButton } from "./EnquireButton";
import { localized, type Language } from "@/data/locale";
import { t } from "@/i18n/messages";

export async function SaleSection({ language = "ru" }: { language?: Language }) {
  const [blocks, allListings] = await Promise.all([readLanding(language), saleContent()]);
  const saleListings = allListings.filter(item => saleShownIn(item, language));
  const copy = t(language).sale;
  const sale = { ...defaults, kicker: copy.kicker, title:blocks.saleTitle, text:blocks.saleText, image:blocks.saleImage, steps:blocks.saleSteps };
  const categories = (Object.keys(saleCategories) as SaleCategory[]).map(id => [id, copy.categories[id]] as const);
  const listing = (item: (typeof saleListings)[number]) => saleText(item, language);
  const address = (href: string) => href.startsWith("/") ? localized(language, href) : href;
  const groups = Object.fromEntries(categories.map(([id]) => [id, saleListings.filter(item => (item.category ?? "motor-yachts") === id)])) as Record<SaleCategory, typeof saleListings>;
  return (
    <section id="sale" className="sale bg-sand px-page py-section">
      <div className="sale__grid">
        <Reveal className="sale__media">
          <Photo src={sale.image} sizes="(max-width: 860px) 90vw, 45vw" label={copy.image} />
        </Reveal>
        <Reveal delay={120} className="sale__body">
          <p className="kicker">{sale.kicker}</p>
          <h2 className="sale__title">
            {sale.title[0]}
            <br />
            {sale.title[1]}
          </h2>
          <p className="sale__text">{sale.text}</p>
          <ol className="sale__steps grid gap-0 mb-9 max-w-[560px]">
            {sale.steps.map((s, i) => (
              <li key={s.title}>
                <span>0{i + 1}</span>
                <div>
                  <b>{s.title}</b>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex gap-3 flex-wrap">
            <EnquireButton>{copy.cta}</EnquireButton>
          </div>
        </Reveal>
      </div>

      <nav className="chips sale__sections" aria-label={copy.sections}>
        <ul className="flex flex-wrap gap-2 m-0 p-0 list-none">
          {categories.map(([id, title]) => <li key={id}><a href={"#sale-" + id}>{title}{" "}<small>{groups[id].length}</small></a></li>)}
        </ul>
      </nav>
      {categories.map(([id, title]) => (
        <section key={id} id={"sale-" + id} className="sale__catalog" aria-labelledby={"sale-" + id + "-title"}>
          <h2 id={"sale-" + id + "-title"} className="sale__catalog-title">{title}</h2>
          {groups[id].length > 0 ? (
            <ul className="cards cards--3 sale__cards">
              {groups[id].map((it) => (
                <li key={it.slug}>
                  <Link href={address(it.href)} className="card">
                    <div className="card__media relative block overflow-hidden bg-sand pt-[75%]">
                      <Photo src={it.image} className="card__photo" label={listing(it).name} />
                    </div>
                    <div className="card__body pt-4 pb-0 px-0 wrap-anywhere">
                      <h3>{listing(it).name}</h3>
                      <p>{listing(it).meta}</p>
                      <p className="card__price">{listing(it).price}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="sale__empty">{copy.empty}</p>}
        </section>
      ))}
    </section>
  );
}
