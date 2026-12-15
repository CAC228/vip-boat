import assert from "node:assert/strict";
import test from "node:test";
import { leadMessage, leadSubject } from "../src/lib/lead-message.ts";

const admin = "https://rentmarine.ru/admin?section=enquiries&id=1";

test("a rental enquiry lists the guest, the calculator choice and the admin link", () => {
  const lead = {
    id: "1", createdAt: "2026-12-14T10:00:00Z", name: "Анна", contact: "+7 900 000-00-00",
    message: "Нужен   торт\nи цветы", campaign: { utm_source: "yandex" },
    estimate: JSON.stringify({ vessel: "Яхта Meridian 381", date: "2026-12-20", start: "12:00", duration: "3 ч", guests: 6, options: ["Фуршет", "Фотограф"], total: 26345 }),
  };
  const text = leadMessage(lead, admin);
  assert.equal(leadSubject(lead), "Vip Boat · Заявка на аренду");
  for (const line of ["Имя: Анна", "Контакт: +7 900 000-00-00", "Судно: Яхта Meridian 381", "Когда: 20.12.2026, 12:00, 3 ч",
    "Гостей: 6", "Опции: Фуршет, Фотограф", "Комментарий: Нужен торт и цветы", "Источник: utm_source=yandex", "Открыть в панели: " + admin]) {
    assert.ok(text.includes(line), line);
  }
  assert.match(text, /Сумма по калькулятору: 26.345 ₽/);
});

test("an owner enquiry and a damaged estimate still produce a short message", () => {
  const lead = { id: "2", createdAt: "", name: "Олег", contact: "oleg@example.invalid", message: "", estimate: "{",
    boat: { boat: "Альта", type: "Теплоход", capacity: "50", pier: "Наб. Макарова" } };
  const text = leadMessage(lead, admin);
  assert.equal(leadSubject(lead), "Vip Boat · Заявка судовладельца");
  assert.ok(text.includes("Судно: Альта") && text.includes("Причал: Наб. Макарова"));
  assert.ok(!text.includes("Комментарий") && !text.includes("Сумма"));
  assert.ok(leadMessage({ ...lead, message: "x".repeat(10000) }, admin).length <= 3900);
});
