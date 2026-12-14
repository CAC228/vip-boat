"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: ["Предыдущие суда", "Следующие суда"],
  en: ["Previous vessels", "Next vessels"],
  zh: ["上一组船只", "下一组船只"],
};

function visibleRange(list: HTMLUListElement, count: number) {
  const first = list.firstElementChild;
  if (!first) return null;
  const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
  const stride = first.getBoundingClientRect().width + gap;
  if (stride <= 0) return null;
  const size = Math.min(count, Math.max(1, Math.round((list.clientWidth + gap) / stride)));
  const start = Math.max(0, Math.min(count - size, Math.round(list.scrollLeft / stride)));
  return { start, size };
}

function scrollToCard(list: HTMLUListElement, index: number, behavior: ScrollBehavior = "instant") {
  const card = list.children[index];
  if (!card) return;
  // Относительная прокрутка останавливается на первой карточке при scroll-snap-stop: always.
  const left = list.scrollLeft + card.getBoundingClientRect().left - list.getBoundingClientRect().left;
  list.scrollTo({ left, behavior });
}

function rangeLabel(start: number, size: number, count: number) {
  return (start + 1) + (size > 1 ? "–" + (start + size) : "") + " / " + count;
}

export function RelatedVessels({ title, language, count, children }: {
  title: string; language: Language; count: number; children: ReactNode;
}) {
  const rail = useRef<HTMLUListElement>(null);
  const [range, setRange] = useState<ReturnType<typeof visibleRange>>(null);
  useLayoutEffect(() => {
    const list = rail.current;
    if (!list) return;
    const touch = matchMedia("(hover: none) and (pointer: coarse)");
    let width = list.clientWidth;
    let selected = 0;
    let firstVisible = -1;
    const measure = () => {
      const resized = width !== list.clientWidth;
      if (resized && touch.matches) scrollToCard(list, selected);
      const current = visibleRange(list, count);
      if (!current) return;
      // В конце ленты после поворота выбранное судно может стать третьим в ряду.
      if (!resized && current.start !== firstVisible) selected = current.start;
      width = list.clientWidth;
      firstVisible = current.start;
      setRange(previous => previous?.start === current.start && previous.size === current.size ? previous : current);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    measure();
    list.addEventListener("scroll", measure, { passive: true });
    return () => { observer.disconnect(); list.removeEventListener("scroll", measure); };
  }, [count]);

  function move(direction: number) {
    const list = rail.current;
    if (!list) return;
    const current = visibleRange(list, count);
    if (!current) return;
    const target = Math.max(0, Math.min(count - current.size, current.start + direction * current.size));
    scrollToCard(list, target, matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
  }
  return <section className="related-vessels fleet-preview" aria-label={title}>
    <h2 className="vessel-section-title">{title}</h2>
    <ul className="cards fleet-grid related-rail" ref={rail} aria-label={title} tabIndex={0}>{children}</ul>
    {count > 1 && (!range || range.size < count) && <div className="related-pager flex justify-end items-center gap-3 mt-3 text-[13px]" data-initial-count={range ? undefined : count}>
      <button type="button" aria-label={labels[language][0]} disabled={!range || range.start === 0} onClick={() => move(-1)}>‹</button>
      <span aria-live="polite">{range ? rangeLabel(range.start, range.size, count) : [1, 3].map(size =>
        <b key={size} data-slots={size}>{rangeLabel(0, Math.min(count, size), count)}</b>)}</span>
      <button type="button" aria-label={labels[language][1]} disabled={!range || range.start + range.size >= count} onClick={() => move(1)}>›</button>
    </div>}
  </section>;
}
