"use client";

import { useRef, useState, type ReactNode } from "react";
import { interfaceText, type Language } from "@/data/locale";

const labels = {
  ru: { open: "3D-тур", caption: "Виртуальный тур", external: "Открыть в новой вкладке" },
  en: { open: "3D tour", caption: "Virtual tour", external: "Open in a new tab" },
  zh: { open: "3D 导览", caption: "虚拟导览", external: "在新标签页打开" },
};

export function VirtualTour({ url, name, language, preview, showModel, caption }: { url: string; name: string; language: Language; preview?: ReactNode; showModel?: boolean; caption?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const text = labels[language];
  return (
    <>
      <button type="button" className="vessel-gallery__tile vessel-gallery__tour" aria-haspopup="dialog" aria-controls="vessel-tour" onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}>
        {preview}
        <span><strong>3D</strong>{" "}{caption ?? text.caption}{showModel && " · " + name}</span>
      </button>
      <dialog ref={dialog} className="vessel-tour" id="vessel-tour" aria-label={text.open + " · " + name}
        onClose={() => setOpen(false)}>
        <div className="estimate-drawer__top sticky top-0 z-4 flex justify-between items-center gap-2 py-[9px] px-4 border-b border-b-rule bg-paper text-ink">
          <span>{text.open} · {name}</span>
          <button className="dialog-close" type="button" aria-label={interfaceText[language].close} onClick={() => dialog.current?.close()} />
        </div>
        {open && <iframe src={url} title={text.open + " · " + name} allowFullScreen referrerPolicy="no-referrer" />}
        <a href={url} className="plain-link" target="_blank" rel="noreferrer">{text.external} ↗</a>
      </dialog>
    </>
  );
}
