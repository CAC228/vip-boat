"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Language } from "@/data/locale";

const labels = {
  ru: { play: "Включить видео", pause: "Поставить видео на паузу" },
  en: { play: "Play preview", pause: "Pause preview" },
  zh: { play: "播放预览", pause: "暂停预览" },
};
type Connection = EventTarget & { saveData?: boolean; effectiveType?: string };

function play(video: HTMLVideoElement | null) {
  // A browser can decline autoplay. The visitor can still use the play button.
  if (video?.paused) void video.play().catch(() => undefined);
}

export function VesselPreview({ url, language }: { url: string; language: Language }) {
  const element = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const motionPreference = useRef<MediaQueryList | null>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"auto" | "play" | "pause">("auto");
  const [automatic, setAutomatic] = useState(false);
  const [view, setView] = useState<"off" | "partial" | "full">("off");
  const copy = labels[language];
  const shouldPlay = view !== "off" && (mode === "play" || (mode === "auto" && automatic && view === "full"));

  useEffect(() => {
    const el = element.current;
    if (!el) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    motionPreference.current = motion;
    const network = (navigator as Navigator & { connection?: Connection }).connection;
    const connectionChanged = () => {
      const constrained = network?.saveData || ["slow-2g", "2g", "3g"].includes(network?.effectiveType ?? "");
      setAutomatic(!motion.matches && !constrained);
    };
    const motionChanged = (event: MediaQueryListEvent) => {
      if (event.matches) {
        player.current?.pause();
        setMode(value => value === "play" ? "pause" : value);
      }
      connectionChanged();
    };
    let ratio = 0;
    const visibilityChanged = () => setView(document.hidden || ratio === 0 ? "off" : ratio >= 0.4 ? "full" : "partial");
    const observer = new IntersectionObserver(([entry]) => {
      ratio = entry.isIntersecting ? entry.intersectionRatio : 0;
      visibilityChanged();
    }, { threshold: [0, 0.4] });
    observer.observe(el);
    connectionChanged();
    motion.addEventListener("change", motionChanged);
    network?.addEventListener?.("change", connectionChanged);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      motionPreference.current = null;
      observer.disconnect();
      motion.removeEventListener("change", motionChanged);
      network?.removeEventListener?.("change", connectionChanged);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [failed]);

  useEffect(() => {
    if (!shouldPlay) { player.current?.pause(); return; }
    if (started) { play(player.current); return; }

    const cover = element.current?.parentElement?.querySelector("img");
    let active = true;
    let cancelStart: (() => void) | undefined;
    void (cover?.decode().catch(() => undefined) ?? Promise.resolve()).then(() => {
      if (!active) return;
      const start = () => { if (active) setStarted(true); };
      if (typeof window.requestIdleCallback === "function") {
        const handle = window.requestIdleCallback(start, { timeout: 1500 });
        cancelStart = () => window.cancelIdleCallback(handle);
      } else {
        const handle = window.setTimeout(start, 150);
        cancelStart = () => window.clearTimeout(handle);
      }
    });
    return () => { active = false; cancelStart?.(); };
  }, [shouldPlay, started]);

  function toggle() {
    if (player.current && !player.current.paused) {
      setMode("pause");
      player.current.pause();
    } else {
      // Keep the first manual play inside the user gesture on iOS.
      flushSync(() => { setMode("play"); setStarted(true); });
      play(player.current);
    }
  }

  function pauseIfMotionReduced(video: HTMLVideoElement) {
    if (mode === "auto" && motionPreference.current?.matches && !video.paused) video.pause();
  }

  if (failed) return null;
  return (
    <>
      <div ref={element} className="vessel-preview z-1 pointer-events-none" data-ready={hasFrame && (automatic || mode !== "auto")}>
        {started && <video ref={player} src={url} muted loop playsInline preload="none" aria-hidden="true"
          onPlaying={event => {
            pauseIfMotionReduced(event.currentTarget);
            setHasFrame(true);
            setPlaying(!event.currentTarget.paused);
          }}
          onTimeUpdate={event => pauseIfMotionReduced(event.currentTarget)}
          onPause={() => setPlaying(false)} onError={() => setFailed(true)} />}
      </div>
      <button type="button" className="vessel-preview__toggle pointer-events-auto absolute z-4 size-11 top-[11px] left-[11px] grid place-items-center p-0 border border-[#ffffff85] text-white bg-[#10232bdb]" data-playing={playing} onClick={toggle}
        aria-label={playing ? copy.pause : copy.play}><span aria-hidden="true" /></button>
    </>
  );
}
