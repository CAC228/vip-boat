"use client";

import { useEffect, useRef, useState } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { play: "Включить видео", pause: "Поставить видео на паузу" },
  en: { play: "Play preview", pause: "Pause preview" },
  zh: { play: "播放预览", pause: "暂停预览" },
};

export function VesselPreview({ url, language }: { url: string; language: Language }) {
  const element = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = labels[language];

  useEffect(() => {
    const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const slowNetwork = ["slow-2g", "2g", "3g"].includes(network?.effectiveType ?? "");
    if (!element.current || matchMedia("(prefers-reduced-motion: reduce)").matches || network?.saveData || slowNetwork) return;
    const cover = element.current.parentElement?.querySelector("img");
    let active = true;
    let visible = false;
    let cancelStart: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.4;
      cancelStart?.();
      if (!visible) return;
      const painted = cover?.decode().catch(() => undefined) ?? Promise.resolve();
      void painted.then(() => {
        if (!active || !visible) return;
        cancelStart?.();
        const start = () => {
          observer.disconnect();
          setStarted(true);
        };
        if (typeof window.requestIdleCallback === "function") {
          const handle = window.requestIdleCallback(start, { timeout: 1500 });
          cancelStart = () => window.cancelIdleCallback(handle);
        } else {
          const handle = window.setTimeout(start, 150);
          cancelStart = () => window.clearTimeout(handle);
        }
      });
    }, { threshold: 0.4 });
    observer.observe(element.current);
    return () => {
      active = false;
      observer.disconnect();
      cancelStart?.();
    };
  }, []);

  function toggle() {
    if (!started) {
      setStarted(true);
    } else if (player.current?.paused) {
      void player.current.play().catch(() => undefined);
    } else {
      player.current?.pause();
    }
  }

  if (failed) return null;
  return (
    <>
      <div ref={element} className="vessel-preview" data-ready={hasFrame}>
        {started && <video ref={player} src={url} muted loop playsInline autoPlay preload="none" aria-hidden="true"
          onPlaying={() => { setHasFrame(true); setPlaying(true); }}
          onPause={() => setPlaying(false)} onError={() => setFailed(true)} />}
      </div>
      <button type="button" className="vessel-preview__toggle" data-playing={playing} onClick={toggle}
        aria-label={playing ? copy.pause : copy.play}><span aria-hidden="true" /></button>
    </>
  );
}
