"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { pause: "Пауза", play: "Воспроизвести", seek: "Перемотка", mute: "Выключить звук", unmute: "Включить звук", expand: "На весь экран", open: "Открыть видео отдельно" },
  en: { pause: "Pause", play: "Play", seek: "Seek", mute: "Mute", unmute: "Unmute", expand: "Full screen", open: "Open video separately" },
  zh: { pause: "暂停", play: "播放", seek: "播放进度", mute: "静音", unmute: "取消静音", expand: "全屏", open: "单独打开视频" },
};

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

type VideoElement = HTMLVideoElement & {
  webkitSupportsFullscreen?: boolean;
  webkitEnterFullscreen?: () => void;
};

const icons = {
  play: <path d="m8 5 11 7-11 7z" fill="currentColor" />,
  pause: <path d="M8.5 5v14m7-14v14" strokeWidth="3.5" />,
  sound: <><path d="M3 9h4l5-4v14l-5-4H3z" /><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></>,
  muted: <><path d="M3 9h4l5-4v14l-5-4H3z" /><path d="m16 9 6 6m0-6-6 6" /></>,
  expand: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />,
  open: <path d="M14 4h6v6m0-6L10 14m-1-8H5v14h14v-5" />,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

export function InlineVideo({ player, src, title, language, onReady, onError }: {
  player: RefObject<HTMLVideoElement | null>; src: string; title: string; language: Language; onReady: () => void; onError: () => void;
}) {
  const [narrow, setNarrow] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [visible, setVisible] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queuedSeek = useRef<number | null>(null);
  const compact = narrow && !fullscreen;
  const copy = labels[language];
  const separateUrl = position >= 1 && !src.includes("#") ? src + "#t=" + Math.floor(position) : src;

  const showControls = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(true);
    if (player.current && !player.current.paused) timer.current = setTimeout(() => setVisible(false), 3500);
  }, [player]);

  useEffect(() => {
    if (!compact) return;
    showControls();
    return () => clearTimeout(timer.current);
  }, [compact, paused, showControls]);

  useLayoutEffect(() => {
    const video = player.current;
    if (!video || typeof ResizeObserver === "undefined") return;
    const sizeChanged = () => {
      setNarrow(video.clientWidth > 0 && video.clientWidth < 480);
      setPosition(video.currentTime);
    };
    sizeChanged();
    const observer = new ResizeObserver(sizeChanged);
    observer.observe(video);
    const fullChanged = () => setFullscreen(document.fullscreenElement === video);
    const entered = () => setFullscreen(true);
    const exited = () => setFullscreen(false);
    document.addEventListener("fullscreenchange", fullChanged);
    video.addEventListener("webkitbeginfullscreen", entered);
    video.addEventListener("webkitendfullscreen", exited);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", fullChanged);
      video.removeEventListener("webkitbeginfullscreen", entered);
      video.removeEventListener("webkitendfullscreen", exited);
    };
  }, [player]);

  function togglePlayback() {
    const video = player.current;
    if (!video) return;
    if (!video.paused) { video.pause(); return; }
    void video.play().catch((error: DOMException) => {
      if (player.current === video && error.name !== "NotAllowedError" && error.name !== "AbortError") onError();
    });
  }

  function seek(seconds: number) {
    const video = player.current;
    if (!video) return;
    setPosition(seconds);
    // WebKit can finish an older seek over a newer one. Apply the last input after seeked.
    if (video.seeking) queuedSeek.current = seconds;
    else video.currentTime = seconds;
  }

  function finishSeek() {
    const next = queuedSeek.current;
    queuedSeek.current = null;
    if (next !== null) seek(next);
  }

  function toggleSound() {
    const video = player.current;
    if (!video) return;
    if (muted && video.volume === 0) video.volume = 1;
    video.muted = !muted;
  }

  async function expand() {
    const video = player.current as VideoElement | null;
    if (!video) return;
    try {
      if (document.fullscreenEnabled) await video.requestFullscreen();
      else video.webkitEnterFullscreen?.();
    } catch { setCanExpand(false); }
  }

  return <>
    <video ref={player} src={src} aria-label={title} controls={!compact} playsInline preload="none"
      onLoadedData={onReady} onPlaying={() => { onReady(); setPaused(false); }}
      onPause={() => setPaused(true)} onError={onError}
      onLoadedMetadata={event => {
        const video: VideoElement = event.currentTarget;
        setCanExpand(document.fullscreenEnabled || Boolean(video.webkitSupportsFullscreen && video.webkitEnterFullscreen));
      }}
      onDurationChange={event => { const length = event.currentTarget.duration; setDuration(Number.isFinite(length) ? length : 0); }}
      onSeeked={finishSeek}
      onTimeUpdate={compact ? event => {
        if (!event.currentTarget.seeking && queuedSeek.current === null) setPosition(event.currentTarget.currentTime);
      } : undefined}
      onVolumeChange={event => setMuted(event.currentTarget.muted || event.currentTarget.volume === 0)}
      onClick={compact ? showControls : undefined} onPointerMove={compact ? event => { if (event.pointerType === "mouse") showControls(); } : undefined} />
    {compact && <div className="video-controls" data-hidden={!visible && !paused || undefined}
      onPointerDown={() => clearTimeout(timer.current)} onPointerUp={showControls} onPointerCancel={showControls} onFocus={showControls}>
      <button type="button" aria-label={paused ? copy.play : copy.pause} onClick={togglePlayback}><Icon name={paused ? "play" : "pause"} /></button>
      <label className="video-controls__seek">
        <span aria-hidden="true">{clock(position)}{duration > 0 && <> / {clock(duration)}</>}</span>
        <input type="range" min="0" max={duration} step="1" value={Math.round(position)} disabled={!duration}
          aria-label={copy.seek} aria-valuetext={clock(position) + " / " + clock(duration)}
          style={{ "--played": (duration ? position / duration * 100 : 0) + "%" } as CSSProperties}
          onChange={event => seek(event.currentTarget.valueAsNumber)} />
      </label>
      <button type="button" aria-label={muted ? copy.unmute : copy.mute} onClick={toggleSound}><Icon name={muted ? "muted" : "sound"} /></button>
      {canExpand ? <button type="button" aria-label={copy.expand} onClick={expand}><Icon name="expand" /></button> :
        <a href={separateUrl} target="_blank" rel="noopener" aria-label={copy.open} onClick={() => player.current?.pause()}><Icon name="open" /></a>}
    </div>}
  </>;
}
