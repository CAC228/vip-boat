import { listUploads } from "./uploads";
import { escape } from "./admin-layout";

export const uploadScript = `
document.addEventListener("submit", async event => {
  const form = event.target;
  if (!form.matches("[data-upload]")) return;
  event.preventDefault();
  const file = form.querySelector("input[type=file]").files[0];
  const button = form.querySelector("button");
  const status = form.querySelector("[role=status]");
  const address = form.querySelector("[data-address]");
  if (!file || button.disabled) return;
  button.disabled = true;
  address.hidden = true;
  status.textContent = "Загружается…";
  try {
    const response = await fetch("/api/admin/uploads", { method:"POST", headers:{"X-File-Name":encodeURIComponent(file.name)}, body:file });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    status.textContent = "Файл загружен. Скопируйте ссылку в поле карточки.";
    address.hidden = false;
    const input = address.querySelector("input");
    input.value = data.url;
    input.focus();
    input.select();
  } catch (error) { status.textContent = error.message || "Загрузка прервалась. Попробуйте ещё раз."; }
  finally { button.disabled = false; }
});`;
export async function uploadPanel() {
  const assets = (await listUploads()).slice(0, 30);
  const recent = assets
    .map((a) => "<li><label>" + escape(a.name) + '<input readonly value="' + escape(a.url) + '"></label></li>')
    .join("");
  return (
    '<details class="sheet assets"><summary>Файлы · загрузить или скопировать ссылку</summary><form data-upload>' +
    '<label>Фотография, видео или PDF до 128 МБ<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf" required></label>' +
    '<button type="submit">Загрузить файл</button><span role="status"></span><label data-address hidden>Ссылка на файл<input readonly></label></form>' +
    (recent ? "<h3>Последние файлы</h3><ul>" + recent + "</ul>" : "") +
    "</details>"
  );
}
