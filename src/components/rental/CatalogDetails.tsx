import type { Language } from "@/data/locale";

export function CatalogDetails({ body, faq, specifications, language }: { body?: string; faq?: string; specifications?: string[]; language: Language }) {
  if (language !== "ru" || (!body && !faq && !specifications?.length)) return null;
  return <section className="catalog-details">
    {body && <><h2 className="vessel-section-title">Подробное описание</h2>{body.split(/\n+/).filter(Boolean).map((text, i) => <p key={i}>{text}</p>)}</>}
    {Boolean(specifications?.length) && <><h2 className="vessel-section-title">Характеристики</h2>
      <ul>{specifications?.map((value, i) => <li key={i}>{value}</li>)}</ul></>}
    {faq && <><h2 className="vessel-section-title">Вопросы и ответы</h2>{faq.trim().split(/\r?\n\s*\r?\n/).map((entry, i) => {
      const [question, ...lines] = entry.split(/\r?\n/);
      return lines.length ? <details key={i}><summary>{question}</summary><p>{lines.join(" ")}</p></details> : <p key={i}>{question}</p>;
    })}</>}
  </section>;
}
