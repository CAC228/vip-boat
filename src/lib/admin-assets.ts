import { getImageProps } from "next/image";
import { uploadPage, type Asset } from "./uploads";
import { escape } from "./admin-layout";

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
