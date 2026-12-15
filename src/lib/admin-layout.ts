import type { VesselDescriptionBlock, VesselDeckPlan } from "@/data/types";
import type { VesselMedia } from "./content";
export const editorScript = `document.addEventListener("click", event => {
  const control = event.target instanceof Element ? event.target.closest("button[data-editor-action]") : null;
  const editor = control?.closest("[data-editor]");
  if (!editor) return;
  if (control.dataset.editorAction === "add") {
    const row = editor.querySelector("template").content.cloneNode(true);
    const service = row.querySelector("details.calc-service");
    if (service) service.open = true;
    const input = row.querySelector("input:not([type=hidden]), textarea, select");
    editor.querySelector("[data-editor-rows]").append(row);
    input.focus();
  } else {
    const row = control.closest("[data-editor-row]");
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    (next?.querySelector("summary, input:not([type=hidden]), textarea") || editor.querySelector("button[data-editor-action='add']")).focus();
  }
});
document.addEventListener("paste", event => {
  const field = event.target;
  if (!field.matches?.("textarea[data-hero-slides]")) return;
  const url = event.clipboardData?.getData("text/plain").trim();
  const newline = String.fromCharCode(10);
  if (!url || !(url.startsWith("/") || url.toLowerCase().startsWith("https://")) || url.includes(newline) || url.includes(String.fromCharCode(13))) return;
  const { value, selectionStart: start, selectionEnd: end } = field;
  if (value.slice(start, end).includes(newline)) return;
  const lineStart = value.slice(0, start).lastIndexOf(newline) + 1;
  const nextLine = value.indexOf(newline, end);
  event.preventDefault();
  field.setRangeText(url, lineStart, nextLine < 0 ? value.length : nextLine, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
let firstInvalid = null;
document.addEventListener("invalid", event => {
  if (firstInvalid) {
    event.preventDefault();
    return;
  }
  const field = event.target;
  firstInvalid = field;
  const closed = field.closest("details:not([open])");
  if (closed) {
    event.preventDefault();
    for (let section = closed; section; section = section.parentElement) {
      if (section instanceof HTMLDetailsElement) section.open = true;
    }
  }
  requestAnimationFrame(() => {
    firstInvalid = null;
    if (closed && field.isConnected) {
      field.focus();
      field.reportValidity();
    }
  });
}, true);
document.querySelectorAll("form.edit:not(.password-form)").forEach(form => {
  const snapshot = () => new URLSearchParams(new FormData(form)).toString();
  const initial = snapshot();
  const warn = event => { event.preventDefault(); event.returnValue = true; };
  const sync = () => {
    if (snapshot() !== initial || form.hasAttribute("data-unsaved")) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  };
  sync();
  form.addEventListener("input", sync);
  form.addEventListener("change", () => queueMicrotask(sync));
  form.addEventListener("click", event => {
    if (event.target.closest("[data-editor-action]")) queueMicrotask(sync);
    if (event.target.closest(".section-jump a")) form.querySelector(".section-jump").open = false;
  });
  form.addEventListener("submit", () => window.removeEventListener("beforeunload", warn));
  window.addEventListener("pageshow", sync);
});
document.querySelector(".invalid-field [autofocus]")?.focus();
const invalidTable = document.querySelector("textarea[data-error-line]");
if (invalidTable) {
  const index = Number(invalidTable.dataset.errorLine) - 1;
  const lines = invalidTable.value.split("\\n");
  const start = lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
  invalidTable.focus();
  invalidTable.setSelectionRange(start, start + lines[index].length);
  invalidTable.scrollTop = index * parseFloat(getComputedStyle(invalidTable).lineHeight);
}`;
type BlockInput = Omit<VesselDescriptionBlock, "table"> & { table?: string };

export class InvalidInput extends Error {
  constructor(
    message: string,
    readonly table?: { blockIndex: number; line?: number },
    readonly fields?: ReadonlyMap<string, string>,
  ) {
    super(message);
  }
}

export const escape = (value: string | number | undefined) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
const input = (name: string, label: string, value?: string | number, attributes = "") =>
  `<label>${escape(label)}<input name="${name}" value="${escape(value)}" ${attributes}></label>`;
const textArea = (name: string, label: string, value?: string, maxLength = 4000, attributes = "") =>
  `<label>${escape(label)}<textarea name="${name}" maxlength="${maxLength}" ${attributes}>\n${escape(value)}</textarea></label>`;

export function editorGroup(id: string, title: string, body: string, attributes = "") {
  const target = "edit-" + id;
  const html = `<fieldset id="${target}" tabindex="-1" ${attributes}><legend>${escape(title)}</legend>${body}</fieldset>`;
  return { target, title, html };
}
function blockRow(block: BlockInput = {}, error?: InvalidInput) {
  const line = error?.table?.line;
  const invalid = error
    ? 'aria-invalid="true" aria-describedby="table-error" autofocus' + (line ? ` data-error-line="${line}"` : "")
    : "";
  return `<div data-editor-row>
    ${input("blockTitle", "Заголовок блока", block.title, 'maxlength="160"')}
    ${textArea("blockText", "Текст", block.text, 5000)}
    ${input("blockTitleEn", "Заголовок блока · English", block.titleEn, 'maxlength="160"')}
    ${textArea("blockTextEn", "Текст · English", block.textEn, 5000)}
    ${input("blockTitleZh", "Заголовок блока · 中文", block.titleZh, 'maxlength="160"')}
    ${textArea("blockTextZh", "Текст · 中文", block.textZh, 5000)}
    ${input("blockPhoto", "Ссылка на фото блока", block.photo, 'maxlength="800"')}
    ${textArea("blockTable", "Таблица", block.table, 6000, invalid)}
    ${error ? `<p class="field-error" id="table-error">${escape(error.message)}</p>` : ""}
    <button type="button" data-editor-action="remove">Удалить блок</button>
  </div>`;
}

function planRow(plan?: VesselDeckPlan) {
  return `<div data-editor-row>
    <div class="columns">
      ${input("planTitle", "Название палубы или вида", plan?.title, 'maxlength="80"')}
      ${input("planTitleEn", "Название · English", plan?.titleEn, 'maxlength="80"')}
      ${input("planTitleZh", "Название · 中文", plan?.titleZh, 'maxlength="80"')}
      ${input("planPhoto", "Ссылка на схему", plan?.photo, 'maxlength="800"')}
    </div>
    <button type="button" data-editor-action="remove">Удалить схему</button>
  </div>`;
}

export function vesselEditors(
  record?: Pick<VesselMedia, "descriptionBlocks" | "deckPlans">,
  draft?: URLSearchParams,
  error?: InvalidInput,
) {
  let descriptionBlocks: BlockInput[] =
    record?.descriptionBlocks?.map(({ table, ...block }) => ({
      ...block,
      table: table?.map((row) => row.join("\t")).join("\n"),
    })) ?? [];
  let deckPlans = record?.deckPlans ?? [];
  const submitted = draft?.get("layoutEditor") === "1";
  if (submitted) {
    const texts = draft.getAll("blockText");
    const photos = draft.getAll("blockPhoto");
    const tables = draft.getAll("blockTable");
    const titlesEn = draft.getAll("blockTitleEn"), textsEn = draft.getAll("blockTextEn");
    const titlesZh = draft.getAll("blockTitleZh"), textsZh = draft.getAll("blockTextZh");
    descriptionBlocks = draft.getAll("blockTitle").map((title, index) => ({
      title,
      text: texts[index],
      titleEn: titlesEn[index],
      textEn: textsEn[index],
      titleZh: titlesZh[index],
      textZh: textsZh[index],
      photo: photos[index],
      table: tables[index],
    }));
    const planPhotos = draft.getAll("planPhoto");
    const planTitlesEn = draft.getAll("planTitleEn"), planTitlesZh = draft.getAll("planTitleZh");
    deckPlans = draft.getAll("planTitle").map((title, index) => ({ title, titleEn: planTitlesEn[index], titleZh: planTitlesZh[index], photo: planPhotos[index] ?? "" }));
  }
  const blocks = descriptionBlocks
    .map((block, index) => blockRow(block, index === error?.table?.blockIndex ? error : undefined))
    .join("");
  const plans = deckPlans.map(planRow).join("");
  return [
    editorGroup("description", "Блоки описания", `<input type="hidden" name="layoutEditor" value="1">
      <p>Разделяйте абзацы пустой строкой. Для таблицы укажите заголовки в первой строке и разделите столбцы знаком |. Можно вставить ячейки из электронной таблицы.</p>
      <div data-editor-rows>${submitted ? blocks : blocks || blockRow()}</div><template>${blockRow()}</template>
      <button type="button" data-editor-action="add">Добавить блок</button>`, "data-editor"),
    editorGroup("deck-plans", "Планировка судна", `<div data-editor-rows>${submitted ? plans : plans || planRow()}</div><template>${planRow()}</template>
      <button type="button" data-editor-action="add">Добавить схему</button>`, "data-editor"),
  ];
}

export function blockTable(source: string, blockIndex: number) {
  const label = "Блок " + (blockIndex + 1);
  if (source.length > 6000)
    throw new InvalidInput(`${label}. Сократите таблицу до 6000 символов.`, { blockIndex });
  if (!source.trim()) return undefined;
  const rows = source.split(/\r?\n/).flatMap((text, index) =>
    text.trim()
      ? [
          {
            line: index + 1,
            cells: text.split(text.includes("\t") ? "\t" : "|").map((cell) => cell.trim()),
          },
        ]
      : [],
  );
  const [header, ...body] = rows;
  if (!header.cells.every(Boolean)) {
    throw new InvalidInput(`${label}, строка ${header.line}. Укажите заголовок каждого столбца.`, {
      blockIndex,
      line: header.line,
    });
  }
  if (!body.length)
    throw new InvalidInput(`${label}. Добавьте строку под заголовками.`, { blockIndex, line: header.line });
  const mismatch = body.find((row) => row.cells.length !== header.cells.length);
  if (mismatch) {
    throw new InvalidInput(
      `${label}, строка ${mismatch.line}. Количество столбцов должно совпадать с заголовками.`,
      { blockIndex, line: mismatch.line },
    );
  }
  return rows.map((row) => row.cells);
}
