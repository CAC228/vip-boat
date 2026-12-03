"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { previous: "Предыдущий кадр", next: "Следующий кадр", pause: "Остановить перелистывание", play: "Возобновить перелистывание", loading: "Загрузка…" },
  en: { previous: "Previous slide", next: "Next slide", pause: "Pause slideshow", play: "Resume slideshow", loading: "Loading…" },
  zh: { previous: "上一张", next: "下一张", pause: "暂停轮播", play: "继续轮播", loading: "正在加载…" },
};
const interval = 5500;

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
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const finger = useRef<{ x: number; y: number } | null>(null);
  const swipedAt = useRef(0);
  const copy = labels[language];
  const count = frames.length;
  const displayed = previewing && index === 0 && hoverIndex !== undefined ? hoverIndex : index;
  const playing = autoplay && count > 1 && visible && !reduced && !paused && !focused && !hovered && !waiting;

  useEffect(() => {
    if (!autoplay || !root.current) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const changeMotion = () => setReduced(motion.matches);
    const changeVisibility = () => {
      if (document.hidden) setVisible(false);
      else if (root.current) {
        observer.unobserve(root.current);
        observer.observe(root.current);
      }
    };
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && !document.hidden));
    observer.observe(root.current);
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
    const timer = window.setTimeout(() => {
      setWaiting(true);
      setIndex(value => (value + 1) % count);
    }, interval);
    return () => window.clearTimeout(timer);
  }, [count, index, playing]);

  useEffect(() => {
    if (!waiting) return;
    const image = frame.current?.querySelector("img");
    if (!image || image.complete) {
      const frameId = requestAnimationFrame(() => setWaiting(false));
      return () => cancelAnimationFrame(frameId);
    }
  }, [index, waiting]);

  function step(direction: number) {
    setPreviewing(false);
    setWaiting(true);
    setIndex((displayed + direction + count) % count);
  }

  return (
    <div ref={root} className={"media-carousel " + className} data-carousel role="region" aria-label={label}
      onPointerEnter={event => { if (hoverIndex !== undefined && event.pointerType === "mouse") setPreviewing(true); }}
      onPointerLeave={() => { if (hoverIndex !== undefined) setPreviewing(false); }}
      onFocusCapture={() => setFocused(true)} onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <div className="media-carousel__frame" key={displayed} ref={frame} onLoadCapture={() => setWaiting(false)} onErrorCapture={() => setWaiting(false)}
        onTouchStart={event => {
          const touch = event.touches[0];
          const onPlayer = event.target instanceof Element && event.target.closest("video[controls], iframe");
          finger.current = event.touches.length === 1 && !onPlayer ? { x: touch.clientX, y: touch.clientY } : null;
        }} onTouchCancel={() => { finger.current = null; }} onTouchEnd={event => {
          if (!finger.current || count < 2) return;
          const touch = event.changedTouches[0];
          const dx = touch.clientX - finger.current.x;
          const dy = touch.clientY - finger.current.y;
          finger.current = null;
          if (Math.abs(dx) >= 38 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            swipedAt.current = Date.now();
            step(dx < 0 ? 1 : -1);
          }
        }} onClickCapture={event => {
          if (Date.now() - swipedAt.current < 400) event.preventDefault();
          else if (autoplay && event.target instanceof Element && event.target.closest(".external-media")) setPaused(true);
        }}>
        {frames[displayed]}
      </div>
      {waiting && <span className="media-carousel__loading" role="status">{copy.loading}</span>}
      {count > 1 && (
        <div className="media-carousel__controls" onPointerEnter={event => {
          if (event.pointerType === "mouse") setHovered(true);
        }} onPointerLeave={() => setHovered(false)}>
          <button type="button" className="carousel-arrow" aria-label={copy.previous} onClick={() => step(-1)}>‹</button>
          <div className="carousel-position">
            <span aria-live={playing ? "off" : "polite"}>{displayed + 1} / {count}</span>
            {autoplay && <span className="carousel-timer" aria-hidden="true"><i key={index} data-playing={playing} /></span>}
          </div>
          <button type="button" className="carousel-arrow" aria-label={copy.next} onClick={() => step(1)}>›</button>
          {autoplay && (
            <button type="button" className="carousel-arrow carousel-autoplay-toggle" aria-label={paused ? copy.play : copy.pause}
              onClick={() => setPaused(value => !value)}>{paused ? "▶" : "Ⅱ"}</button>
          )}
        </div>
      )}
    </div>
  );
}
