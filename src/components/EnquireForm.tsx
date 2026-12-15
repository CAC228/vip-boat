"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { consentDocuments, enquiryText, pastRentalDateText } from "@/data/enquiries";
import { interfaceText, type Language } from "@/data/locale";
import { rub } from "@/lib/img";
import { visitCampaign } from "@/lib/campaign";
import { t } from "@/i18n/messages";

import type { RentalSelection } from "@/lib/estimate";

export type EnquireQuote = {
  slug: string;
  pricingRevision: number;
  selection: RentalSelection;
  vessel: string;
  date: string;
  start: string;
  duration: string;
  guests: number;
  options: string[];
  total: number;
};

const quoteText = {
  ru: { stale: "Условия аренды изменились. Обновите страницу и проверьте новую смету.", title: "Смета аренды", trip: "Рейс", guests: "Гостей", options: "Услуги", total: "Предварительно", optional: "необязательно", locale: "ru-RU" },
  en: { stale: "The charter terms have changed. Reload the page and review the updated estimate.", title: "Charter estimate", trip: "Trip", guests: "Guests", options: "Services", total: "Estimated total", optional: "optional", locale: "en-GB" },
  zh: { stale: "租赁条件已更新。请刷新页面并确认最新报价。", title: "租船估算", trip: "航程", guests: "人数", options: "服务", total: "预估总价", optional: "选填", locale: "zh-CN" },
} as const;

export function EnquireForm({ language = "ru", note, quote, owner = false }: {
  language?: Language; note?: string; quote?: EnquireQuote; owner?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef({ body: "", key: "" });
  const consentId = useId();
  const copy = interfaceText[language];
  const labels = quoteText[language];
  const submission = enquiryText[language];
  const owners = t(language).owners;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const form = event.currentTarget;
    const body = new URLSearchParams();
    for (const [key, value] of new FormData(form)) if (typeof value === "string") body.append(key, value);
    for (const [key, value] of visitCampaign()) body.set(key, value);
    try {
      if (attempt.current.body !== body.toString()) attempt.current = { body: body.toString(), key: crypto.randomUUID() };
      const response = await fetch(form.action, { method: "POST", body, headers: { Accept: "application/json", "Idempotency-Key": attempt.current.key } });
      if (quote && response.status === 422 && (await response.json()).code === "past_date") {
        setError(pastRentalDateText[language]);
        setPending(false);
        return;
      }
      if (quote && response.status === 409) {
        setError(labels.stale);
        setPending(false);
        return;
      }
      if (!response.ok) throw new Error();
      const { location } = await response.json() as { location: string };
      window.location.assign(location);
    } catch {
      setError(submission.failure);
      setPending(false);
    }
  }
  return (
    <form className="form" action="/api/enquiries" method="post" onSubmit={submit} aria-busy={pending}>
      <input type="hidden" name="language" value={language} />
      {quote && <input type="hidden" name="estimate" value={JSON.stringify({ slug: quote.slug, selection: quote.selection, pricingRevision: quote.pricingRevision, expectedTotal: quote.total })} />}
      {owner && <input type="hidden" name="kind" value="owner" />}
      <div className="form__trap absolute size-px overflow-hidden" aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {quote && (
        <section className="enquire-quote p-3 bg-sand border-t-2 border-t-brand" aria-label={labels.title}>
          <div className="enquire-quote__heading flex flex-wrap items-baseline justify-between">
            <p className="enquire-quote__vessel">{quote.vessel}</p>
            <p className="enquire-quote__total flex flex-wrap items-baseline"><span>{labels.total}</span><strong>{rub(quote.total)}</strong></p>
          </div>
          <dl className="enquire-quote__details grid gap-[3px] mt-2 mb-0 mx-0 pt-2 border-t border-t-rule text-[13px]">
            <div><dt>{labels.trip}</dt><dd>
              <time dateTime={`${quote.date}T${quote.start}`}>{new Intl.DateTimeFormat(labels.locale, {
                day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
              }).format(new Date(quote.date))} · {quote.start}</time> · {quote.duration}
            </dd></div>
            <div><dt>{labels.guests}</dt><dd>{quote.guests}</dd></div>
            <div><dt>{labels.options}</dt><dd>{quote.options.join(" · ")}</dd></div>
          </dl>
        </section>
      )}
      <label><span>{copy.name}</span><input name="name" type="text" required pattern={".*\\S.*"} maxLength={80} autoComplete="off" /></label>
      <label><span>{copy.phone}</span><input name="contact" type="text" required pattern={".*\\S.*"} maxLength={120} autoComplete="off" spellCheck={false} /></label>
      {owner && <div className="owner-fields grid grid-cols-2 gap-3">
        <label><span>{owners.boat}</span><input name="boat" required maxLength={100} /></label>
        <label><span>{owners.type}</span><select name="type" required defaultValue="">
          <option value="" disabled>{owners.chooseType}</option>
          {Object.entries(owners.types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label><span>{owners.capacity}</span><input name="capacity" type="number" min="1" max="9999999" step="1" required /></label>
        <label><span>{owners.pier}</span><input name="pier" required maxLength={150} /></label>
        <label><span>{owners.rate}</span><input name="rate" maxLength={80} /></label>
        <label><span>{owners.photos}</span><input name="photos" type="url" maxLength={800} /></label>
      </div>}
      <label><span>{copy.message} <small>{labels.optional}</small></span><textarea name="message" rows={note ? 4 : 2} defaultValue={note} maxLength={800} /></label>
      <div className="grid gap-2">
        {consentDocuments.map(([key, href], index) => (
          <div className="form__consent grid gap-2 text-[13px]" key={key}>
            <input id={consentId + key} name={key} type="checkbox" value="1" required />
            <label htmlFor={consentId + key}>{submission.consent[index]}</label>
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={submission.consent[index]}>↗</a>
          </div>
        ))}
      </div>
      {error && <p className="text-[#b3392b] text-sm" role="alert">{error}</p>}
      <button className="btn btn--solid" type="submit" disabled={pending}>{pending ? submission.sending : submission.send}</button>
    </form>
  );
}
