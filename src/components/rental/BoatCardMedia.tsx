"use client";

import { DialogClose } from "@/components/DialogControls";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Language } from "@/data/locale";
import { ExternalMedia, type ExternalMediaHandle } from "../ExternalMedia";
import { MediaCarousel } from "../MediaCarousel";
import { Photo } from "../Photo";
import { RetryablePhoto } from "../PhotoRecovery";

const compactQuery = "(width < 768px), (hover: none) and (pointer: coarse)";
const readViewport = () => matchMedia(compactQuery).matches;
const serverViewport = () => null;
function subscribeViewport(change: () => void) {
  const query = matchMedia(compactQuery);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

const labels = {
  ru: { photo: "Фото", photos: "Фотографии", all: "Открыть все фотографии", video: "Видео", play: "Смотреть видео", interior: "Интерьер", onBoard: "На борту" },
  en: { photo: "Photo", photos: "Photos", all: "Open all photos", video: "Video", play: "Play video", interior: "Interior", onBoard: "On board" },
  zh: { photo: "照片", photos: "照片", all: "查看全部照片", video: "视频", play: "播放视频", interior: "内部", onBoard: "船上" },
};

type CardMedia = { name: string; label: string; language: Language; photos: ReactNode[]; video?: string };

function alignPhoto(track: HTMLDivElement, index: number) {
  const slide = track.children.item(index);
  if (slide instanceof HTMLElement) track.scrollLeft = slide.offsetLeft;
}

function CardCover({ cover, photo, caption }: { cover: ReactNode; photo: ReactNode; caption: string }) {
  const [preview, setPreview] = useState<"idle" | "loading" | "ready">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function reset() {
    window.clearTimeout(timer.current);
    setPreview("idle");
  }

  return <div className="card-cover relative h-full" onPointerEnter={event => {
    if (event.pointerType !== "mouse" || event.buttons) return;
    timer.current = window.setTimeout(() => setPreview("loading"), 250);
  }} onPointerLeave={reset} onPointerCancel={reset}>
    {cover}
    {preview !== "idle" && <div className="card-cover__interior absolute inset-0 pointer-events-none opacity-0" aria-hidden="true" data-ready={preview === "ready" || undefined}
      onLoadCapture={() => setPreview("ready")} onErrorCapture={reset}>
      {photo}
      <span>{caption}</span>
    </div>}
  </div>;
}

export function BoatCardMedia({ href, preview, assets, priority, name, label, language, video }:
  Omit<CardMedia, "photos"> & { href: string; preview?: { index: number; kind: "interior" | "onBoard" }; assets: string[]; priority: boolean }) {
  const compact = useSyncExternalStore<boolean | null>(subscribeViewport, readViewport, serverViewport);
  const photos = assets.map((asset, i) => <Photo key={asset} src={asset} label={name}
    sizes="auto, (width < 768px) 92vw, 36vw" priority={priority && i === 0} />);
  const slides = photos.map((photo, i) => <Link key={i} className="block h-full" href={href}
    aria-label={name} prefetch={false} tabIndex={-1}>
    {i === 0 && compact !== true && preview
      ? <CardCover cover={photo} photo={photos[preview.index]} caption={labels[language][preview.kind]} />
      : photo}
  </Link>);
  const desktopFrames = video ? [...slides, <ExternalMedia key="video" src={video} title={name} language={language} />] : slides;

  return <>
    {compact !== true && <MediaCarousel frames={desktopFrames} label={label}
      language={language} className="card__carousel" showLoading={false} />}
    {compact !== false && <MobileCardMedia {...{ name, label, language, photos, video, slides }} showTrack={compact === true} />}
  </>;
}

function MobileCardMedia({ name, label, language, photos, video, slides, showTrack }: CardMedia & {
  slides: ReactNode[]; showTrack: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<ExternalMediaHandle>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);
  const selectedPhoto = useRef(0);
  const trackWidth = useRef(0);
  const [browsing, setBrowsing] = useState(false);
  const [panel, setPanel] = useState<"photos" | "video" | null>(null);
  const copy = labels[language];
  const count = photos.length;
  const current = Math.max(0, Math.min(index, count - 1));

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const resize = () => {
      const width = el.getBoundingClientRect().width;
      if (!width || width === trackWidth.current) return;
      trackWidth.current = width;
      alignPhoto(el, selectedPhoto.current);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [showTrack]);

  function open(kind: "photos" | "video", button: HTMLButtonElement) {
    opener.current = button;
    flushSync(() => setPanel(kind));
    dialog.current?.showModal();
    if (kind === "video") player.current?.play();
    const item = list.current?.children.item(current);
    if (list.current && item instanceof HTMLElement) list.current.scrollTop = item.offsetTop;
  }

  function selectPhoto(next: number) {
    selectedPhoto.current = next;
    setIndex(next);
    if (track.current) alignPhoto(track.current, next);
    dialog.current?.close();
  }

  return <>
    {showTrack && count > 0 && <div className="card-photo-track absolute inset-0 flex scrollbar-none" role="region" aria-label={label} ref={track}
      onPointerDown={() => setBrowsing(true)} onScroll={event => {
        const el = event.currentTarget;
        const width = el.getBoundingClientRect().width;
        if (panel || !width || width !== trackWidth.current) return;
        selectedPhoto.current = Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / width)));
        setIndex(selectedPhoto.current);
        setBrowsing(true);
      }}>
      {slides.map((slide, i) => <div key={i} className="card-photo-slide min-w-0 snap-start snap-always" aria-hidden={i !== current}>
        {(i === current || (browsing && Math.abs(i - current) === 1)) &&
          <RetryablePhoto language={language} active={i === current && !panel}>{slide}</RetryablePhoto>}
      </div>)}
    </div>}
    {count > 0 && <button className="card-media-action card-media-action--photos" type="button" aria-haspopup="dialog"
      aria-label={copy.all + " · " + name + " · " + (current + 1) + "/" + count}
      onClick={event => open("photos", event.currentTarget)}><span>{copy.photo} {current + 1}/{count}</span></button>}
    {video && <button className="card-media-action card-media-action--video" type="button" aria-haspopup="dialog"
      aria-label={copy.play + " · " + name} onClick={event => open("video", event.currentTarget)}>
      <span><i aria-hidden="true" />{copy.video}</span>
    </button>}
    {panel && <dialog ref={dialog} className="card-media-dialog max-w-full m-auto p-0 overflow-hidden overscroll-contain bg-paper text-ink" data-panel={panel}
      aria-label={copy[panel] + " · " + name} onClose={() => {
        if (track.current) alignPhoto(track.current, selectedPhoto.current);
        setPanel(null);
        opener.current?.focus({ preventScroll: true });
      }}>
      <header className="card-media-dialog__header flex flex-none items-center justify-between gap-2 py-[5px] pl-4 pr-2.5 border-b border-b-rule">
        <h2>{copy[panel]} · {name}</h2>
        <DialogClose variant="gallery" language={language} onClose={() => dialog.current?.close()} />
      </header>
      {panel === "photos" ? <ul ref={list} className="card-media-dialog__photos relative grid gap-3 min-h-0 m-0 p-2 overflow-y-auto overscroll-contain list-none">
        {photos.map((photo, i) => <li key={i}><RetryablePhoto language={language}>
          <button type="button" className="card-media-dialog__select" aria-label={copy.photo + " " + (i + 1) + "/" + count}
            aria-current={i === current ? "true" : undefined} onClick={() => selectPhoto(i)}>
            {photo}<span>{copy.photo} {i + 1}/{count}</span>
          </button>
        </RetryablePhoto></li>)}
      </ul> : video && <div className="card-media-dialog__player relative w-full min-h-0 aspect-video bg-[#172e35]">
        <ExternalMedia ref={player} src={video} title={name} language={language} />
      </div>}
    </dialog>}
  </>;
}
