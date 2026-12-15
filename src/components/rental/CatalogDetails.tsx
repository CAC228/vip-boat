import type { Language } from "@/data/locale";
import type { CatalogCopy } from "@/data/types";
import type { ReactNode } from "react";
import { fullSizePhoto, responsivePhoto } from "@/lib/media";
import { publicMediaUrl } from "@/lib/media-urls";
import { Photo } from "../Photo";
import { t } from "@/i18n/messages";
import { DescriptionDisclosure } from "./DescriptionDisclosure";

function linkUrl(value: string) {
  return value === "/" ? value : publicMediaUrl(value);
}

function strong(text: string, key: number) {
  if (!text.includes("**")) return [text];
  return text.split(/\*\*([^*\n]+)\*\*/g).map((part, index) => index % 2 ? <strong key={key + "-" + index}>{part}</strong> : part);
}

function inline(text: string) {
  const nodes: ReactNode[] = [];
  let start = 0;
  for (const match of text.matchAll(/\[([^\]\n]+)\]\(([^)\n]+)\)/g)) {
    const url = linkUrl(match[2]);
    nodes.push(...strong(text.slice(start, match.index), start), url ? <a key={match.index} href={url}>{match[1]}</a> : match[1]);
    start = match.index + match[0].length;
  }
  return [...nodes, ...strong(text.slice(start), start)];
}

export function description(body: string, illustration = "Иллюстрация к описанию") {
  const result: ReactNode[] = [];
  let list: ReactNode[] = [], kind = "", start = 1;
  function flush() {
    if (list.length) result.push(kind === "ol" ? <ol key={result.length} start={start > 1 ? start : undefined}>{list}</ol> : <ul key={result.length}>{list}</ul>);
    list = [];
  }
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const marker = /^(-|\d+\.)\s+(.+)$/.exec(line);
    if (marker) {
      const next = marker[1] === "-" ? "ul" : "ol";
      if (kind !== next) flush();
      if (!list.length && next === "ol") start = parseInt(marker[1], 10);
      kind = next;
      list.push(<li key={list.length}>{inline(marker[2])}</li>);
      continue;
    }
    flush();
    const image = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line);
    const key = result.length;
    if (image && (responsivePhoto(image[2], "") || publicMediaUrl(image[2]))) {
      result.push(<figure key={key}><a href={fullSizePhoto(image[2])}><Photo src={image[2]} label={image[1] || illustration} sizes="(max-width: 760px) 94vw, 760px" /></a></figure>);
    } else if (line.startsWith("### ")) result.push(<h3 key={key}>{inline(line.slice(4))}</h3>);
    else result.push(<p key={key}>{inline(line)}</p>);
  }
  flush();
  return result;
}

function splitDescription(body: string) {
  if (body.length < 700) return [body];
  const lines = body.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let paragraphs = 0, length = 0;
  for (const [i, line] of lines.entries()) {
    const prose = !/^(?:### |!\[|- |\d+\.\s)/.test(line);
    if (paragraphs >= 2 || (paragraphs && (length >= 600 || line.startsWith("### "))))
      return [lines.slice(0, i).join("\n"), lines.slice(i).join("\n")];
    if (!prose) continue;
    if (line.length > 700) {
      const cut = [...line.matchAll(/\[[^\]]*\]\([^)]+\)|\s+/g)].find(match => match.index >= 440 && /^\s/.test(match[0]));
      if (cut && line.length - cut.index > 100)
        return [[...lines.slice(0, i), line.slice(0, cut.index)].join("\n"),
          [line.slice(cut.index).trimStart(), ...lines.slice(i + 1)].join("\n")];
    }
    paragraphs++;
    length += line.length;
  }
  return [body];
}

const headings = {
  ru: { body: "Подробное описание", specifications: "Характеристики", faq: "Вопросы и ответы" },
  en: { body: "Full description", specifications: "Specifications", faq: "Questions and answers" },
  zh: { body: "详细介绍", specifications: "参数", faq: "常见问题" },
};

export function CatalogDetails({ item, language, vessel = false }: { item: CatalogCopy; language: Language; vessel?: boolean }) {
  const foreign = language === "ru" ? undefined : item[language];
  if (language !== "ru" && !foreign) return null;
  const body = foreign ? foreign.body?.trim() || undefined : item.bodyRu;
  const faq = foreign ? foreign.faq?.trim() || undefined : item.faqRu;
  const materials = foreign ? undefined : item.materials;
  const guestReviews = foreign ? undefined : item.guestReviews;
  const specifications = vessel ? undefined : foreign ? foreign.specifications : item.specifications;
  const labels = headings[language];
  if (!(body || faq || specifications?.length || materials?.length || guestReviews?.length)) return null;
  const [intro, more] = body && vessel ? splitDescription(body) : [body];
  return <section className="catalog-details max-w-[78ch] wrap-anywhere" lang={language}>
    {intro && <><h2 className="vessel-section-title">{labels.body}</h2>{description(intro, t(language).details.illustration)}
      {more && <DescriptionDisclosure language={language}>{description(more, t(language).details.illustration)}</DescriptionDisclosure>}</>}
    {Boolean(specifications?.length) && <><h2 className="vessel-section-title">{labels.specifications}</h2>
      <ul>{specifications?.map((value, i) => <li key={i}>{value}</li>)}</ul></>}
    {faq && <><h2 className="vessel-section-title">{labels.faq}</h2>{faq.trim().split(/\r?\n\s*\r?\n/).map((entry, i) => {
      const [question, ...lines] = entry.split(/\r?\n/);
      return lines.length ? <details key={i}><summary>{question}</summary><p>{lines.join(" ")}</p></details> : <p key={i}>{question}</p>;
    })}</>}
    {Boolean(materials?.length) && <><h2 className="vessel-section-title">Меню и дополнительные материалы</h2>
      <ul className="catalog-materials">{materials!.map((material, i) => {
        const href = material.href && linkUrl(material.href);
        const pdf = href && /\.pdf(?:$|[?#])/i.test(href);
        return <li key={i}>
          {material.photo && <Photo src={material.photo} sizes="88px" />}
          <div><h3>{href ? <a href={href}>{material.title}{pdf ? " (PDF)" : ""}</a> : material.title}</h3>
            {material.text && <p>{material.text}</p>}</div>
        </li>;
      })}</ul></>}
    {Boolean(guestReviews?.length) && <><h2 className="vessel-section-title">Отзывы гостей</h2>
      {guestReviews!.map((review, i) => <figure key={i} className="catalog-review">
        <figcaption>{review.name} · {review.rating} из 5</figcaption><blockquote>{review.text}</blockquote>
      </figure>)}</>}
  </section>;
}
