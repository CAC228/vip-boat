"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Language } from "@/data/locale";

const labels = {
  ru: { pause: "Пауза", play: "Воспроизвести", seek: "Перемотка", mute: "Выключить звук", unmute: "Включить звук", settings: "Настройки видео", speed: "Скорость", expand: "На весь экран", open: "Открыть видео отдельно" },
  en: { pause: "Pause", play: "Play", seek: "Seek", mute: "Mute", unmute: "Unmute", settings: "Video settings", speed: "Playback speed", expand: "Full screen", open: "Open video separately" },
  zh: { pause: "暂停", play: "播放", seek: "播放进度", mute: "静音", unmute: "取消静音", settings: "视频设置", speed: "播放速度", expand: "全屏", open: "单独打开视频" },
};
const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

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
  settings: <><path d="m10 3-.5 2-1.8 1-2-.5-2 3.5 1.5 1.5v3L3.7 15l2 3.5 2-.5 1.8 1 .5 2h4l.5-2 1.8-1 2 .5 2-3.5-1.5-1.5v-3L20.3 9l-2-3.5-2 .5-1.8-1-.5-2z" /><circle cx="12" cy="12" r="3" /></>,
  expand: <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />,
  open: <path d="M14 4h6v6m0-6L10 14m-1-8H5v14h14v-5" />,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

export function InlineVideo({ player, src, standby = false, title, language, onReady, onError }: {
  player: RefObject<HTMLVideoElement | null>; src: string; standby?: boolean; title: string; language: Language; onReady: () => void; onError: () => void;
}) {
  const [narrow, setNarrow] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [paused, setPaused] = useState(true);
  const [soundInSettings, setSoundInSettings] = useState(false);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [visible, setVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const settingsId = useId();
  const controls = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queuedSeek = useRef<number | null>(null);
  const speedTransition = useRef<{ until: number; paused: boolean } | null>(null);
  const compact = narrow && !fullscreen;
  const copy = labels[language];
  const separateUrl = position >= 1 && !src.includes("#") ? src + "#t=" + Math.floor(position) : src;
  useLayoutEffect(() => { speedTransition.current = null; }, [compact, src]);

  useLayoutEffect(() => {
    const video = player.current;
    if (!standby && video && video.getAttribute("src") !== src) video.src = src;
  }, [player, src, standby]);

  const showControls = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(true);
    if (player.current && !player.current.paused) timer.current = setTimeout(() => setVisible(false), 3500);
  }, [player]);

  useEffect(() => {
    if (!compact || settingsOpen) return;
    showControls();
    return () => clearTimeout(timer.current);
  }, [compact, paused, settingsOpen, showControls]);

  useEffect(() => {
    if (!settingsOpen) return;
    if (!compact) { setSettingsOpen(false); return; }
    function dismissOutside(event: Event) {
      const target = event.target;
      if (target instanceof Node && !panel.current?.contains(target) && !gear.current?.contains(target)) setSettingsOpen(false);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setSettingsOpen(false);
      gear.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape, true);
    };
  }, [compact, settingsOpen]);

  useLayoutEffect(() => {
    const video: VideoElement | null = player.current;
    if (!video || typeof ResizeObserver === "undefined") return;
    setPaused(video.paused);
    setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    setMuted(video.muted || video.volume === 0);
    setSpeed(video.playbackRate);
    setCanExpand(document.fullscreenEnabled || Boolean(video.webkitSupportsFullscreen && video.webkitEnterFullscreen));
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

  useLayoutEffect(() => {
    const bar = controls.current;
    if (!bar) return;
    // Оставляем место под время и перемотку, учитывая отступ от плавающих кнопок.
    const arrange = () => setSoundInSettings(canExpand && bar.clientWidth < 264);
    arrange();
    const observer = new ResizeObserver(arrange);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [compact, canExpand]);

  function togglePlayback() {
    const video = player.current;
    if (!video) return;
    if (!video.paused) {
      if (speedTransition.current) speedTransition.current.paused = true;
      video.pause();
      return;
    }
    speedTransition.current = null;
    void video.play().catch((error: DOMException) => {
      if (player.current === video && error.name !== "NotAllowedError" && error.name !== "AbortError") onError();
    });
  }

  function syncPlayback() {
    const video = player.current;
    const transition = speedTransition.current;
    if (video && !video.paused && transition?.paused && performance.now() < transition.until) video.pause();
    setPaused(video?.paused ?? true);
  }

  function seek(seconds: number) {
    const video = player.current;
    if (!video) return;
    setPosition(seconds);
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

  function changeSpeed(rate: number) {
    const video = player.current;
    if (!video) return;
    speedTransition.current = { until: performance.now() + 1000, paused: video.paused };
    video.playbackRate = rate;
    setSpeed(video.playbackRate);
  }

  async function expand() {
    const video = player.current as VideoElement | null;
    if (!video) return;
    try {
      if (document.fullscreenEnabled) await video.requestFullscreen();
      else video.webkitEnterFullscreen?.();
    } catch { setCanExpand(false); }
  }

  const sound = <button type="button" aria-label={muted ? copy.unmute : copy.mute} onClick={toggleSound}>
    <Icon name={muted ? "muted" : "sound"} />{soundInSettings && (muted ? copy.unmute : copy.mute)}
  </button>;

  return <>
    <video ref={player} data-src={src} suppressHydrationWarning aria-label={title} controls={!compact} playsInline preload="none"
      onLoadedData={onReady} onPlay={syncPlayback} onPlaying={() => { onReady(); syncPlayback(); }}
      onPause={syncPlayback} onEnded={syncPlayback} onError={onError}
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
      onRateChange={event => setSpeed(event.currentTarget.playbackRate)}
      onClick={compact ? showControls : undefined} onPointerMove={compact ? event => { if (event.pointerType === "mouse") showControls(); } : undefined} />
    {compact && <div ref={controls} className="video-controls absolute z-2 flex items-center gap-1 px-0.5 rounded-md text-white" data-hidden={!visible && !paused && !settingsOpen || undefined}
      onPointerDown={() => clearTimeout(timer.current)} onPointerUp={showControls} onPointerCancel={showControls} onFocus={showControls}>
      <button type="button" aria-label={paused ? copy.play : copy.pause} onClick={togglePlayback}><Icon name={paused ? "play" : "pause"} /></button>
      <label className="video-controls__seek relative flex-1 min-w-0 h-11">
        <span aria-hidden="true">{clock(position)}{duration > 0 && <> / {clock(duration)}</>}</span>
        <input type="range" min="0" max={duration} step="1" value={Math.round(position)} disabled={!duration}
          aria-label={copy.seek} aria-valuetext={clock(position) + " / " + clock(duration)}
          style={{ "--played": (duration ? position / duration * 100 : 0) + "%" } as CSSProperties}
          onChange={event => seek(event.currentTarget.valueAsNumber)} />
      </label>
      {!soundInSettings && sound}
      {canExpand && <button type="button" aria-label={copy.expand} title={copy.expand} onClick={expand}><Icon name="expand" /></button>}
      <button ref={gear} type="button" aria-label={copy.settings} title={copy.settings} aria-expanded={settingsOpen}
        aria-controls={settingsOpen ? settingsId : undefined} onClick={() => setSettingsOpen(open => !open)}><Icon name="settings" /></button>
    </div>}
    {compact && settingsOpen && <div ref={panel} id={settingsId} className="video-settings absolute z-3 right-2 bottom-14 overflow-auto overscroll-contain px-2.5 border border-[#536a70] bg-[#10262c] text-white" role="group" aria-label={copy.settings}>
      <label>
        {copy.speed}
        <select value={speed} onChange={event => changeSpeed(Number(event.currentTarget.value))}>
          {(speeds.includes(speed) ? speeds : [...speeds, speed].sort((a, b) => a - b)).map(rate =>
            <option key={rate} value={rate}>{rate.toLocaleString(language)}×</option>)}
        </select>
      </label>
      {soundInSettings && sound}
      {!canExpand && <a href={separateUrl} target="_blank" rel="noopener" onClick={() => { player.current?.pause(); setSettingsOpen(false); }}><Icon name="open" />{copy.open}</a>}
    </div>}
  </>;
}
