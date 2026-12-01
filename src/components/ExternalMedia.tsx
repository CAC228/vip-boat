"use client";

import { useState } from "react";
import type { Language } from "@/data/locale";
import { videoSource } from "@/lib/media-urls";

export function ExternalMedia({ src, title, language = "ru" }: { src: string; title: string; language?: Language }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const label = { ru: "Смотреть видео", en: "Play video", zh: "播放视频" }[language];
  const source = videoSource(src);
  if (!source) return null;
  return (
    <div className="external-media">
      {open ? <>
        {!loaded && <span className="media-carousel__loading" role="status">…</span>}
        {source.direct ? <video src={source.src} aria-label={title} controls playsInline preload="metadata"
          onLoadedMetadata={() => setLoaded(true)} onError={() => setLoaded(true)} /> :
          <iframe src={source.src} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen onLoad={() => setLoaded(true)} />}
      </> : <button className="btn btn--solid" type="button" onClick={() => setOpen(true)}>{label}</button>}
    </div>
  );
}
