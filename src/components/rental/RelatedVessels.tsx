"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: ["Предыдущие суда", "Следующие суда"],
  en: ["Previous vessels", "Next vessels"],
  zh: ["上一组船只", "下一组船只"],
};

export function RelatedVessels({ title, language, count, children }: {
  title: string; language: Language; count: number; children: ReactNode;
}) {
  const rail = useRef<HTMLUListElement>(null);
  const [range, setRange] = useState({ start: 0, size: Math.min(count, 3) });
  useEffect(() => {
    const list = rail.current;
    if (!list) return;
    function measure() {
      if (!list?.firstElementChild) return;
      const gap = parseFloat(getComputedStyle(list).columnGap);
      const stride = list.firstElementChild.getBoundingClientRect().width + gap;
      if (stride <= 0) return;
      const size = Math.min(count, Math.max(1, Math.round((list.clientWidth + gap) / stride)));
      const start = Math.max(0, Math.min(count - size, Math.round(list.scrollLeft / stride)));
      setRange(previous => previous.start === start && previous.size === size ? previous : { start, size });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    measure();
    list.addEventListener("scroll", measure, { passive: true });
    return () => { observer.disconnect(); list.removeEventListener("scroll", measure); };
  }, [count]);

  function move(direction: number) {
    const list = rail.current;
    const target = Math.max(0, Math.min(count - range.size, range.start + direction * range.size));
    const card = list?.children[target];
    if (list && card) list.scrollBy({ left: card.getBoundingClientRect().left - list.getBoundingClientRect().left,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <section className="related-vessels fleet-preview" aria-label={title}>
    <h2 className="vessel-section-title">{title}</h2>
    <ul className="cards fleet-grid related-rail" ref={rail} aria-label={title} tabIndex={0}>{children}</ul>
    {range.size < count && <div className="related-pager">
      <button type="button" aria-label={labels[language][0]} disabled={range.start === 0} onClick={() => move(-1)}>‹</button>
      <span aria-live="polite">{range.start + 1}{range.size > 1 && "–" + (range.start + range.size)} / {count}</span>
      <button type="button" aria-label={labels[language][1]} disabled={range.start + range.size >= count} onClick={() => move(1)}>›</button>
    </div>}
  </section>;
}
