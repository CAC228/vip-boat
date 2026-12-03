"use client";

import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import type { Language } from "@/data/locale";
import { videoSource } from "@/lib/media-urls";

const labels = {
  ru: { play: "Смотреть видео", loading: "Загрузка видео…", unavailable: "Не удалось загрузить видео.", retry: "Повторить" },
  en: { play: "Play video", loading: "Loading video…", unavailable: "The video could not load.", retry: "Retry" },
  zh: { play: "播放视频", loading: "正在加载视频…", unavailable: "无法加载视频。", retry: "重试" },
};

export type ExternalMediaHandle = { play: () => void };

export function ExternalMedia({ src, title, language = "ru", poster, ref }: {
  src: string; title: string; language?: Language; poster?: ReactNode; ref?: Ref<ExternalMediaHandle>;
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const video = useRef<HTMLVideoElement>(null);
  const source = videoSource(src);
  const copy = labels[language];
  const active = status === "loading" || status === "ready";

  function play() {
    if (!source) return;
    if (!source.direct) {
      setStatus("loading");
      return;
    }
    // Keep the call to play in the click so the browser grants user activation.
    flushSync(() => setStatus("loading"));
    const player = video.current;
    if (!player) return;
    void player.play().catch((error: DOMException) => {
      if (video.current !== player || error.name === "AbortError") return;
      setStatus(error.name === "NotAllowedError" ? "ready" : "failed");
    });
  }

  useImperativeHandle(ref, () => ({ play }));
  if (!source) return null;
  return (
    <div className="external-media">
      {status !== "ready" && poster && <div className="external-media__poster">{poster}</div>}
      {status === "loading" && <span className="media-carousel__loading" role="status">{copy.loading}</span>}
      {active ? (
        source.direct ? <video ref={video} src={source.src} aria-label={title} controls playsInline preload="none"
          onLoadedData={() => setStatus("ready")} onPlaying={() => setStatus("ready")} onError={() => setStatus("failed")} /> :
          <iframe src={source.src} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen onLoad={() => setStatus("ready")} />
      ) : <div className="external-media__action">
        {status === "failed" && <p role="alert">{copy.unavailable}</p>}
        <button className="btn btn--solid" type="button" onClick={play}>{status === "failed" ? copy.retry : copy.play}</button>
      </div>}
    </div>
  );
}
