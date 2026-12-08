"use client";

import { useState } from "react";
import type { Language } from "@/data/locale";
import { ExternalMedia } from "../ExternalMedia";
import { Photo } from "../Photo";

const text = {
  ru: { video: "Видеообзор маршрута", map: "Схема маршрута", photo: "Фотография", open: "Открыть в полном размере" },
  en: { video: "Route video", map: "Route map", photo: "Photo", open: "Open full size" },
  zh: { video: "航线视频", map: "线路图", photo: "照片", open: "查看原图" },
};

export function RouteMedia({ video, image, href, isMap, name, language }: {
  video?: string; image: string; href: string; isMap: boolean; name: string; language: Language;
}) {
  const [showImage, setShowImage] = useState(false);
  const labels = text[language];
  const imageLabel = isMap ? labels.map : labels.photo;
  const poster = <Photo src={image} label={imageLabel + " · " + name} sizes="(max-width: 860px) 90vw, 55vw" priority />;
  return <div className="route-media">
    <div className="route-media__frame">
      {video && !showImage ? <ExternalMedia src={video} title={labels.video + " · " + name} language={language} poster={poster} />
        : <a href={href} target="_blank" rel="noreferrer" aria-label={labels.open + " · " + name}>{poster}</a>}
    </div>
    {video && <div className="route-media__choices" role="group" aria-label={name}>
      <button type="button" aria-pressed={!showImage} onClick={() => setShowImage(false)}>{labels.video}</button>
      <button type="button" aria-pressed={showImage} onClick={() => setShowImage(true)}>{imageLabel}</button>
    </div>}
  </div>;
}
