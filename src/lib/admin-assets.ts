import { listUploads } from "./uploads";
import { escape } from "./admin-layout";

export const uploadScript = `
document.querySelectorAll("[data-upload], [data-copy-link]").forEach(el => { el.hidden = false; });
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
document.addEventListener("submit", async event => {
  const form = event.target;
  if (!form.matches("[data-upload]")) return;
  event.preventDefault();
  const file = form.querySelector("input[type=file]").files[0];
  const button = form.querySelector("button");
  const status = form.querySelector("[data-upload-status]");
  const address = form.querySelector("[data-address]");
  if (!file || button.disabled) return;
  button.disabled = true;
  address.hidden = true;
  address.querySelector("[role=status]").textContent = "";
  status.textContent = "Загружается…";
  try {
    const response = await fetch("/api/admin/uploads", { method:"POST", headers:{"X-File-Name":encodeURIComponent(file.name)}, body:file });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.url) {
      status.textContent = data?.error || "Не удалось загрузить файл. Повторите загрузку.";
      return;
    }
    status.textContent = "Файл загружен.";
    address.hidden = false;
    const input = address.querySelector("input");
    input.value = data.url;
    input.focus();
    input.select();
  } catch { status.textContent = "Загрузка прервалась. Проверьте соединение и попробуйте ещё раз."; }
  finally { button.disabled = false; }
});`;
function fileLink(name: string, value: string, fresh = false) {
  const label = escape(name).replaceAll("_", "_<wbr>");
  return `<div class="file-link"${fresh ? " data-address hidden" : ""}><label><span>${label}</span><input readonly value="${escape(value)}"></label><button type="button" class="secondary" data-copy-link hidden>Копировать ссылку</button><span role="status"></span></div>`;
}
export async function uploadPanel() {
  const assets = (await listUploads()).slice(0, 30);
  const recent = assets
    .map((asset) => "<li>" + fileLink(asset.name, asset.url) + "</li>")
    .join("");
  return (
    '<details class="sheet assets"><summary>Загрузка и ссылки на файлы</summary><noscript><p>Для загрузки файла включите JavaScript.</p></noscript><form data-upload hidden>' +
    '<label>Фотография, видео или PDF до 128 МБ<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf" required></label>' +
    '<button type="submit">Загрузить файл</button><span data-upload-status role="status"></span>' + fileLink("Ссылка на файл", "", true) + "</form>" +
    (recent ? "<h2>Последние файлы</h2><ul>" + recent + "</ul>" : "") +
    "</details>"
  );
}
