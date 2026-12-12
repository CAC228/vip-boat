"use client";

import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import type { Language } from "@/data/locale";
import { videoSource } from "@/lib/media-urls";
import { InlineVideo } from "./InlineVideo";

const labels = {
  ru: { play: "Смотреть видео", loading: "Загрузка видео…", unavailable: "Не удалось загрузить видео.", retry: "Повторить" },
  en: { play: "Play video", loading: "Loading video…", unavailable: "The video could not load.", retry: "Retry" },
  zh: { play: "播放视频", loading: "正在加载视频…", unavailable: "无法加载视频。", retry: "重试" },
};

export type ExternalMediaHandle = { play: () => void };

export function ExternalMedia({ src, title, language = "ru", poster, ref }: {
  src: string; title: string; language?: Language; poster?: ReactNode; ref?: Ref<ExternalMediaHandle>;
}) {
  const [status, setStatus] = useState<"boot" | "idle" | "loading" | "ready" | "failed">("boot");
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const source = videoSource(src);
  const copy = labels[language];
  const active = status === "loading" || status === "ready";
  useLayoutEffect(() => {
    const container = host.current;
    const reset = () => setStatus("idle");
    container?.addEventListener("vk-review-ended", reset);
    if (container?.hasAttribute("data-media-started")) {
      const player = video.current;
      setStatus(player?.error ? "failed" : player && !player.paused && player.readyState < 2 ? "loading" : "ready");
    } else reset();
    return () => container?.removeEventListener("vk-review-ended", reset);
  }, []);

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
    <div className="external-media relative grid place-items-center h-full min-h-full bg-[#172e35]" ref={host} data-media-boot={status === "boot" ? "" : undefined} suppressHydrationWarning>
      {status !== "ready" && poster && <div className="external-media__poster absolute z-1 inset-0 pointer-events-none">{poster}</div>}
      {status === "loading" && <span className="media-carousel__loading absolute z-4 top-2.5 right-3 py-[5px] px-[9px] bg-[#172e35e8] text-xs" role="status">{copy.loading}</span>}
      {(active || status === "boot") && (
        source.direct ? <InlineVideo player={video} src={source.src} standby={status === "boot"} title={title} language={language}
          onReady={() => setStatus("ready")} onError={() => setStatus("failed")} /> :
          <iframe data-src={source.src} data-vk-review={source.vkId}
            title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen
            suppressHydrationWarning ref={frame => {
              if (frame && active && frame.getAttribute("src") !== source.src) frame.src = source.src;
            }} onLoad={event => { if (event.currentTarget.hasAttribute("src")) setStatus("ready"); }} />
      )}
      {!active && <div className="external-media__action relative z-2 p-2 text-center">
        {status === "failed" && <p role="alert">{copy.unavailable}</p>}
        <button className="btn btn--solid" type="button" data-media-start="" onClick={play}>{status === "failed" ? copy.retry : copy.play}</button>
      </div>}
    </div>
  );
}
