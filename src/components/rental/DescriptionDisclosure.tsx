"use client";

import { useRef, type ReactNode } from "react";

export function DescriptionDisclosure({ children, language = "ru" }: { children: ReactNode; language?: "ru" | "en" | "zh" }) {
  const [more, less] = { ru: ["Показать больше", "Скрыть"], en: ["Show more", "Show less"], zh: ["展开", "收起"] }[language];
  const summary = useRef<HTMLElement>(null);
  const closing = useRef(false);
  return <details className="description-disclosure" onToggle={event => {
    if (event.currentTarget.open || !closing.current) return;
    closing.current = false;
    requestAnimationFrame(() => {
      const control = summary.current;
      if (!control) return;
      const bounds = control.getBoundingClientRect();
      const header = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      if (bounds.top < Math.max(0, header) || bounds.bottom > window.innerHeight)
        control.scrollIntoView({ block: "center", behavior: "instant" });
    });
  }}>
    <summary ref={summary} onClick={event => { closing.current = Boolean(event.currentTarget.closest("details")?.open); }}>
      <span className="description-disclosure__more">{more}</span>
      <span className="description-disclosure__less">{less}</span>
      <span aria-hidden="true" className="description-disclosure__chevron" />
    </summary>
    <div>{children}</div>
  </details>;
}
