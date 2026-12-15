"use client";

import { DialogClose } from "@/components/DialogControls";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "@/data/locale";
import { MediaCarousel } from "../MediaCarousel";
import { RetryablePhoto } from "../PhotoRecovery";

type PhotoArea = "exterior" | "interior";
type Group = "all" | PhotoArea;
export type VesselGalleryPhoto = { asset: string; areas: PhotoArea[]; frame: ReactNode; interiorRank?: number };
type GalleryTile = { asset: string; area: PhotoArea; image: ReactNode };
type Selection = { group: Group; index: number };

const copy = {
  ru: { title: "Фотографии судна", action: "Открыть галерею", photo: "фото", all: "Все фото", exterior: "Внешний вид", interior: "Интерьер" },
  en: { title: "Vessel photos", action: "Open gallery", photo: "photos", all: "All photos", exterior: "Exterior", interior: "Interior" },
  zh: { title: "船只照片", action: "打开相册", photo: "张照片", all: "全部照片", exterior: "外观", interior: "内部" },
};

function GalleryPhotos({ photos, initialIndex, label, language }: {
  photos: VesselGalleryPhoto[];
  initialIndex: number;
  label: string;
  language: Language;
}) {
  const stack = useRef<HTMLUListElement>(null);
  const current = useRef(initialIndex);
  const [slide, setSlide] = useState<number | null>(null);

  useLayoutEffect(() => {
    const list = stack.current;
    if (!list) return;
    let width = -1;
    let restoredTop = -1;
    const resize = () => {
      if (width === list.clientWidth) return;
      width = list.clientWidth;
      if (!width) {
        setSlide(current.current);
        return;
      }
      setSlide(null);
      const item = list.children.item(current.current);
      if (item instanceof HTMLElement) list.scrollTop = item.offsetTop;
      restoredTop = list.scrollTop;
    };
    const remember = () => {
      if (!width || list.clientWidth !== width || list.scrollTop === restoredTop) return;
      restoredTop = -1;
      for (let index = 0; index < list.children.length; index++) {
        const item = list.children[index];
        if (item instanceof HTMLElement && item.offsetTop + item.offsetHeight / 2 > list.scrollTop) {
          current.current = index;
          break;
        }
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(list);
    list.addEventListener("scroll", remember);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", remember);
    };
  }, []);

  return (
    <>
      {slide !== null && <MediaCarousel frames={photos.map(photo => photo.frame)} className="vessel-lightbox__media min-h-0 bg-[#101f25]"
        initialIndex={slide} onSlideChange={index => { current.current = index; }}
        label={label} language={language} />}
      <ul className="vessel-lightbox__stack hidden" ref={stack} aria-label={label} tabIndex={0}>
        {photos.map(photo => <li key={photo.asset}><RetryablePhoto language={language}>{photo.frame}</RetryablePhoto></li>)}
      </ul>
    </>
  );
}

export function VesselGallery({ name, photos, previews, cover, galleryPreview, tour, previewVideo, language, groupLabels, children }: {
  name: string;
  photos: VesselGalleryPhoto[];
  previews: GalleryTile[];
  cover?: ReactNode;
  galleryPreview?: ReactNode;
  tour?: ReactNode;
  previewVideo?: ReactNode;
  language: Language;
  groupLabels?: { title: string; exterior: string; interior: string };
  children: ReactNode;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const text = { ...copy[language], ...groupLabels };
  const exterior = photos.filter(photo => photo.areas.includes("exterior"));
  const interior = photos.filter(photo => photo.areas.includes("interior"))
    .sort((a, b) => (a.interiorRank ?? 0) - (b.interiorRank ?? 0));
  const groups = { all: photos, exterior, interior };
  const mobilePreview = previews.find(photo => photo.area === "interior") ?? previews[0];
  const coverArea = groupLabels ? "all" : photos[0]?.areas[0] ?? "all";
  const showRail = Boolean(tour || (groupLabels ? photos.length > 1 : photos.length));

  useEffect(() => {
    function sync(event?: Event) {
      returning.current = false;
      const dialog = panel.current;
      if (!dialog) return;
      if (location.hash !== "#gallery") {
        if (dialog.open) dialog.close();
        return;
      }
      const saved = history.state?.vipBoatGallery as Selection | undefined;
      if (!saved) {
        const state = { vipBoatGallery: { group: "all", index: 0 } };
        if (event instanceof HashChangeEvent && event.oldURL.split("#")[0] === location.href.split("#")[0]) {
          history.replaceState({ ...history.state, ...state }, "");
        } else {
          history.replaceState(history.state, "", location.pathname + location.search);
          history.pushState(state, "", "#gallery");
        }
      }
      if (dialog.open) return;
      dialog.showModal();
      setSelection(saved ?? { group: "all", index: 0 });
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  function open(button: HTMLButtonElement, group: Group, index = 0) {
    if (returning.current || panel.current?.open) return;
    const next = { group, index: Math.max(0, index) };
    opener.current = button;
    history.pushState({ vipBoatGallery: next }, "", "#gallery");
    panel.current?.showModal();
    setSelection(next);
  }

  function dismiss() {
    if (returning.current) return;
    if (location.hash === "#gallery" && history.state?.vipBoatGallery) {
      returning.current = true;
      history.back();
    } else panel.current?.close();
  }

  function select(group: Group) {
    const next: Selection = { group, index: 0 };
    if (location.hash === "#gallery") history.replaceState({ ...history.state, vipBoatGallery: next }, "");
    setSelection(next);
  }

  return (
    <section className="vessel-gallery grid" data-has-tour={Boolean(tour)} data-cover-only={!showRail || undefined}>
      <div className="vessel-gallery__cover relative isolate overflow-hidden w-full min-w-0 bg-[#172e35] rounded-[3px]">
        {cover}
        {previewVideo}
        {children}
        {photos.length > 0 && (
          <button className="vessel-gallery__cover-action absolute inset-0 z-3 p-0 bg-transparent" type="button" aria-label={text.action} aria-haspopup="dialog"
            onClick={event => open(event.currentTarget, coverArea)}>
            <span className="gallery-expand relative grid place-items-center size-8 text-inherit" aria-hidden="true" />
          </button>
        )}
      </div>
      {showRail && (
        <div className="vessel-gallery__rail grid grid-cols-2">
          {previews.map(photo => (
            <button type="button" className="vessel-gallery__tile vessel-gallery__thumbnail grid-cols-1"
              data-mobile={Boolean(groupLabels) || photo === mobilePreview} aria-haspopup="dialog" key={photo.area + photo.asset}
              onClick={event => open(event.currentTarget, photo.area, groups[photo.area].findIndex(frame => frame.asset === photo.asset))}>
              {photo.image}
              <span>{text[photo.area]}</span>
            </button>
          ))}
          {tour}
          {photos.length > 0 && (
            <button type="button" className="vessel-gallery__tile vessel-gallery__all" aria-haspopup="dialog"
              aria-label={`${photos.length} ${text.photo} · ${text.action}`} onClick={event => open(event.currentTarget, "all")}>
              {galleryPreview}
              <span><strong>{photos.length}</strong> {text.photo}</span>
            </button>
          )}
        </div>
      )}
      <dialog className="vessel-lightbox p-0 text-ink bg-paper" ref={panel} aria-labelledby="vessel-lightbox-title"
        onCancel={event => { event.preventDefault(); dismiss(); }}
        onClose={() => { setSelection(null); opener.current?.focus({ preventScroll: true }); }}>
        <header className="vessel-lightbox__header flex justify-between items-center gap-3 border-b border-b-rule">
          <h2 id="vessel-lightbox-title">{name}</h2>
          <DialogClose variant="gallery" language={language} onClose={dismiss} />
        </header>
        {selection && (
          <>
            <div className="vessel-lightbox__filters" role="group" aria-label={text.title}>
              {(Object.keys(groups) as Group[]).map(group => groups[group].length > 0 && (
                <button type="button" key={group} aria-pressed={group === selection.group}
                  onClick={() => select(group)}>
                  {text[group]} <span>{groups[group].length}</span>
                </button>
              ))}
            </div>
            <GalleryPhotos key={selection.group} photos={groups[selection.group]} initialIndex={selection.index}
              label={text.title} language={language} />
          </>
        )}
      </dialog>
    </section>
  );
}
