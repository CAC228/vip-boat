"use client";

import { useRef, useState } from "react";
import { interfaceText, type Language } from "@/data/locale";

const labels = {
  ru: { open: "3D-тур", external: "Открыть в новой вкладке" },
  en: { open: "3D tour", external: "Open in a new tab" },
  zh: { open: "3D 导览", external: "在新标签页打开" },
};

export function VirtualTour({ url, name, language }: { url: string; name: string; language: Language }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const text = labels[language];
  return (
    <>
      <button type="button" className="btn btn--ghost btn--sm vessel-panorama__tour" aria-haspopup="dialog" aria-controls="vessel-tour" onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}>{text.open}</button>
      <dialog ref={dialog} className="vessel-tour" id="vessel-tour" aria-label={text.open + " · " + name}
        onClose={() => setOpen(false)}>
        <div className="estimate-drawer__top">
          <span>{text.open} · {name}</span>
          <button type="button" aria-label={interfaceText[language].close} onClick={() => dialog.current?.close()}>×</button>
        </div>
        {open && <iframe src={url} title={text.open + " · " + name} allowFullScreen referrerPolicy="no-referrer" />}
        <a href={url} className="plain-link" target="_blank" rel="noreferrer">{text.external} ↗</a>
      </dialog>
    </>
  );
}
