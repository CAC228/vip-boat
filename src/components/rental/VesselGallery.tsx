"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { interfaceText, type Language } from "@/data/locale";
import { MediaCarousel } from "../MediaCarousel";

type PhotoArea = "exterior" | "interior";
type Group = "all" | PhotoArea;
export type VesselGalleryPhoto = { asset: string; areas: PhotoArea[]; frame: ReactNode };
type GalleryTile = { asset: string; area: PhotoArea; image: ReactNode };
type Selection = { group: Group; index: number };

const copy = {
  ru: { title: "Фотографии судна", action: "Открыть галерею", photo: "фото", all: "Все фото", exterior: "Внешний вид", interior: "Интерьер" },
  en: { title: "Vessel photos", action: "Open gallery", photo: "photos", all: "All photos", exterior: "Exterior", interior: "Interior" },
  zh: { title: "船只照片", action: "打开相册", photo: "张照片", all: "全部照片", exterior: "外观", interior: "内部" },
};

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
  const stack = useRef<HTMLUListElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const text = { ...copy[language], ...groupLabels };
  const exterior = photos.filter(photo => photo.areas.includes("exterior"));
  const interior = photos.filter(photo => photo.areas.includes("interior"));
  const groups = { all: photos, exterior, interior };
  const mobilePreview = previews.find(photo => photo.area === "interior") ?? previews[0];
  const coverArea = groupLabels ? "all" : (exterior.length ? "exterior" : "interior");
  const showRail = Boolean(tour || (groupLabels ? photos.length > 1 : photos.length));

  useEffect(() => {
    const list = stack.current;
    const item = list?.children.item(selection?.index ?? 0);
    if (list?.clientHeight && item instanceof HTMLElement) list.scrollTop = item.offsetTop;
  }, [selection]);

  function open(group: Group, index = 0) {
    panel.current?.showModal();
    setSelection({ group, index });
  }

  return (
    <section className="vessel-gallery" data-has-tour={Boolean(tour)} data-cover-only={!showRail || undefined}>
      <div className="vessel-gallery__cover">
        {cover}
        {previewVideo}
        {children}
        {photos.length > 0 && (
          <button className="vessel-gallery__cover-action" type="button" aria-label={text.action} aria-haspopup="dialog"
            onClick={() => open(coverArea)}>
            <span className="gallery-expand" aria-hidden="true" />
          </button>
        )}
      </div>
      {showRail && (
        <div className="vessel-gallery__rail">
          {previews.map(photo => (
            <button type="button" className="vessel-gallery__tile vessel-gallery__thumbnail"
              data-mobile={Boolean(groupLabels) || photo === mobilePreview} aria-haspopup="dialog" key={photo.area + photo.asset}
              onClick={() => open(photo.area, groups[photo.area].findIndex(frame => frame.asset === photo.asset))}>
              {photo.image}
              <span>{text[photo.area]}</span>
            </button>
          ))}
          {tour}
          {photos.length > 0 && (
            <button type="button" className="vessel-gallery__tile vessel-gallery__all" aria-haspopup="dialog"
              aria-label={`${photos.length} ${text.photo} · ${text.action}`} onClick={() => open("all")}>
              {galleryPreview}
              <span><strong>{photos.length}</strong> {text.photo}</span>
            </button>
          )}
        </div>
      )}
      <dialog className="vessel-lightbox" ref={panel} aria-labelledby="vessel-lightbox-title" onClose={() => setSelection(null)}>
        <header className="vessel-lightbox__header">
          <h2 id="vessel-lightbox-title">{name}</h2>
          <button type="button" className="vessel-lightbox__close" aria-label={interfaceText[language].close}
            onClick={() => panel.current?.close()} />
        </header>
        {selection && (
          <>
            <div className="vessel-lightbox__filters" role="group" aria-label={text.title}>
              {(Object.keys(groups) as Group[]).map(group => groups[group].length > 0 && (
                <button type="button" key={group} aria-pressed={group === selection.group}
                  onClick={() => setSelection({ group, index: 0 })}>
                  {text[group]} <span>{groups[group].length}</span>
                </button>
              ))}
            </div>
            <MediaCarousel key={selection.group} frames={groups[selection.group].map(photo => photo.frame)}
              initialIndex={selection.index} className="vessel-lightbox__media" label={text.title} language={language} />
            <ul className="vessel-lightbox__stack" ref={stack} aria-label={text.title} tabIndex={0}>
              {groups[selection.group].map(photo => <li key={photo.asset}>{photo.frame}</li>)}
            </ul>
          </>
        )}
      </dialog>
    </section>
  );
}
