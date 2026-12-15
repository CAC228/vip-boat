"use client";

import { useId, useRef, useState } from "react";
import type { Language } from "@/data/locale";
import { pastRentalDateText } from "@/data/enquiries";
import { calculatorRates, cateringCapacity, cateringOptions, estimateRental, minimumHours, moscowRentalTime, nextRentalStart, serviceLabel, type PublishedCalculator, type RentalPricing, type RentalSelection } from "@/lib/estimate";
import { elevatedHour, isWeekend, seasonOf, specialDate } from "@/lib/vessel-rates";
import { rub } from "@/lib/img";
import type { EnquireQuote } from "../EnquireForm";

const text = {
  ru: {
    title: "Рассчитайте аренду", trip: "Ваш рейс", date: "Дата", start: "Начало", hours: "Часов", guests: "Гостей", food: "Кейтеринг", extras: "Дополнительные услуги",
    choices: {none:"Без кейтеринга", buffet:"Фуршет", banquet:"Банкет"}, units:{booking:"за аренду",hour:"за час",guest:"за гостя"}, perGuest: "с человека",
    result: "Ваш расчёт", hire: "Аренда", hour: "ч", price: "Предварительная стоимость", ready: "Продолжить к заявке", chooseDate: "Выберите дату для расчёта.",
    notice: "В смету входят аренда и выбранные услуги. Окончательную стоимость менеджер подтвердит при бронировании.",
    total: "Предварительно", breakdown: "Детали", minimum: "Минимум", servings: "мест", editGuests: "Изменить число гостей",
    tooMany: (format: string, count: number) => `${format} на этом судне — до ${count} гостей. Уменьшите число гостей или выберите другой формат.`,
    high: "повышенный тариф", special: (label: string, price: boolean) => `${label}: ${price ? "особая цена" : "повышенный тариф"}`,
    peak: "Высокий сезон", season: "Сезон", weekend: "Пятница — воскресенье: повышенный тариф",
    band: (from: string, to: string) => `С ${from} до ${to} — повышенный тариф`, minimumHours: (hours: number) => `В это время аренда от ${hours} ч`,
  },
  en: {
    title: "Estimate your charter", trip: "Your trip", date: "Date", start: "Departure", hours: "Hours", guests: "Guests", food: "Catering", extras: "Extras",
    choices: {none:"No catering", buffet:"Reception", banquet:"Banquet"}, units:{booking:"per charter",hour:"per hour",guest:"per guest"}, perGuest: "per guest",
    result: "Your estimate", hire: "Charter", hour: "hr", price: "Estimated total", ready: "Continue to enquiry", chooseDate: "Choose a date to see the estimate.",
    notice: "Your estimate includes the charter and the services you select. Our team will confirm the final price when you book.",
    total: "Estimate", breakdown: "Breakdown", minimum: "Minimum", servings: "places", editGuests: "Change guest count",
    tooMany: (format: string, count: number) => `${format} seats up to ${count} guests on this vessel. Reduce your guest count or choose another format.`,
    high: "higher rate", special: (label: string, price: boolean) => `${label}: ${price ? "special price" : "higher rate"}`,
    peak: "High season", season: "Season", weekend: "Friday to Sunday: higher rate",
    band: (from: string, to: string) => `${from}–${to}: higher rate`, minimumHours: (hours: number) => `Minimum charter at this time: ${hours} hr`,
  },
  zh: {
    title: "估算租船费用", trip: "您的航程", date: "日期", start: "出发时间", hours: "小时", guests: "人数", food: "餐饮", extras: "附加服务",
    choices: {none:"无需餐饮", buffet:"酒会", banquet:"宴会"}, units:{booking:"每次租赁",hour:"每小时",guest:"每位"}, perGuest: "每位",
    result: "费用估算", hire: "船只租赁", hour: "小时", price: "预估总价", ready: "继续咨询", chooseDate: "请选择日期以查看预估费用。",
    notice: "预估费用包括租船和您选择的服务。预订时，工作人员会确认最终价格。",
    total: "预估价格", breakdown: "查看明细", minimum: "最低消费", servings: "个座位", editGuests: "修改宾客人数",
    tooMany: (format: string, count: number) => `这艘船的${format}最多可接待 ${count} 位宾客。请减少人数或选择其他餐饮形式。`,
    high: "高峰价", special: (label: string, price: boolean) => `${label}：${price ? "特殊价格" : "高峰价"}`,
    peak: "旺季", season: "航季", weekend: "周五至周日：高峰价",
    band: (from: string, to: string) => `${from}–${to}：高峰价`, minimumHours: (hours: number) => `该时段最少租用 ${hours} 小时`,
  },
} as const;

export function RentalEstimate({ vessel, config, language, onEnquire }: {
  vessel: RentalPricing & { name: string; slug: string }; config: PublishedCalculator; language: Language; onEnquire: (quote: EnquireQuote) => void;
}) {
  const copy = text[language];
  const guestField = useRef<HTMLSelectElement>(null);
  const summary = useRef<HTMLElement>(null);
  const dateErrorId = useId();
  const [today, setToday] = useState(() => moscowRentalTime(new Date()).date);
  const [selection, setSelection] = useState<RentalSelection>(() => ({
    ...nextRentalStart(new Date()),
    hours: Math.max(config.minHours, Math.min(2, config.maxHours)),
    guests: Math.min(8, vessel.capacity),
    catering: "none",
    extras: [],
  }));
  const meals = cateringOptions(config);
  const services = config.extras.filter(service => service.enabled);
  const pastDate = !!selection.date && selection.date < today;
  const rates = calculatorRates(config);
  const minimum = minimumHours(config, selection.date, selection.hour);
  const chosen = { ...selection, hours: Math.max(selection.hours, minimum) };
  const estimate = pastDate ? null : estimateRental(vessel, chosen, config);
  const clock = (hour: number) => String(hour % 24).padStart(2, "0") + ":00";
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(selection.date);
  const special = validDate ? specialDate(selection.date, rates) : undefined;
  const season = validDate ? seasonOf(selection.date, rates) : undefined;
  const band = rates.timeBand;
  const tariff = [
    special ? { text: copy.special(special.label, Boolean(special.price)), high: true } : null,
    !special && season === "peak" ? { text: copy.peak, high: rates.seasons.peak!.factor > 1 } : null,
    !special && season === "summer" ? { text: copy.season, high: rates.seasons.summer!.factor > 1 } : null,
    validDate && rates.weekend > 1 && isWeekend(selection.date) ? { text: copy.weekend, high: true } : null,
    band.factor > 1 && band.startHour !== band.endHour ? { text: copy.band(clock(band.startHour), clock(band.endHour)), high: elevatedHour(selection.date, selection.hour, { ...rates, weekend: 1, specialDates: [] }) } : null,
    minimum > config.minHours ? { text: copy.minimumHours(minimum), high: false } : null,
  ].filter(item => item !== null);
  const update = <K extends keyof RentalSelection>(key: K, value: RentalSelection[K]) =>
    setSelection(current => ({ ...current, [key]: value }));
  const money = estimate ? rub(estimate.total) : "—";
  const limit = cateringCapacity(vessel, selection.catering);
  const validation = selection.guests > limit ? copy.tooMany(copy.choices[selection.catering], limit) : null;

  function editGuests() {
    guestField.current?.scrollIntoView({ block: "center" });
    guestField.current?.focus({ preventScroll: true });
  }

  function continueToEnquiry() {
    const currentDate = moscowRentalTime(new Date()).date;
    setToday(currentDate);
    if (!estimate || selection.date < currentDate) return;
    onEnquire({
      vessel: vessel.name, slug: vessel.slug, selection: chosen, pricingRevision: config.revision,
      date: selection.date,
      start: `${String(selection.hour).padStart(2, "0")}:00`,
      duration: `${chosen.hours} ${copy.hour}`,
      guests: selection.guests,
      options: [copy.choices[selection.catering], ...estimate.extras.map(item => serviceLabel(item, language))],
      total: estimate.total,
    });
  }
  return (
    <section className="estimate" id="estimate" aria-labelledby="estimate-title">
      <header className="estimate__header pt-1.5 pb-6 px-0">
        <h2 id="estimate-title" className="h2">{copy.title}</h2>
        <p>{copy.notice}</p>
      </header>
      <div className="estimate__mobile-total hidden">
        <div><span>{copy.total}</span><strong>{money}</strong></div>
        <a className="link-arrow" href="#estimate-summary" onClick={event => {
          event.preventDefault();
          summary.current?.scrollIntoView({ block: "start" });
          summary.current?.focus({ preventScroll: true });
        }}>{copy.breakdown} ↓</a>
      </div>
      <div className="estimate__grid grid items-start">
        <div className="estimate__controls">
          <fieldset>
            <legend>{copy.trip}</legend>
            <div className="estimate__fields grid gap-2.5">
              <label className="estimate__date">{copy.date}<input name="date" type="date" min={today} value={selection.date}
                aria-invalid={pastDate || undefined} aria-describedby={pastDate ? dateErrorId : undefined}
                onFocus={() => setToday(moscowRentalTime(new Date()).date)} onChange={e => update("date", e.target.value)} /></label>
              <label>{copy.start}<select aria-label={copy.start} value={selection.hour} onChange={e => update("hour", Number(e.target.value))}
                data-high={validDate && elevatedHour(selection.date, selection.hour, rates) || undefined}>
                {Array.from({ length: 24 }, (_, hour) => {
                  const high = validDate && elevatedHour(selection.date, hour, rates);
                  return <option key={hour} value={hour} data-high={high || undefined}>{clock(hour)}{high ? " · " + copy.high : ""}</option>;
                })}
              </select></label>
              <label>{copy.hours}<select aria-label={copy.hours} value={chosen.hours} onChange={e => update("hours", Number(e.target.value))}>
                {Array.from({ length: config.maxHours - minimum + 1 }, (_, i) => <option key={i} value={i + minimum}>{i + minimum}</option>)}
              </select></label>
              <label>{copy.guests}<select ref={guestField} aria-label={copy.guests} value={selection.guests} onChange={e => update("guests", Number(e.target.value))}>
                {Array.from({ length: vessel.capacity }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select></label>
            </div>
          </fieldset>
          {tariff.length > 0 && <ul className="estimate__tariff" aria-live="polite">
            {tariff.map(item => <li key={item.text} data-high={item.high || undefined}>{item.text}</li>)}
          </ul>}
          {pastDate && <p className="estimate__validation mt-2.5 text-[#8e3027] text-sm" id={dateErrorId} role="status">{pastRentalDateText[language]}</p>}
          {meals.length > 1 && <fieldset>
            <legend>{copy.food}</legend>
            <div className="estimate__choices grid grid-cols-3 gap-2">
              {meals.map(item => {
                const seats = cateringCapacity(vessel, item.id);
                return (
                  <label key={item.id}>
                    <input type="radio" name="catering" value={item.id} checked={selection.catering === item.id} onChange={() => update("catering", item.id)} />
                    <span>
                      {copy.choices[item.id]}
                      {(item.perGuest > 0 || item.minimum > 0) && <>
                        <small>{rub(item.perGuest)} / {copy.perGuest}</small>
                        <small>{copy.minimum} {rub(item.minimum)}</small>
                      </>}
                      {seats < vessel.capacity && <small>{seats} {copy.servings}</small>}
                    </span>
                  </label>
                );
              })}
            </div>
            {validation && (
              <div className="estimate__validation mt-2.5 text-[#8e3027] text-sm">
                <p role="status">{validation}</p>
                <button className="plain-link" type="button" onClick={editGuests}>{copy.editGuests}</button>
              </div>
            )}
          </fieldset>}
          {services.length > 0 && <fieldset>
            <legend>{copy.extras}</legend>
            {services.map(item => (
              <label className="estimate__extra grid gap-2.5 min-h-11 border-b border-b-rule text-sm cursor-pointer" key={item.id}>
                <input type="checkbox" value={item.id} checked={selection.extras.includes(item.id)} onChange={e =>
                  update("extras", e.target.checked ? [...selection.extras, item.id] : selection.extras.filter(id => id !== item.id))
                } />
                <span>{serviceLabel(item, language)}</span><span>{rub(item.price)} <small>{copy.units[item.unit]}</small></span>
              </label>
            ))}
          </fieldset>}
        </div>
        <aside ref={summary} className="estimate__summary sticky" id="estimate-summary" tabIndex={-1} aria-label={copy.result}>
          <h3>{copy.result}</h3>
          <p className="mt-2 text-muted">{vessel.name}</p>
          {estimate ? (
            <dl className="estimate__lines text-sm mt-3.5 mb-4.5 mx-0">
              <div><dt>{copy.hire} · {chosen.hours} {copy.hour}</dt><dd>{rub(estimate.hire)}</dd></div>
              {!!estimate.food && <div><dt>{copy.food} · {selection.guests}</dt><dd>{rub(estimate.food)}</dd></div>}
              {estimate.extras.map(item => (
                <div key={item.id}><dt>{serviceLabel(item, language)}{item.quantity > 1 && <small> · {item.quantity} × {rub(item.unitPrice)}</small>}</dt><dd>{rub(item.price)}</dd></div>
              ))}
            </dl>
          ) : <p>{validation ?? copy.chooseDate}</p>}
          <div className="estimate__total grid gap-1 my-4 mx-0" aria-live="polite">
            <span>{copy.price}</span>
            <strong>{money}</strong>
          </div>
          <button className="btn btn--solid" type="button" disabled={!estimate} onClick={continueToEnquiry}>{copy.ready}</button>
        </aside>
      </div>
    </section>
  );
}
