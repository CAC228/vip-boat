"use client";

import { useState } from "react";
import type { Language } from "@/data/locale";
import { pierFilm, pierFilmSource } from "@/data/showcase";
import { ExternalMedia } from "../ExternalMedia";
import { Photo } from "../Photo";

const text = {
  ru: { title: "Базовый причал", show: "Показать на Яндекс Картах", unknown: "Место посадки уточнит менеджер.", film: "Видеообзор причала", club: "В кадре — Речной яхт-клуб на Петровской косе", source: "Телеканал «Санкт-Петербург»" },
  en: { title: "Home pier", show: "Show on Yandex Maps", unknown: "The charter team will confirm the boarding location.", film: "Marina video tour", club: "Filmed at the Petrovskaya Kosa River Yacht Club", source: "Saint Petersburg TV" },
  zh: { title: "始发码头", show: "在地图上查看", unknown: "工作人员将确认登船地点。", film: "码头视频导览", club: "拍摄地点为彼得罗夫沙嘴河上游艇俱乐部", source: "圣彼得堡电视台" },
};

export function PierMap({ pier, video, language, title }: { pier?: { name: string; lat?: number; lon?: number }; video?: string; language: Language; title?: string }) {
  const [open, setOpen] = useState(false);
  const labels = text[language];
  const coordinate = pier?.lon !== undefined && pier.lat !== undefined ? pier.lon + "," + pier.lat : "";
  const query = new URLSearchParams({ ll: coordinate, z: "16", pt: coordinate + ",pm2rdm" });
  return (
    <section className="vessel-pier bg-sand">
      <h2>{title ?? labels.title}</h2>
      <p>{pier?.name || labels.unknown}</p>
      {coordinate && pier && (open ? <iframe title={(title ?? labels.title) + " · " + pier.name} src={"https://yandex.ru/map-widget/v1/?" + query} loading="lazy" /> :
        <button className="btn btn--ghost btn--sm" type="button" onClick={() => setOpen(true)}>{labels.show}</button>)}
      {video && <div className="pier-film mt-5 border-t border-t-rule pt-4">
        <h3>{labels.film}</h3>
        <div className="pier-film__player aspect-video"><ExternalMedia src={video} title={labels.film} language={language}
          poster={video === pierFilm && <Photo src="/media/showcase/petrovskaya-marina.webp" sizes="(max-width: 860px) 90vw, 32vw" />} /></div>
        {video === pierFilm && <p className="media-credit">{labels.club}. <a href={pierFilmSource} target="_blank" rel="noreferrer">{labels.source} ↗</a></p>}
      </div>}
    </section>
  );
}
