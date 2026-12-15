"use client";

import { useEffect, useRef, useState } from "react";
import { interfaceText, type Language } from "@/data/locale";
import type { RentalPricing, PublishedCalculator } from "@/lib/estimate";
import { useEnquire } from "../EnquireProvider";
import { RentalEstimate } from "./RentalEstimate";

const labels = {
  ru: "Калькулятор аренды", en: "Charter calculator", zh: "租船费用计算器",
};

export function EstimateDrawer({ vessel, config, language }: { vessel: RentalPricing & { name: string; slug: string }; config: PublishedCalculator; language: Language }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const [mounted, setMounted] = useState(false);
  const { open } = useEnquire();
  const title = labels[language];

  function show() {
    const panel = dialogue.current;
    if (!panel || panel.open) return;
    setMounted(true);
    panel.showModal();
  }

  function closePanel() {
    if (!dialogue.current?.open) return;
    dialogue.current.close();
    trigger.current?.focus({ preventScroll: true });
  }

  function dismiss() {
    closePanel();
    if (location.hash === "#estimate" && history.state?.vipBoatEstimate && !returning.current) {
      returning.current = true;
      history.back();
    }
  }

  useEffect(() => {
    function sync(event?: Event) {
      returning.current = false;
      if (location.hash !== "#estimate") {
        closePanel();
        return;
      }
      if (!history.state?.vipBoatEstimate) {
        if (event instanceof HashChangeEvent && event.oldURL.split("#")[0] === location.href.split("#")[0]) {
          history.replaceState({ ...history.state, vipBoatEstimate: true }, "");
        } else {
          history.replaceState(history.state, "", location.pathname + location.search);
          history.pushState({ vipBoatEstimate: true }, "", "#estimate");
        }
      }
      show();
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  return (
    <>
      <button ref={trigger} className="btn btn--solid btn--sm" type="button" aria-haspopup="dialog" aria-controls="estimate-drawer"
        onClick={() => {
          if (returning.current) return;
          if (location.hash !== "#estimate") history.pushState({ vipBoatEstimate: true }, "", "#estimate");
          show();
        }}><svg className="estimate-trigger__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5" /></svg>{title}</button>
      <dialog ref={dialogue} id="estimate-drawer" className="estimate-drawer" aria-label={title}
        onCancel={event => { event.preventDefault(); dismiss(); }}>
        <div className="estimate-drawer__top sticky top-0 z-4 flex justify-between items-center gap-2 py-[9px] px-4 border-b border-b-rule bg-paper text-ink">
          <span>{vessel.name}</span>
          <button className="dialog-close" type="button" aria-label={interfaceText[language].close} onClick={dismiss} />
        </div>
        {mounted && <RentalEstimate vessel={vessel} config={config} language={language} onEnquire={quote => {
          dismiss();
          open({ quote }, trigger.current);
        }} />}
      </dialog>
    </>
  );
}
