import { randomUUID } from "node:crypto";
import { escape } from "./admin-layout";
import type { ExtraService } from "./estimate";

const keys = ["id", "label", "price", "unit", "enabled", "en", "zh"] as const;
type Row = Partial<Record<(typeof keys)[number], string | number | boolean>>;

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
    '<div class="calc-service" data-editor-row><input type="hidden" name="extra.id" value="' +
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
    '<button type="button" data-editor-action="remove">Удалить услугу</button></div>'
  );
}

export function serviceEditor(extras: ExtraService[], draft?: URLSearchParams) {
  const rows = draft?.has("calculatorEditor") ? formRows(draft) : extras;
  return (
    '<input type="hidden" name="calculatorEditor" value="1"><fieldset data-editor class="calc-services"><legend>Дополнительные услуги</legend>' +
    "<div data-editor-rows>" +
    rows.map(serviceRow).join("") +
    "</div><template>" +
    serviceRow() +
    "</template>" +
    '<button type="button" data-editor-action="add">Добавить услугу</button></fieldset>'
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
