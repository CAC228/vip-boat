"use client";

import { useState } from "react";
import type { Language } from "@/data/locale";

const text = {
  ru: { title: "Базовый причал", show: "Показать на Яндекс Картах", unknown: "Место посадки уточнит менеджер." },
  en: { title: "Home pier", show: "Show on Yandex Maps", unknown: "The charter team will confirm the boarding location." },
  zh: { title: "始发码头", show: "在地图上查看", unknown: "工作人员将确认登船地点。" },
};

export function PierMap({ pier, language }: { pier?: { name: string; lat: number; lon: number }; language: Language }) {
  const [open, setOpen] = useState(false);
  const labels = text[language];
  const coordinate = pier ? pier.lon + "," + pier.lat : "";
  const query = new URLSearchParams({ ll: coordinate, z: "16", pt: coordinate + ",pm2rdm" });
  return (
    <section className="vessel-pier">
      <h2>{labels.title}</h2>
      <p>{pier?.name || labels.unknown}</p>
      {pier && (open ? <iframe title={labels.title + " · " + pier.name} src={"https://yandex.ru/map-widget/v1/?" + query} loading="lazy" /> :
        <button className="btn btn--ghost btn--sm" type="button" onClick={() => setOpen(true)}>{labels.show}</button>)}
    </section>
  );
}
