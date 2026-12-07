"use client";

import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { previous: "Предыдущий кадр", next: "Следующий кадр", pause: "Остановить перелистывание", play: "Возобновить перелистывание", loading: "Загрузка…", error: "Не удалось загрузить фото.", retry: "Повторить" },
  en: { previous: "Previous slide", next: "Next slide", pause: "Pause slideshow", play: "Resume slideshow", loading: "Loading…", error: "Could not load the photo.", retry: "Retry" },
  zh: { previous: "上一张", next: "下一张", pause: "暂停轮播", play: "继续轮播", loading: "正在加载…", error: "照片加载失败。", retry: "重试" },
};
const interval = 5500;
type Slide = { index: number; key: string; external?: boolean };

export function MediaCarousel({ frames, label, language = "ru", autoplay = false, initialIndex = 0, hoverIndex, className = "" }: {
  frames: ReactNode[];
  label: string;
  language?: Language;
  autoplay?: boolean;
  initialIndex?: number;
  hoverIndex?: number;
  className?: string;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState<Slide | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [rotation, setRotation] = useState<"auto" | "stopped" | "requested">("auto");
  const [hovered, setHovered] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [reduced, setReduced] = useState(true);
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
  const loadOnRequest = Boolean(previous) || index !== initialIndex || previewing || attempt > 0;
  const stopped = rotation === "stopped";
  const playing = autoplay && count > 1 && visible && !reduced && !stopped &&
    (!hovered || rotation === "requested") && !pending && !failed;

  useEffect(() => {
    const layer = candidate.current;
    if (!layer || !pending) return;
    let active = true;
    let decoding = false;
    // A video's poster is optional. Its play button can be used without the poster.
    const images = Array.from(layer.querySelectorAll("img")).filter(img => !img.closest(".external-media"));
    if (loadOnRequest) images.forEach(img => { img.loading = "eager"; });
    const current = () => active && candidate.current === layer;
    const rejected = () => { if (current()) setFailure(key); };
    const check = () => {
      if (decoding || !current() || images.some(img => !img.complete)) return;
      if (images.some(img => !img.naturalWidth)) { rejected(); return; }
      decoding = true;
      const sources = images.map(img => img.currentSrc);
      void Promise.all(images.map(img => img.decode())).then(() => {
        if (current()) {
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
    check();
    return () => {
      active = false;
      layer.removeEventListener("load", check, true);
      layer.removeEventListener("error", check, true);
    };
  }, [key, pending, loadOnRequest, target]);

  useEffect(() => {
    const el = root.current;
    if (!autoplay || !el) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const changeMotion = () => setReduced(motion.matches);
    let intersects = false;
    const changeVisibility = () => setVisible(intersects && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      changeVisibility();
    });
    observer.observe(el);
    changeMotion();
    motion.addEventListener("change", changeMotion);
    document.addEventListener("visibilitychange", changeVisibility);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", changeMotion);
      document.removeEventListener("visibilitychange", changeVisibility);
    };
  }, [autoplay]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setIndex((target + 1) % count), interval);
    return () => window.clearTimeout(timer);
  }, [count, target, playing]);

  function step(direction: number) {
    const from = previewing && index === 0 ? displayed : target;
    setFailure(null);
    setPreviewing(false);
    setIndex((from + direction + count) % count);
  }

  if (!count) return null;
  const request = { index: target, key };
  return (
    <div ref={root} className={"media-carousel " + className} data-carousel role="region" aria-label={label} tabIndex={-1}
      onPointerEnter={event => {
        if (event.pointerType !== "mouse") return;
        if (autoplay) {
          setHovered(true);
          setRotation(value => value === "requested" ? "auto" : value);
        }
        if (hoverIndex !== undefined) setPreviewing(true);
      }}
      onPointerLeave={() => {
        if (autoplay) setHovered(false);
        if (hoverIndex !== undefined) setPreviewing(false);
      }}
      onFocusCapture={event => {
        if (autoplay && !event.currentTarget.contains(event.relatedTarget)) setRotation("stopped");
      }}
      onTouchStart={event => {
        const el = event.target instanceof Element ? event.target : null;
        const touch = event.touches[0];
        finger.current = event.touches.length === 1 && el?.closest(".media-carousel__frame") && !el.closest("video, iframe, .video-controls, .video-settings")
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
        </div>;
      })}
      {(failed || (pending && loadOnRequest)) && (
        <div className="media-carousel__feedback">
          <span role="status">{failed ? copy.error : copy.loading}</span>
          {failed && <button type="button" onClick={() => {
            root.current?.focus({ preventScroll: true });
            setFailure(null);
            setAttempt(value => value + 1);
          }}>{copy.retry}</button>}
        </div>
      )}
      {count > 1 && (
        <div className="media-carousel__controls">
          <button type="button" className="carousel-arrow" aria-label={copy.previous} onClick={() => step(-1)}>‹</button>
          <div className="carousel-position">
            <span aria-live={playing ? "off" : "polite"}>{displayed + 1} / {count}</span>
            {autoplay && <span className="carousel-timer" aria-hidden="true"><i key={key} data-playing={playing} /></span>}
          </div>
          <button type="button" className="carousel-arrow" aria-label={copy.next} onClick={() => step(1)}>›</button>
          {autoplay && (
            <button type="button" className="carousel-arrow carousel-autoplay-toggle" aria-label={stopped ? copy.play : copy.pause}
              onPointerDown={() => { pointerAction.current = stopped ? "requested" : "stopped"; }}
              onClick={event => {
                const action = event.detail > 0 ? pointerAction.current : null;
                setRotation(action ?? (stopped ? "requested" : "stopped"));
                pointerAction.current = null;
              }}>{stopped ? "▶" : "Ⅱ"}</button>
          )}
        </div>
      )}
    </div>
  );
}
