import { getImageProps } from "next/image";
import { escape } from "./admin-layout";
import { responsivePhoto } from "./media";
import { publicMediaUrl } from "./media-urls";

export function photoOrder(field: "photos" | "interiorPhotos", photos: string[], input: string) {
  const exterior = field === "photos";
  const title = exterior ? "Фотографии экстерьера" : "Фотографии интерьера";
  const previews = photos.flatMap(photo => {
    const local = responsivePhoto(photo, "88px");
    if (local) return [[photo, { src: local.src, srcset: local.srcSet, sizes: local.sizes }]];
    const url = publicMediaUrl(photo);
    if (!url?.startsWith("/")) return [];
    const { src, srcSet } = getImageProps({ src: url, alt: "", width: 88, height: 60 }).props;
    return [[photo, { src, srcset: srcSet }]];
  });

  return '<section class="photo-order min-w-0" data-photo-order="' + (exterior ? "exterior" : "interior") +
    '" data-photo-previews="' + escape(JSON.stringify(previews)) + '"><div data-photo-order-ui hidden>' +
    '<h3>' + title + '</h3>' +
    (exterior ? '' : '<p class="photo-order-hint">При наведении на карточку показывается первое фото интерьера, которое отличается от обложки.</p>') +
    '<ol class="photo-order-list grid gap-[5px] m-0 p-0 list-none" aria-label="' + title + '" role="list"></ol>' +
    '<p class="photo-order-hint" data-photo-empty>Фото пока нет.</p><p class="sr-only" role="status"></p></div>' +
    '<details class="photo-order-links mt-1.5" open><summary hidden>Ссылки на фото</summary>' + input + '</details></section>';
}
