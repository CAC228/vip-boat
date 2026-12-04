"use client";

import { useEffect, useRef, useState } from "react";
import { interfaceText, type Language } from "@/data/locale";
import type { RentalPricing, PublishedCalculator } from "@/lib/estimate";
import { useEnquire } from "../EnquireProvider";
import { RentalEstimate } from "./RentalEstimate";

const labels = {
  ru: "Рассчитать аренду", en: "Calculate charter", zh: "计算租船费用",
};

export function EstimateDrawer({ vessel, config, language }: { vessel: RentalPricing & { name: string; slug: string }; config: PublishedCalculator; language: Language }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  const { open } = useEnquire();
  const title = labels[language];

  useEffect(() => {
    function openFromHash() {
      const panel = dialogue.current;
      if (location.hash !== "#estimate" || !panel || panel.open) return;
      panel.showModal();
      setMounted(true);
    }
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    window.addEventListener("pageshow", openFromHash);
    return () => {
      window.removeEventListener("hashchange", openFromHash);
      window.removeEventListener("pageshow", openFromHash);
    };
  }, []);

  return (
    <>
      <button ref={trigger} className="btn btn--solid btn--sm" type="button" aria-haspopup="dialog" aria-controls="estimate-drawer"
        onClick={() => {
          dialogue.current?.showModal();
          setMounted(true);
        }}>{title} →</button>
      <dialog ref={dialogue} id="estimate-drawer" className="estimate-drawer" aria-label={title}>
        <div className="estimate-drawer__top">
          <span>{vessel.name}</span>
          <button type="button" aria-label={interfaceText[language].close} onClick={() => dialogue.current?.close()}>×</button>
        </div>
        {mounted && <RentalEstimate vessel={vessel} config={config} language={language} onEnquire={quote => {
          dialogue.current?.close();
          open({ quote }, trigger.current);
        }} />}
      </dialog>
    </>
  );
}
