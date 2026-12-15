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

function watchFloatingButton(player: HTMLElement, selector: string, attribute: string) {
  const button = document.querySelector(selector);
  if (!button) return;
  let observer: IntersectionObserver | undefined;
  const reset = () => {
    observer?.disconnect();
    observer = undefined;
    player.removeAttribute(attribute);
  };
  const measure = () => {
    const { top, right, bottom, left, width, height } = button.getBoundingClientRect();
    if (!width || !height) return reset();
    // Сужаем область наблюдения до кнопки, чтобы не измерять плеер при каждой прокрутке.
    const { clientWidth, clientHeight } = document.documentElement;
    const rootMargin = [-top, right - clientWidth, bottom - clientHeight, -left].map(n => Math.ceil(n) + "px").join(" ");
    if (observer?.rootMargin === rootMargin) return;
    observer?.disconnect();
    observer = new IntersectionObserver(([entry], current) => {
      if (current === observer) player.toggleAttribute(attribute, entry.isIntersecting);
    }, { rootMargin });
    observer.observe(player);
  };
  // При повороте размер окна может обновиться раньше, чем отступы кнопок.
  let frame = 0;
  const onResize = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  };
  const resize = new ResizeObserver(measure);
  resize.observe(button);
  resize.observe(player);
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    cancelAnimationFrame(frame);
    resize.disconnect();
    reset();
  };
}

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
    if (!active || !container || container.closest("dialog")) return;
    const chat = watchFloatingButton(container, ".visitor-chat-launcher", "data-over-chat");
    const phone = watchFloatingButton(container, ".header__contact", "data-over-phone");
    return () => { chat?.(); phone?.(); };
  }, [active]);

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
