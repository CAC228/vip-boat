"use client";

import { useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";
import { charismaPlans, charismaSource } from "@/data/showcase";

const copy = {
  ru: { title: "Планировка судна", open: "Открыть схему в полном размере", credit: "На схеме — яхта CHARISMA II" },
  en: { title: "Deck plans", open: "Open full-size plan", credit: "Deck plan of CHARISMA II" },
  zh: { title: "甲板平面图", open: "查看完整图纸", credit: "CHARISMA II 游艇甲板平面图" },
};

function shortTitle(title: string) {
  const short = title.replace(/(^|\s)палуб[а-яё]*(?=\s|$)/giu, " ").replace(/\s+/g, " ").trim();
  return short ? short[0].toLocaleUpperCase("ru") + short.slice(1) : title;
}

export function VesselPlans({ plans, language, title }: {
  plans: { title: string; photo: ReactNode; href: string }[];
  language: Language;
  title?: string;
}) {
  const [active, setActive] = useState(0);
  const selected = plans[active];
  if (!selected) return null;
  const labels = copy[language];
  return (
    <section className="vessel-plans">
      <h2 className="vessel-section-title">{title ?? labels.title}</h2>
      {(!title || plans.length > 1) && <div className="vessel-plans__choices justify-center border-b border-b-rule mt-[11px] mb-3.5 mx-0" role="group" aria-label={title ?? labels.title}>
        {plans.map((plan, index) => (
          <button type="button" key={plan.title + index} aria-pressed={index === active}
            onClick={() => setActive(index)}><span className="plan-label--full">{plan.title}</span><span className="plan-label--short">{shortTitle(plan.title)}</span></button>
        ))}
      </div>}
      <a className="vessel-plans__image relative block border border-rule" aria-label={labels.open + " · " + selected.title}
        href={selected.href} target="_blank" rel="noreferrer">
        {selected.photo}
        <i className="gallery-expand relative grid place-items-center size-8 text-inherit" aria-hidden="true" />
      </a>
      {charismaPlans.some(plan => plan.photo === selected.href) &&
        <p className="media-credit">{labels.credit} · <a href={charismaSource} target="_blank" rel="noreferrer">NAU Yachts ↗</a></p>}
    </section>
  );
}
