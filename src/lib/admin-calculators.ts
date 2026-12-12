import { randomUUID } from "node:crypto";
import { editorGroup, escape } from "./admin-layout";
import type { ExtraService } from "./estimate";

const keys = ["id", "label", "price", "unit", "enabled", "en", "zh"] as const;
type Row = Partial<Record<(typeof keys)[number], string | number | boolean>>;
const units = { booking: "за аренду", hour: "за час", guest: "за гостя" };
const number = new Intl.NumberFormat("ru-RU");
export const serviceScript = `
function updateService(event) {
  const service = event.target.closest("details.calc-service");
  if (!service) return;
  const value = key => service.querySelector('[name="extra.' + key + '"]').value;
  const price = value("price");
  service.querySelector("[data-service-name]").textContent = value("label").trim() || "Новая услуга";
  service.querySelector("[data-service-rate]").textContent = price === "" ? "Цена не указана" :
    new Intl.NumberFormat("ru-RU").format(Number(price)) + " ₽ " + ${JSON.stringify(units)}[value("unit")];
  service.querySelector("[data-service-hidden]").hidden = value("enabled") !== "false";
}
document.addEventListener("input", updateService);
document.addEventListener("change", updateService);`;

function formRows(form: URLSearchParams) {
  const values = Object.fromEntries(keys.map((key) => [key, form.getAll("extra." + key)]));
  return values.label.map(
    (_, index) =>
      Object.fromEntries(keys.map((key) => [key, values[key][index]?.trim() ?? ""])) as Record<
        (typeof keys)[number],
        string
      >,
  );
}

function serviceRow(row: Row = {}) {
  const unit = units[row.unit as keyof typeof units] ?? units.booking;
  const rate = row.price == null || row.price === "" ? "Цена не указана" : number.format(Number(row.price)) + " ₽ " + unit;
  const input = (key: keyof Row, label: string, attrs: string) =>
    "<label>" +
    label +
    '<input name="extra.' +
    key +
    '" value="' +
    escape(String(row[key] ?? "")) +
    '" ' +
    attrs +
    "></label>";
  const select = (key: keyof Row, label: string, choices: Record<string, string>, fallback: string) =>
    "<label>" +
    label +
    '<select name="extra.' +
    key +
    '">' +
    Object.entries(choices)
      .map(
        ([v, text]) =>
          '<option value="' +
          v +
          '"' +
          (String(row[key] ?? fallback) === v ? " selected" : "") +
          ">" +
          text +
          "</option>",
      )
      .join("") +
    "</select></label>";
  return (
    '<details class="calc-service" data-editor-row><summary><span class="service-summary inline-flex flex-wrap items-baseline wrap-anywhere"><strong data-service-name>' +
    escape(String(row.label || "Новая услуга")) +
    '</strong><span data-service-hidden' + (String(row.enabled) === "false" ? "" : " hidden") +
    '>Скрыта</span><span data-service-rate>' + escape(rate) +
    '</span></span></summary><div class="service-fields grid gap-3 pt-0.5 pb-4 px-0"><input type="hidden" name="extra.id" value="' +
    escape(String(row.id ?? "")) +
    '">' +
    '<div class="fields">' +
    input("label", "Название услуги", 'required maxlength="120"') +
    select("enabled", "В калькуляторе", { true: "Показывать", false: "Скрыть" }, "true") +
    input("price", "Цена, ₽", 'type="number" step="1" min="0" max="10000000" required') +
    select(
      "unit",
      "Как считать",
      { booking: "Один раз за аренду", hour: "За каждый час", guest: "За каждого гостя" },
      "booking",
    ) +
    "</div>" +
    '<details><summary>Перевод названия</summary><div class="fields">' +
    input("en", "English", 'lang="en" maxlength="120"') +
    input("zh", "中文", 'lang="zh" maxlength="120"') +
    "</div></details>" +
    '<button type="button" data-editor-action="remove">Удалить услугу</button></div></details>'
  );
}

export function serviceEditor(extras: ExtraService[], draft?: URLSearchParams) {
  const rows = draft?.has("calculatorEditor") ? formRows(draft) : extras;
  return editorGroup("extras", "Дополнительные услуги",
    '<input type="hidden" name="calculatorEditor" value="1">' +
    "<div data-editor-rows>" +
    rows.map(serviceRow).join("") +
    "</div><template>" +
    serviceRow() +
    "</template>" +
    '<button type="button" data-editor-action="add">Добавить услугу</button>', 'data-editor class="calc-services"'
  );
}

export function parseServices(form: URLSearchParams) {
  return formRows(form).map((row) => ({
    ...row,
    id: row.id || "extra-" + randomUUID(),
    price: row.price === "" ? undefined : Number(row.price),
    enabled: row.enabled === "true" ? true : row.enabled === "false" ? false : row.enabled,
  }));
}
