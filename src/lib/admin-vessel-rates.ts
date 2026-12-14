import { editorGroup, escape, InvalidInput } from "./admin-layout";
import { seasonNames, type Season, type SpecialRate, type VesselRates } from "./vessel-rates";

const seasons = Object.keys(seasonNames) as Season[];
const numeric = (value: string | null) => value?.trim() ? Number(value) : undefined;
const amount = 'type="number" step="any" min="0" max="20" required';

function input(name: string, label: string, value: string | number | undefined, props: string) {
  return `<label>${label}<input name="${name}" value="${escape(value)}" ${props}></label>`;
}

function hourSelect(name: string, label: string, value: string | number, last: number) {
  const options = Array.from({ length: last + 1 }, (_, hour) =>
    `<option value="${hour}"${String(hour) === String(value) ? " selected" : ""}>${String(hour).padStart(2, "0")}:00</option>`);
  return `<label>${label}<select name="${name}">${options.join("")}</select></label>`;
}

function eventValues(form: URLSearchParams) {
  const labels = form.getAll("special.label");
  const dates = form.getAll("special.from"), ends = form.getAll("special.to"), prices = form.getAll("special.price");
  return labels.map((label, index) => ({
    label: label.trim(), from: dates[index] ?? "", to: ends[index] ?? "", price: prices[index] ?? "",
  }));
}

function eventEditor(event: Partial<Omit<SpecialRate, "price"> & { price: number | string }> = {}) {
  return `<div data-editor-row><div class="fields">
    ${input("special.label", "Название события", event.label, 'maxlength="120" required')}
    ${input("special.price", "Цена за час, ₽", event.price, 'type="number" min="1" max="10000000" step="1" required')}
    ${input("special.from", "Первый день", event.from, 'type="date" required')}
    ${input("special.to", "Последний день, если их несколько", event.to === event.from ? "" : event.to, 'type="date"')}
    </div><button type="button" data-editor-action="remove">Удалить событие</button></div>`;
}

const displayDay = (day?: string) => day ? day.split("-").reverse().join(".") : "";
const monthDay = (value: string) => value.split(".").reverse().map(n => n.padStart(2, "0")).join("-");

export function vesselRatesEditor(saved: VesselRates | null | undefined, inherited: VesselRates, draft?: URLSearchParams) {
  const rates = saved ?? inherited;
  const form = draft?.has("rateMode") ? draft : undefined;
  const custom = form ? form.get("rateMode") === "vessel" : !!saved;
  const value = (name: string, fallback: string | number) => form?.get(name) ?? fallback;
  const dates = 'type="text" inputmode="text" placeholder="ДД.ММ" maxlength="5" pattern="[0-9]{1,2}[.][0-9]{1,2}"';
  const seasonsHtml = seasons.map(key => {
    const range = rates.seasons[key];
    const prefix = "season." + key + ".";
    const from = value(prefix + "from", displayDay(range?.from)), to = value(prefix + "to", displayDay(range?.to));
    const factor = value(prefix + "factor", range?.factor ?? 1);
    const summary = from || to ? `${from} – ${to} · ×${String(factor).replace(".", ",")}` : "Даты не заданы";
    return `<details class="rate-season border-b border-b-rule"${form && (from || to) ? " open" : ""}><summary>${seasonNames[key]} <small>${escape(summary)}</small></summary><div class="fields">
      ${input(prefix + "from", "С какого дня", from, dates)}
      ${input(prefix + "to", "По какой день включительно", to, dates)}
      ${input(prefix + "factor", "Коэффициент", factor, amount)}
      </div></details>`;
  }).join("");
  const events = form ? eventValues(form) : rates.specialDates;
  return editorGroup("rental-rates", "Коэффициенты аренды",
    `<label>Тарифы аренды<select name="rateMode">
      <option value="category"${custom ? "" : " selected"}>По правилам категории</option>
      <option value="vessel"${custom ? " selected" : ""}>Свои для этого судна</option></select></label>
    <fieldset class="vessel-rates" data-rate-fields ${custom ? "" : "hidden disabled"}><legend>Календарь судна</legend>
    <p>Сезоны повторяются каждый год. Укажите день и месяц. Чтобы пропустить сезон, оставьте обе даты пустыми. Высокий сезон имеет приоритет. Вне сезонов действует базовая цена.</p>
    ${seasonsHtml}
    <fieldset><legend>Дни недели и время</legend><div class="fields">
    ${input("rateWeekend", "Коэффициент с пятницы по воскресенье", value("rateWeekend", rates.weekend), amount)}
    ${hourSelect("band.start", "Начало интервала", value("band.start", rates.timeBand.startHour), 23)}
    ${hourSelect("band.end", "Конец интервала", value("band.end", rates.timeBand.endHour), 24)}
    ${input("band.factor", "Коэффициент времени суток", value("band.factor", rates.timeBand.factor), amount)}
    </div><p>Время петербургское. Конечный час считается по обычному тарифу. Коэффициент 1 сохраняет цену.</p></fieldset>
    <fieldset data-editor><legend>Особые даты</legend><p>Для салюта можно задать один день, для форума — период. Цена за час заменяет все коэффициенты аренды.</p>
    <div data-editor-rows>${events.map(eventEditor).join("")}</div><template>${eventEditor()}</template>
    <button type="button" data-editor-action="add">Добавить событие</button></fieldset></fieldset>`);
}

export const vesselRatesScript = `
document.addEventListener("change", event => {
  if (event.target.name !== "rateMode") return;
  const fields = event.target.form.querySelector("[data-rate-fields]");
  fields.disabled = fields.hidden = event.target.value !== "vessel";
});
document.addEventListener("input", event => {
  const season = event.target.closest(".rate-season");
  if (!season) return;
  const [from, to, factor] = Array.from(season.querySelectorAll("input"), field => field.value);
  season.querySelector("small").textContent = from || to ? from + " – " + to + " · ×" + factor.replace(".", ",") : "Даты не заданы";
});`;

export function parseVesselRates(form: URLSearchParams) {
  if (form.get("rateMode") === "category") return null;
  if (form.get("rateMode") !== "vessel") throw new InvalidInput("Выберите правила категории или собственный тариф судна.");
  const ranges = Object.fromEntries(seasons.map(key => {
    const prefix = "season." + key + ".";
    const from = form.get(prefix + "from")?.trim() ?? "", to = form.get(prefix + "to")?.trim() ?? "";
    if (Boolean(from) !== Boolean(to)) throw new InvalidInput("Укажите обе даты сезона «" + seasonNames[key] + "».");
    return [key, from || to ? { from: monthDay(from), to: monthDay(to), factor: numeric(form.get(prefix + "factor")) } : null];
  }));
  return {
    seasons: ranges, weekend: numeric(form.get("rateWeekend")),
    timeBand: { startHour: numeric(form.get("band.start")), endHour: numeric(form.get("band.end")), factor: numeric(form.get("band.factor")) },
    specialDates: eventValues(form).map(row => ({ ...row, to: row.to || row.from, price: numeric(row.price) })),
  };
}
