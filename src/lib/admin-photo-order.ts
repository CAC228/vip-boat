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

export const photoOrderScript = String.raw`
document.querySelectorAll("[data-photo-order]").forEach(editor => {
  const field = editor.querySelector("textarea");
  const source = editor.querySelector("details");
  const list = editor.querySelector("ol");
  const empty = editor.querySelector("[data-photo-empty]");
  const status = editor.querySelector("[role=status]");
  const exterior = editor.dataset.photoOrder === "exterior";
  const exteriorField = exterior ? null : editor.parentElement.querySelector('textarea[name="photos"]');
  const previews = new Map(JSON.parse(editor.dataset.photoPreviews));
  const template = document.createElement("template");
  template.innerHTML = '<li class="photo-order-item grid items-center gap-1.5 min-h-[65px] py-1 px-[5px] border border-rule bg-white"><div class="photo-order-grip grid items-center gap-1 text-[#536967] cursor-grab touch-none select-none" data-photo-grip aria-hidden="true">' +
    '<span class="text-center text-lg">⠿</span><span class="photo-order-preview relative grid place-items-center h-[55px] overflow-hidden rounded-xs bg-paper text-center"><small>Нет превью</small></span></div>' +
    '<div class="photo-order-index grid content-center"><span data-photo-index></span><small data-photo-cover hidden>Обложка</small></div>' +
    '<div class="photo-order-buttons flex gap-1"><button type="button" class="secondary" data-photo-move="up">↑</button>' +
    '<button type="button" class="secondary" data-photo-move="down">↓</button></div></li>';
  let gesture;

  function previewAddress(photo) {
    if (/^\/[a-z0-9][a-z0-9/_.-]+$/i.test(photo) && !photo.split("/").includes("..")) return photo;
    try {
      const url = new URL(photo);
      if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch { return undefined; }
  }

  function makeItem(photo) {
    const item = template.content.firstElementChild.cloneNode(true);
    item.dataset.photo = photo;
    const preview = previews.get(photo);
    const src = preview?.src || previewAddress(photo);
    if (src) {
      const image = new Image();
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.draggable = false;
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => image.remove(), { once: true });
      if (preview?.sizes) image.sizes = preview.sizes;
      if (preview?.srcset) image.srcset = preview.srcset;
      image.src = src;
      item.querySelector(".photo-order-preview").append(image);
    }
    return item;
  }

  function positions() {
    const showsCover = exterior || !exteriorField?.value.trim();
    Array.from(list.children).forEach((item, index, items) => {
      item.querySelector("[data-photo-index]").textContent = String(index + 1);
      item.querySelector("[data-photo-cover]").hidden = index > 0 || !showsCover;
      const up = item.querySelector('[data-photo-move="up"]');
      const down = item.querySelector('[data-photo-move="down"]');
      up.disabled = index === 0;
      down.disabled = index === items.length - 1;
      up.setAttribute("aria-label", "Поднять фото " + (index + 1));
      down.setAttribute("aria-label", "Опустить фото " + (index + 1));
    });
    empty.hidden = list.childElementCount > 0;
  }

  function refresh() {
    const photos = field.value.split(/\r?\n/).map(photo => photo.trim()).filter(Boolean);
    const items = Array.from(list.children);
    if (items.length === photos.length && items.every((item, index) => item.dataset.photo === photos[index])) return;
    if (gesture) finish(false);
    list.replaceChildren(...photos.map(makeItem));
    positions();
  }

  function updateField(item) {
    const items = Array.from(list.children);
    field.value = items.map(photo => photo.dataset.photo).join("\n");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    status.textContent = "Фото на позиции " + (items.indexOf(item) + 1) + " из " + items.length + ".";
  }

  function finish(save) {
    const current = gesture;
    if (!current) return;
    gesture = undefined;
    cancelAnimationFrame(current.frame);
    if (list.hasPointerCapture(current.id)) list.releasePointerCapture(current.id);
    if (!current.floating) return;
    current.floating.remove();
    delete current.item.dataset.photoPlaceholder;
    const moved = current.item.nextElementSibling !== current.next;
    if (!save && moved) list.insertBefore(current.item, current.next);
    positions();
    if (save && moved) updateField(current.item);
  }

  function movePhoto(scroll = true) {
    const current = gesture;
    if (!current?.floating) return;
    current.frame = 0;
    current.floating.style.transform = "translate3d(0," + (current.y - current.offset) + "px,0)";
    const next = Array.from(list.children).find(item => {
      if (item === current.item) return false;
      const rect = item.getBoundingClientRect();
      return current.y < rect.top + rect.height / 2;
    }) || null;
    if (current.item.nextElementSibling !== next) {
      list.insertBefore(current.item, next);
      positions();
    }

    if (!scroll) return;
    const edge = 68;
    const box = list.getBoundingClientRect();
    let step = 0;
    if (current.y < edge && box.top < edge) step = -Math.ceil((edge - current.y) / 5);
    if (current.y > innerHeight - edge && box.bottom > innerHeight - edge) step = Math.ceil((current.y - innerHeight + edge) / 5);
    if (step) {
      const before = scrollY;
      scrollBy(0, Math.max(-18, Math.min(18, step)));
      if (scrollY !== before) current.frame = requestAnimationFrame(() => movePhoto());
    }
  }

  list.addEventListener("pointerdown", event => {
    const grip = event.target.closest("[data-photo-grip]");
    if (!grip || !event.isPrimary || event.button !== 0 || gesture) return;
    const item = grip.closest("li");
    gesture = { item, id: event.pointerId, start: event.clientY, y: event.clientY, next: item.nextElementSibling, frame: 0 };
    list.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  list.addEventListener("pointermove", event => {
    if (event.pointerId !== gesture?.id) return;
    gesture.y = event.clientY;
    if (!gesture.floating) {
      if (Math.abs(gesture.start - gesture.y) < 6) return;
      const grip = gesture.item.querySelector("[data-photo-grip]");
      const box = grip.getBoundingClientRect();
      const floating = grip.cloneNode(true);
      floating.classList.add("photo-order-floating");
      floating.style.left = box.left + "px";
      floating.style.width = box.width + "px";
      const image = floating.querySelector("img");
      if (image) image.loading = "eager";
      gesture.offset = gesture.start - box.top;
      gesture.item.dataset.photoPlaceholder = "";
      gesture.floating = floating;
      document.body.append(floating);
    }
    if (!gesture.frame) gesture.frame = requestAnimationFrame(() => movePhoto());
  });
  list.addEventListener("pointerup", event => {
    if (event.pointerId !== gesture?.id) return;
    if (gesture.floating) {
      cancelAnimationFrame(gesture.frame);
      gesture.y = event.clientY;
      movePhoto(false);
    }
    finish(true);
  });
  function cancelPointer(event) {
    if (event.pointerId === gesture?.id) finish(false);
  }
  list.addEventListener("pointercancel", cancelPointer);
  list.addEventListener("lostpointercapture", cancelPointer);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && gesture) finish(false);
  });

  list.addEventListener("click", event => {
    const button = event.target.closest("[data-photo-move]");
    if (!button || button.disabled || gesture) return;
    const item = button.closest("li");
    const up = button.dataset.photoMove === "up";
    const adjacent = up ? item.previousElementSibling : item.nextElementSibling;
    if (!adjacent) return;
    const focused = document.activeElement === button;
    list.insertBefore(item, up ? adjacent : adjacent.nextElementSibling);
    positions();
    updateField(item);
    if (focused) (button.disabled ? item.querySelector("[data-photo-move]:enabled") : button)?.focus({ preventScroll: true });
  });

  field.addEventListener("input", refresh);
  exteriorField?.addEventListener("input", positions);
  window.addEventListener("pageshow", refresh);
  refresh();
  source.querySelector("summary").hidden = false;
  source.open = field.hasAttribute("aria-invalid");
  editor.querySelector("[data-photo-order-ui]").hidden = false;
});
document.querySelectorAll("[data-photo-order-help]").forEach(help => { help.hidden = false; });
`;
