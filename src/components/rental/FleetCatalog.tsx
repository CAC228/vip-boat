import Link from "next/link";
import { defaultFleetPageSize, fleetSectionCopy, fleetSections, type FleetSection, type RentalVessel } from "@/data/rental";
import { meetsVesselFilter, vesselFilters } from "@/data/fleet-filters";
import { interfaceText, localized, type Language } from "@/data/locale";
import { EnquireButton } from "../EnquireButton";
import { Photo } from "../Photo";
import { BoatCard } from "./BoatCard";
import { InteriorHeading } from "./InteriorHeading";

export type CatalogQuery = Record<string, string | string[] | undefined>;
const text = {
  ru: { guests: "Сколько гостей?", guestHint: "Любое число", deck: "Палубы", sort: "Сортировка", any: "Все",
    oneDeck: "Однопалубные", twoDecks: "Двухпалубные", premium: "Премиум", recommended: "Рекомендуемые",
    lower: "Сначала дешевле", higher: "Сначала дороже", apply: "Показать суда", reset: "Сбросить", more: "Ещё фильтры",
    results: "Найдено судов", empty: "Подходящих судов нет", retry: "Измените параметры или сбросьте фильтры.",
    layout: "Число мест зависит от формата. Рассадку для вашей группы уточнит менеджер.", size: "Судов на странице", columns: "Карточек в ряду",
    type: "Тип судна", pager: "Страницы каталога", pick: "Подобрать парусную яхту" },
  en: { guests: "Guests in your group", guestHint: "Any number", deck: "Decks", sort: "Sort by", any: "Any",
    oneDeck: "Single deck", twoDecks: "Two decks", premium: "Premium", recommended: "Recommended",
    lower: "Lowest price first", higher: "Highest price first", apply: "Show vessels", reset: "Reset", more: "More filters",
    results: "Matching vessels", empty: "No vessels match", retry: "Change the filters or clear your selection.",
    layout: "Capacity depends on the event format. Our team can confirm seating for your group.", size: "Vessels per page", columns: "Cards per row",
    type: "Vessel type", pager: "Catalog pages", pick: "Find a sailing yacht" },
  zh: { guests: "同行宾客人数", guestHint: "不限人数", deck: "甲板", sort: "排序", any: "不限",
    oneDeck: "单层甲板", twoDecks: "双层甲板", premium: "高端", recommended: "推荐",
    lower: "价格从低到高", higher: "价格从高到低", apply: "查看船只", reset: "重置", more: "更多筛选",
    results: "匹配的船只", empty: "暂无符合条件的船只", retry: "请调整或清除筛选条件。",
    layout: "可容纳人数取决于活动形式。工作人员可为您确认座位安排。", size: "每页船只", columns: "每行卡片",
    type: "船只类型", pager: "目录页码", pick: "咨询帆船" },
} as const;

export function selectFleetPage(section: FleetSection, vessels: RentalVessel[], query: CatalogQuery) {
  const ships = section === "arenda-teplohoda";
  const choices = vesselFilters[section];
  const guestParam = query.guests ?? query.capacity;
  const partySize = typeof guestParam === "string" ? Number(guestParam) : 0;
  const guests = Number.isSafeInteger(partySize) && partySize > 0 ? partySize : undefined;
  const deck = ships && (query.deck === "1" || query.deck === "2") ? query.deck : "";
  const premium = ships && query.premium === "1";
  const sort = query.sort === "price-asc" || query.sort === "price-desc" ? query.sort : "";
  const type = choices.find(choice => choice.id === query.type)?.id ?? "";
  const size = query.size === "12" || query.size === "all" ? query.size : String(defaultFleetPageSize);
  const columns = query.columns === "2" || query.columns === "4" ? query.columns : "3";
  const items = vessels.filter(vessel => (guests === undefined || vessel.capacity >= guests) &&
    (!deck || vessel.configuration?.decks === Number(deck)) && (!premium || vessel.configuration?.premium) &&
    meetsVesselFilter(vessel, type));
  if (sort) items.sort((a, b) => sort === "price-asc" ? a.price - b.price : b.price - a.price);

  const matching = items.length;
  const perPage = size === "all" ? Math.max(1, matching) : Number(size);
  const pages = Math.max(1, Math.ceil(matching / perPage));
  const parsedPage = typeof query.page === "string" ? Number(query.page) : 1;
  const page = Number.isInteger(parsedPage) ? Math.min(pages, Math.max(1, parsedPage)) : 1;
  const visible = items.slice((page - 1) * perPage, page * perPage);
  const parameters = new URLSearchParams();
  if (guests) parameters.set("guests", String(guests));
  if (deck) parameters.set("deck", deck);
  if (premium) parameters.set("premium", "1");
  if (sort) parameters.set("sort", sort);
  if (type) parameters.set("type", type);
  if (size !== String(defaultFleetPageSize)) parameters.set("size", size);
  const numberedPage = parameters.size ? 1 : page;
  if (columns !== "3") parameters.set("columns", columns);
  return { guests, deck, premium, sort, type, size, columns, visible, matching, pages, page, parameters, numberedPage, emptyFleet: !vessels.length };
}

export function FleetCatalog({ section, listing, language }: {
  section: FleetSection; listing: ReturnType<typeof selectFleetPage>; language: Language;
}) {
  const { guests, deck, premium, sort, type, size, columns, visible, matching, pages, page, parameters, numberedPage, emptyFleet } = listing;
  const labels = text[language];
  const nav = interfaceText[language];
  const sections = Object.keys(fleetSections) as FleetSection[];
  const copy = fleetSectionCopy(section, language, numberedPage);
  const ships = section === "arenda-teplohoda";
  const choices = vesselFilters[section];
  const path = localized(language, "/" + section);
  const active = parameters.size > 0;
  const pagination = Array.from({ length: pages }, (_, index) => index + 1);

  return (
    <>
      <InteriorHeading compact title={copy.title} subtitle={copy.description} home={{ href: localized(language), label: nav.home }} />
      <section className="interior-content fleet-content" aria-label={nav.fleet}>
        <div className="catalog-layout grid">
          <div className="fleet-toolbar flex flex-wrap items-center justify-between border-b border-b-rule">
            <nav className="fleet-nav flex flex-wrap" aria-label={nav.fleet}>
              {sections.map(item => (
                <Link key={item} href={localized(language, "/" + item)} aria-current={item === section ? "page" : undefined} prefetch={false}>
                  {fleetSectionCopy(item, language).name}
                </Link>
              ))}
            </nav>
            <p className="fleet-summary m-0 text-muted text-sm">{labels.results} · <strong>{matching}</strong></p>
          </div>
          <aside>
            <form className="catalog-filters grid gap-3 p-3.5 bg-sand text-[13px]" action={path} method="get">
              <label>{labels.guests}<input name="guests" type="number" inputMode="numeric" min="1" list={ships ? "fleet-party-sizes" : undefined} defaultValue={guests} placeholder={labels.guestHint} aria-describedby={ships && matching > 0 ? "fleet-guest-note" : undefined} /></label>
              {ships && <datalist id="fleet-party-sizes">{[10, 30, 50, 100, 150].map(size => <option key={size} value={size} />)}</datalist>}
              <label>{labels.sort}<select name="sort" defaultValue={sort}>
                <option value="">{labels.recommended}</option><option value="price-asc">{labels.lower}</option><option value="price-desc">{labels.higher}</option>
              </select></label>
              <details open={Boolean(deck || premium || type || size !== String(defaultFleetPageSize) || columns !== "3")}>
                <summary>{labels.more}</summary>
                {choices.length > 0 && (
                  <fieldset className="catalog-types min-w-0 p-0 mt-[5px] mb-0 mx-0">
                    <legend>{labels.type}</legend>
                    <label className="catalog-type flex items-center gap-1.5 min-h-9.5 p-1 cursor-pointer"><input name="type" type="radio" value="" defaultChecked={!type} />{labels.any}</label>
                    {choices.map(choice => (
                      <label key={choice.id} className="catalog-type flex items-center gap-1.5 min-h-9.5 p-1 cursor-pointer">
                        <input name="type" type="radio" value={choice.id} defaultChecked={type === choice.id} />
                        <Photo src={choice.asset} sizes="40px" />
                        {choice.text[language]}
                      </label>
                    ))}
                  </fieldset>
                )}
                {ships && <>
                  <label>{labels.deck}<select name="deck" defaultValue={deck}>
                    <option value="">{labels.any}</option><option value="1">{labels.oneDeck}</option><option value="2">{labels.twoDecks}</option>
                  </select></label>
                  <label className="catalog-checkbox flex items-center gap-[7px] min-h-9"><input name="premium" type="checkbox" value="1" defaultChecked={premium} />{labels.premium}</label>
                </>}
                <label>{labels.size}<select name="size" defaultValue={size}>
                  <option value={defaultFleetPageSize}>{defaultFleetPageSize}</option><option value="12">12</option><option value="all">{labels.any}</option>
                </select></label>
                <label>{labels.columns}<select name="columns" defaultValue={columns}>
                  <option value="2">2</option><option value="3">3</option><option value="4">4</option>
                </select></label>
              </details>
              <button className="btn btn--solid btn--sm" type="submit">{labels.apply}</button>
              {active && <Link href={path} className="plain-link" prefetch={false}>{labels.reset}</Link>}
            </form>
            {ships && matching > 0 && <p className="fleet-guest-note" id="fleet-guest-note">{labels.layout}</p>}
          </aside>
          <div className="catalog-results">
            {visible.length > 0 ? (
              <ul className="cards fleet-grid" data-columns={columns}>
                {visible.map((vessel, index) => <li key={vessel.slug}><BoatCard vessel={vessel} language={language} heading="h2" priority={index === 0} /></li>)}
              </ul>
            ) : (
              <div className="fleet-empty py-10.5 px-0">
                <h2>{labels.empty}</h2>
                {section === "arenda-parusnyh-yacht" && emptyFleet
                  ? <EnquireButton note={labels.pick}>{labels.pick}</EnquireButton>
                  : <p>{labels.retry}</p>}
              </div>
            )}
            {pages > 1 && <nav className="catalog-pagination flex flex-wrap gap-1.5 mt-6.5" aria-label={labels.pager}>
              {pagination.map(number => {
                const next = new URLSearchParams(parameters);
                if (number > 1) next.set("page", String(number));
                return <Link key={number} href={next.size ? path + "?" + next : path} aria-current={page === number ? "page" : undefined}
                  prefetch={false}>{number}</Link>;
              })}
            </nav>}
          </div>
        </div>
      </section>
    </>
  );
}
