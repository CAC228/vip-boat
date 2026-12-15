document.addEventListener("click", event => {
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
  const lines = invalidTable.value.split("\n");
  const start = lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
  invalidTable.focus();
  invalidTable.setSelectionRange(start, start + lines[index].length);
  invalidTable.scrollTop = index * parseFloat(getComputedStyle(invalidTable).lineHeight);
}
