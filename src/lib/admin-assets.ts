import { getImageProps } from "next/image";
import { uploadPage, type Asset } from "./uploads";
import { escape } from "./admin-layout";

export const uploadScript = `
document.querySelectorAll("[data-upload], [data-copy-link]").forEach(el => { el.hidden = false; });
let libraryRequest;
async function loadAssetPage(href, navigation) {
  const library = document.querySelector("[data-asset-list]");
  if (!library) return;
  libraryRequest?.abort();
  const request = new AbortController();
  libraryRequest = request;
  try {
    const response = await fetch(href, { headers: { "X-Asset-Page": "1" }, signal: request.signal });
    if (!response.ok) throw Error();
    const next = new DOMParser().parseFromString(await response.text(), "text/html").querySelector("[data-asset-list]");
    if (!next) throw Error();
    if (request.signal.aborted || !library.isConnected) return;
    next.querySelectorAll("[data-copy-link], [data-delete-photo]").forEach(button => { button.hidden = false; });
    library.replaceWith(next);
    if (navigation === "push") history.pushState(history.state, "", href);
    if (navigation === "upload" && new URL(location.href).searchParams.has("assetPage")) history.replaceState(history.state, "", href);
    if (navigation === "delete") history.replaceState(history.state, "", next.dataset.currentPage);
    if (navigation === "push" || navigation === "back" || navigation === "delete") next.querySelector("h2").focus();
  } catch (error) {
    if (error.name === "AbortError") return;
    if (navigation === "back") history.replaceState(history.state, "", library.dataset.currentPage);
    library.querySelector("[data-library-status]").textContent = "Не удалось обновить список файлов. Попробуйте ещё раз.";
  } finally { if (libraryRequest === request) libraryRequest = null; }
}
window.addEventListener("popstate", () => {
  const library = document.querySelector("[data-asset-list]");
  if (!library) return;
  libraryRequest?.abort();
  const params = new URL(location.href).searchParams;
  if ((params.get("assetPage") || "1") !== library.dataset.page || (params.get("assetQuery") || "").trim() !== library.dataset.query)
    loadAssetPage(location.href, "back");
});
let localPreview;
let selectionVersion = 0;
document.addEventListener("change", event => {
  if (!event.target.matches("[data-upload] input[type=file]")) return;
  selectionVersion++;
  const form = event.target.form;
  const address = form.querySelector("[data-address]");
  address.hidden = true;
  address.querySelector("input").value = "";
  address.querySelector("[role=status]").textContent = "";
  form.querySelector("[data-upload-status]").textContent = "";
  form.querySelector("button[type=submit]").disabled = false;
  const figure = form.querySelector("[data-local-preview]");
  const file = event.target.files[0];
  if (localPreview) URL.revokeObjectURL(localPreview);
  const extension = file?.name.split(".").pop().toLowerCase();
  const mime = file?.type?.startsWith("image/") ? file.type : { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }[extension];
  localPreview = mime && ["image/jpeg", "image/png", "image/webp"].includes(mime) ? URL.createObjectURL(file.slice(0, file.size, mime)) : "";
  figure.hidden = !localPreview;
  const img = figure.querySelector("img");
  if (localPreview) img.src = localPreview;
  else img.removeAttribute("src");
});
document.addEventListener("click", event => {
  const control = event.target.closest("[data-asset-page], [data-preview], [data-close-preview]");
  if (!control || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (control.hasAttribute("data-asset-page")) {
    event.preventDefault();
    loadAssetPage(control.href, "push");
    return;
  }
  const dialog = document.querySelector("[data-preview-dialog]");
  if (control.hasAttribute("data-close-preview")) { dialog.close(); return; }
  if (!dialog?.showModal) return;
  event.preventDefault();
  dialog.querySelector("img").src = control.href;
  dialog.querySelector("h2").textContent = control.dataset.preview;
  dialog.showModal();
});
document.addEventListener("click", async event => {
  const control = event.target.closest("[data-copy-link]");
  if (!control) return;
  const row = control.closest(".file-link");
  const input = row.querySelector("input");
  const status = row.querySelector("[role=status]");
  try {
    await navigator.clipboard.writeText(input.value);
    status.textContent = "Ссылка скопирована.";
  } catch {
    input.focus();
    input.select();
    status.textContent = "Ссылка выделена. Выберите «Копировать» в меню браузера.";
  }
});
const photoRemoval = document.querySelector("[data-photo-removal]");
if (photoRemoval) {
  let photoToRemove;
  document.querySelectorAll("[data-delete-photo]").forEach(button => { button.hidden = false; });
  document.addEventListener("click", event => {
    const control = event.target.closest("[data-delete-photo]");
    if (!control) return;
    photoToRemove = control.dataset.deletePhoto;
    photoRemoval.querySelector("[data-photo-name]").textContent = control.dataset.photoName;
    photoRemoval.querySelector("img").src = photoToRemove;
    photoRemoval.querySelector("[role=status]").textContent = "";
    photoRemoval.showModal();
  });
  const confirmPhoto = photoRemoval.querySelector("[data-confirm-photo]");
  const keepPhoto = photoRemoval.querySelector("[data-keep-photo]");
  keepPhoto.addEventListener("click", () => photoRemoval.close());
  photoRemoval.addEventListener("cancel", event => { if (confirmPhoto.disabled) event.preventDefault(); });
  confirmPhoto.addEventListener("click", async () => {
    if (confirmPhoto.disabled || !photoToRemove) return;
    const address = photoToRemove;
    const status = photoRemoval.querySelector("[role=status]");
    confirmPhoto.disabled = keepPhoto.disabled = true;
    status.textContent = "Удаляем фотографию…";
    try {
      const response = await fetch("/api/admin/uploads", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: address, confirm: address }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        status.textContent = result?.error || "Не удалось удалить фотографию.";
        return;
      }
      const current = document.querySelector("[data-asset-list]");
      if (current) await loadAssetPage(current.dataset.currentPage, "delete");
      photoRemoval.close();
      const next = document.querySelector("[data-asset-list]");
      if (next) {
        const status = next.querySelector("[data-library-status]");
        if (!status.textContent) status.textContent = "Фотография удалена.";
        next.querySelector("h2").focus();
      }
    } catch { status.textContent = "Связь прервалась. Попробуйте ещё раз."; }
    finally { confirmPhoto.disabled = keepPhoto.disabled = false; }
  });
}
document.addEventListener("submit", async event => {
  const form = event.target;
  if (form.matches("[data-asset-search]")) {
    event.preventDefault();
    const url = new URL(form.action);
    url.search = new URLSearchParams(new FormData(form)).toString();
    loadAssetPage(url.href, "push");
    return;
  }
  if (!form.matches("[data-upload]")) return;
  event.preventDefault();
  const file = form.querySelector("input[type=file]").files[0];
  const button = form.querySelector("button");
  const status = form.querySelector("[data-upload-status]");
  const address = form.querySelector("[data-address]");
  if (!file || button.disabled) return;
  const version = selectionVersion;
  const libraryAtStart = document.querySelector("[data-asset-list]");
  button.disabled = true;
  address.hidden = true;
  address.querySelector("[role=status]").textContent = "";
  status.textContent = "Загружается…";
  try {
    const response = await fetch("/api/admin/uploads", { method:"POST", headers:{"X-File-Name":encodeURIComponent(file.name)}, body:file });
    const data = await response.json().catch(() => null);
    const library = document.querySelector("[data-asset-list]");
    if (version !== selectionVersion) {
      if (response.ok && data?.url && library && !libraryRequest) await loadAssetPage(library.dataset.currentPage);
      return;
    }
    if (!response.ok || !data?.url) {
      status.textContent = data?.error || "Не удалось загрузить файл. Повторите загрузку.";
      return;
    }
    status.textContent = data.duplicate ? "Такой файл уже есть в медиатеке. Можно использовать его ссылку." : "Файл загружен.";
    address.hidden = false;
    const input = address.querySelector("input");
    input.value = data.url;
    if (form.contains(document.activeElement)) { input.focus(); input.select(); }
    if (library && !libraryRequest) {
      if (library === libraryAtStart) await loadAssetPage(library.dataset.firstPage, "upload");
      else await loadAssetPage(library.dataset.currentPage);
    }
  } catch {
    if (version === selectionVersion) status.textContent = "Загрузка прервалась. Проверьте соединение и попробуйте ещё раз.";
  } finally { if (version === selectionVersion) button.disabled = false; }
});`;
function fileLink(name: string, value: string, fresh = false) {
  const label = escape(name).replaceAll("_", "_<wbr>");
  return `<div class="file-link grid"${fresh ? " data-address hidden" : ""}><label><span>${label}</span><input readonly value="${escape(value)}"></label><button type="button" class="secondary" data-copy-link hidden>Копировать ссылку</button><span role="status"></span></div>`;
}
function assetRow(asset: Asset) {
  const url = escape(asset.url);
  const thumbnail = asset.type.startsWith("image/") && getImageProps({ src: asset.url, width: 88, height: 66, alt: "" }).props;
  const preview = thumbnail
    ? `<a class="asset-thumb grid place-items-center w-full min-h-12 text-brand" href="${url}" data-preview="${escape(asset.name)}" aria-label="Увеличить изображение · ${escape(asset.name)}"><img src="${escape(thumbnail.src)}" srcset="${escape(thumbnail.srcSet ?? thumbnail.src)}" alt="" loading="lazy" width="88" height="66"></a>`
    : `<a class="asset-thumb grid place-items-center w-full min-h-12 text-brand" href="${url}" target="_blank" rel="noopener">${asset.type.startsWith("video/") ? "Видео" : "PDF"} ↗</a>`;
  const remove = thumbnail && asset.url.startsWith("/uploads/")
    ? `<button type="button" class="secondary asset-remove" hidden data-delete-photo="${url}" data-photo-name="${escape(asset.name)}" aria-label="Удалить фото · ${escape(asset.name)}">Удалить фото</button>` : "";
  return `<li>${preview}<div class="asset-details min-w-0">${fileLink(asset.name, asset.url)}${remove}</div></li>`;
}

export async function assetLibrary(params: URLSearchParams) {
  const search = (params.get("assetQuery") || "").trim();
  const { page, pages, total, items } = await uploadPage(params.get("assetPage"), search);
  const fields = Array.from(params).filter(([key]) => !["assetPage", "assetQuery", "saved"].includes(key))
    .map(([key, value]) => `<input type="hidden" name="${escape(key)}" value="${escape(value)}">`).join("");
  function href(next: number) {
    const query = new URLSearchParams(params);
    query.delete("saved");
    query.set("assetPage", String(next));
    return escape("/admin?" + query + "#media-library");
  }
  const link = (n: number, label: string) => `<a data-asset-page href="${href(n)}">${label}</a>`;
  return `<section id="media-library" data-asset-list data-page="${page}" data-query="${escape(search)}" data-current-page="${href(page)}" data-first-page="${href(1)}"><h2 tabindex="-1">Медиатека</h2>
    <form action="/admin#media-library" method="get" data-asset-search>${fields}<label>Название файла или судна<input type="search" name="assetQuery" value="${escape(search)}"></label><button type="submit" class="secondary">Найти</button></form>
    ${total ? `<p>Файлов: ${total}</p><ul class="asset-list">${items.map(assetRow).join("")}</ul>` : "<p>Файлы не найдены.</p>"}
    ${pages > 1 ? `<nav class="pager" aria-label="Страницы медиатеки">${page > 1 ? link(page - 1, "← Назад") : ""}
      <span>Страница ${page} из ${pages}</span>${page < pages ? link(page + 1, "Смотреть дальше →") : ""}</nav>` : ""}
    <span role="status" data-library-status></span></section>`;
}

export async function uploadPanel(params: URLSearchParams) {
  return (
    '<details class="sheet assets"' + (params.has("assetPage") || params.has("assetQuery") ? " open" : "") + '><summary>Загрузка и ссылки на файлы</summary><noscript><p>Для загрузки файла включите JavaScript.</p></noscript><form data-upload hidden>' +
    '<label>Фотография, видео или PDF до 128 МБ<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm,.pdf" required></label>' +
    '<figure data-local-preview hidden><img alt="Предпросмотр выбранного изображения"><figcaption>Выбранное изображение</figcaption></figure>' +
    '<button type="submit">Загрузить файл</button><span data-upload-status role="status"></span>' + fileLink("Ссылка на файл", "", true) + "</form>" +
    await assetLibrary(params) +
    '<dialog data-preview-dialog aria-labelledby="asset-preview-title"><header><h2 id="asset-preview-title">Предпросмотр</h2><button type="button" class="secondary" data-close-preview>Закрыть</button></header><img alt=""></dialog>' +
    '<dialog data-photo-removal aria-labelledby="asset-removal-title"><h2 id="asset-removal-title">Удалить фотографию?</h2>' +
    '<img alt=""><p data-photo-name></p><p>Файл будет удалён из медиатеки.</p><div class="actions"><button type="button" class="secondary" autofocus data-keep-photo>Оставить фото</button>' +
    '<button type="button" class="danger" data-confirm-photo>Удалить файл</button></div><p role="status"></p></dialog>' +
    "</details>"
  );
}
