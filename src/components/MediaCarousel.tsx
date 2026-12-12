"use client";

import { isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { previous: "Предыдущий кадр", next: "Следующий кадр", pause: "Остановить перелистывание", play: "Возобновить перелистывание", videoPlay: "Включить видео", videoPause: "Приостановить видео", loading: "Загрузка…", error: "Не удалось загрузить фото.", retry: "Повторить" },
  en: { previous: "Previous slide", next: "Next slide", pause: "Pause slideshow", play: "Resume slideshow", videoPlay: "Play video", videoPause: "Pause video", loading: "Loading…", error: "Could not load the photo.", retry: "Retry" },
  zh: { previous: "上一张", next: "下一张", pause: "暂停轮播", play: "继续轮播", videoPlay: "播放视频", videoPause: "暂停视频", loading: "正在加载…", error: "照片加载失败。", retry: "重试" },
};
const interval = 5500;
const photoTimeout = 12000;
type Slide = { index: number; key: string; external?: boolean };

export function MediaCarousel({ frames, label, language = "ru", autoplay = false, pauseOnHover = true, initialIndex = 0, onSlideChange, hoverIndex, className = "", backgroundVideos, fallback }: {
  frames: ReactNode[];
  label: string;
  language?: Language;
  autoplay?: boolean;
  pauseOnHover?: boolean;
  initialIndex?: number;
  onSlideChange?: (index: number) => void;
  hoverIndex?: number;
  className?: string;
  backgroundVideos?: (string | null)[];
  fallback?: ReactNode;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState<Slide | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [visible, setVisible] = useState<boolean | null>(null);
  const [boot, setBoot] = useState(true);
  const [rotation, setRotation] = useState<"auto" | "stopped" | "requested">("auto");
  const [hovered, setHovered] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [saveData, setSaveData] = useState(false);
  const [clipIssue, setClipIssue] = useState<{ key: string; failed: boolean } | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const candidate = useRef<HTMLDivElement>(null);
  const finger = useRef<{ x: number; y: number } | null>(null);
  const swipedAt = useRef(0);
  const pointerAction = useRef<"requested" | "stopped" | null>(null);
  const copy = labels[language];
  const count = frames.length;
  const target = Math.max(0, Math.min(count - 1, previewing && index === 0 ? hoverIndex ?? index : index));
  const content = frames[target];
  const key = `${target}:${isValidElement(content) ? content.key ?? "" : ""}:${attempt}`;
  const pending = ready?.key !== key;
  const previous = pending && ready && ready.index < count ? ready : null;
  const displayed = previous?.index ?? target;
  const failed = failure === key;
  const clip = backgroundVideos?.[target];
  const issue = clipIssue?.key === key ? clipIssue : null;
  const loadOnRequest = Boolean(previous) || index !== initialIndex || previewing || attempt > 0;
  const waitingForPhoto = loadOnRequest || visible === true;
  const stopped = rotation === "stopped";
  const manualClip = Boolean(clip) && (Boolean(issue) || ((reduced || saveData) && rotation !== "requested"));
  const offerPlay = stopped || manualClip;
  const playing = autoplay && count > 1 && visible === true && !reduced && !stopped &&
    (!hovered || rotation === "requested") && !pending && !failed;

  useLayoutEffect(() => { onSlideChange?.(displayed); }, [displayed, onSlideChange]);

  useLayoutEffect(() => {
    if (!backgroundVideos) return;
    if (root.current?.hasAttribute("data-media-started")) {
      setRotation("requested");
      if (player.current && player.current.readyState >= 2) player.current.dataset.visible = "";
    }
    setBoot(false);
  }, [backgroundVideos]);

  useEffect(() => {
    const layer = candidate.current;
    if (!layer || !pending) return;
    let active = true;
    let decoding = false;
    let settled = false;
    // A video's poster is optional. Its play button can be used without the poster.
    const images = Array.from(layer.querySelectorAll("img")).filter(img => !img.closest(".external-media"));
    if (loadOnRequest) images.forEach(img => { img.loading = "eager"; });
    const current = () => active && !settled && candidate.current === layer;
    const rejected = () => {
      if (!current()) return;
      settled = true;
      setFailure(key);
      if (clip) setReady({ index: target, key });
    };
    const check = (event?: Event) => {
      if (decoding || !current() || images.some(img => !img.complete)) return;
      // В WebKit у отложенного фото complete бывает true ещё до выбора источника из srcset.
      if (event?.type !== "error" && images.some(img => img.loading === "lazy" && !img.currentSrc)) return;
      if (images.some(img => !img.naturalWidth)) { rejected(); return; }
      decoding = true;
      const sources = images.map(img => img.currentSrc);
      void Promise.all(images.map(img => img.decode())).then(() => {
        if (current()) {
          settled = true;
          setFailure(null);
          setReady({ index: target, key, external: Boolean(layer.querySelector(".external-media")) });
        }
      }, () => {
        if (!current()) return;
        decoding = false;
        // A responsive source can change while decoding after a resize or rotation.
        if (images.some((img, i) => img.currentSrc !== sources[i])) check();
        else rejected();
      });
    };
    layer.addEventListener("load", check, true);
    layer.addEventListener("error", check, true);
    const watchdog = images.length && waitingForPhoto ? window.setTimeout(rejected, photoTimeout) : undefined;
    check();
    return () => {
      active = false;
      window.clearTimeout(watchdog);
      layer.removeEventListener("load", check, true);
      layer.removeEventListener("error", check, true);
    };
  }, [key, pending, loadOnRequest, waitingForPhoto, target, clip]);

  useEffect(() => {
    const el = root.current;
    if (!autoplay || !el) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const network = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean; effectiveType?: string } }).connection;
    const changeNetwork = () => setSaveData(Boolean(network?.saveData || ["slow-2g", "2g", "3g"].includes(network?.effectiveType || "")));
    const changeMotion = () => setReduced(motion.matches);
    let intersects = false;
    const changeVisibility = () => setVisible(intersects && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      changeVisibility();
    });
    observer.observe(el);
    changeMotion();
    changeNetwork();
    network?.addEventListener("change", changeNetwork);
    motion.addEventListener("change", changeMotion);
    document.addEventListener("visibilitychange", changeVisibility);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", changeMotion);
      network?.removeEventListener("change", changeNetwork);
      document.removeEventListener("visibilitychange", changeVisibility);
    };
  }, [autoplay]);

  useEffect(() => {
    if (!playing || (clip && !issue?.failed)) return;
    const timer = window.setTimeout(() => setIndex((target + 1) % count), interval);
    return () => window.clearTimeout(timer);
  }, [count, target, playing, clip, issue?.failed]);

  const playClip = useCallback((video: HTMLVideoElement, src: string, slideKey: string) => {
    if (video.getAttribute("src") !== src) video.src = src;
    if (video.paused) void video.play().catch((error: DOMException) => {
      if (player.current === video && video.paused && error.name !== "AbortError")
        setClipIssue({ key: slideKey, failed: error.name !== "NotAllowedError" });
    });
  }, []);
  useEffect(() => {
    const video = player.current;
    if (!video || !clip || visible === null) return;
    if (visible && !offerPlay) playClip(video, clip, key);
    else video.pause();
  }, [visible, offerPlay, key, clip, playClip]);

  const attachPlayer = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    player.current = video;
    return () => { video.pause(); player.current = null; };
  }, []);

  function step(direction: number) {
    const from = previewing && index === 0 ? displayed : target;
    setFailure(null);
    setClipIssue(null);
    setPreviewing(false);
    setIndex((from + direction + count) % count);
  }

  if (!count) return null;
  const request = { index: target, key };
  return (
    <div ref={root} className={"media-carousel " + className} data-carousel role="region" aria-label={label} tabIndex={-1}
      data-media-boot={boot && clip ? "" : undefined} suppressHydrationWarning
      onPointerEnter={event => {
        if (event.pointerType !== "mouse") return;
        if (autoplay && pauseOnHover) {
          setHovered(true);
          if (!clip) setRotation(value => value === "requested" ? "auto" : value);
        }
        if (hoverIndex !== undefined) setPreviewing(true);
      }}
      onPointerLeave={() => {
        if (autoplay && pauseOnHover) setHovered(false);
        if (hoverIndex !== undefined) setPreviewing(false);
      }}
      onFocusCapture={event => {
        if (autoplay && !event.currentTarget.contains(event.relatedTarget)) setRotation("stopped");
      }}
      onTouchStart={event => {
        const el = event.target instanceof Element ? event.target : null;
        const touch = event.touches[0];
        finger.current = event.touches.length === 1 && el?.closest(".media-carousel__frame, .media-carousel__controls")
          && !el.closest("video, iframe, .video-controls, .video-settings, .media-carousel__controls button")
          ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { finger.current = null; }}
      onTouchEnd={event => {
        if (!finger.current || count < 2) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - finger.current.x;
        const dy = touch.clientY - finger.current.y;
        finger.current = null;
        if (Math.abs(dx) >= 38 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          swipedAt.current = Date.now();
          step(dx < 0 ? 1 : -1);
        }
      }}
      onClickCapture={event => {
        if (!(event.target instanceof Element) || !event.target.closest(".media-carousel__frame")) return;
        if (Date.now() - swipedAt.current < 400) event.preventDefault();
        else if (autoplay && event.target.closest(".external-media")) setRotation("stopped");
      }}>
      {(previous ? [previous, request] : [request]).map(slide => {
        const incoming = slide.key === key;
        const hidden = incoming && Boolean(previous);
        // Keep a video's poster while loading a photo, but release the player immediately.
        const poster = !incoming && previous?.external === true;
        return <div key={poster ? "poster-" + slide.key : slide.key} ref={incoming ? candidate : undefined} className="media-carousel__frame"
          data-pending={hidden || undefined} inert={hidden || poster} aria-hidden={hidden || poster || undefined}>
          {frames[slide.index]}
          {incoming && failed && !previous && fallback && <div className="media-carousel__fallback">{fallback}</div>}
          {incoming && clip && <video ref={attachPlayer} className="hero__video" data-src={clip} muted playsInline loop={count === 1} suppressHydrationWarning
            preload="none" aria-hidden="true"
            onPlaying={event => { event.currentTarget.dataset.visible = ""; }}
            onError={event => { delete event.currentTarget.dataset.visible; setClipIssue({ key, failed: true }); }}
            onEnded={() => { if (!stopped && !reduced && count > 1) step(1); else setRotation("stopped"); }} />}
        </div>;
      })}
      {((failed && !clip) || (pending && loadOnRequest)) && (
        <div className="media-carousel__feedback">
          <span role="status">{failed ? copy.error : copy.loading}</span>
          {failed && <button type="button" onClick={() => {
            root.current?.focus({ preventScroll: true });
            setFailure(null);
            setAttempt(value => value + 1);
          }}>{copy.retry}</button>}
        </div>
      )}
      {(count > 1 || clip) && (
        <div className="media-carousel__controls">
          {count > 1 && <><button type="button" className="carousel-arrow" aria-label={copy.previous} onClick={() => step(-1)}>‹</button>
          <div className="carousel-position">
            <span aria-live={playing ? "off" : "polite"}>{displayed + 1} / {count}</span>
            {autoplay && !clip && <span className="carousel-timer" aria-hidden="true"><i key={key} data-playing={playing} /></span>}
          </div>
          <button type="button" className="carousel-arrow" aria-label={copy.next} onClick={() => step(1)}>›</button></>}
          {autoplay && (
            <button type="button" className="carousel-autoplay-toggle" data-video={clip ? "" : undefined}
              data-media-start={clip ? "" : undefined}
              aria-label={clip ? (offerPlay ? copy.videoPlay : copy.videoPause) : stopped ? copy.play : copy.pause}
              onPointerDown={() => { pointerAction.current = offerPlay ? "requested" : "stopped"; }}
              onClick={event => {
                const action = event.detail > 0 ? pointerAction.current : null;
                const next = action ?? (offerPlay ? "requested" : "stopped");
                setRotation(next);
                if (clip && next === "requested" && player.current) {
                  if (issue?.failed) player.current.load();
                  setClipIssue(null);
                  playClip(player.current, clip, key);
                }
                pointerAction.current = null;
              }}>{offerPlay ? "▶" : "Ⅱ"}</button>
          )}
        </div>
      )}
    </div>
  );
}
