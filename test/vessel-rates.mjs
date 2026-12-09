import { rentalYear } from "./fixtures/rental-dates.mjs";
import assert from "node:assert/strict";
import { devices, webkit } from "@playwright/test";

export async function verifyVesselRates({ base, password, call, json, version, restart }) {
  const path = "/api/admin/vessels/nord";
  const trip = { date: `${rentalYear}-05-09`, hour: 19, hours: 2, guests: 4, catering: "none", extras: ["serving"] };
  const quote = (slug, selection = trip) => json("/api/v1/estimate", "POST", { slug, selection });
  const others = ["moulin-rouge", "meridian-381"];
  const before = await Promise.all(["nord", ...others].map(slug => quote(slug)));
  const browser = await webkit.launch();
  try {
    const customer = await browser.newPage({ ...devices["iPhone 13"] });
    await customer.goto(base + "/arenda-catera/nord#estimate");
    const calc = customer.locator("#estimate-drawer[open]");
    await calc.locator("[name=date]").waitFor();
    const manager = await browser.newPage({ ...devices["iPhone 13"], httpCredentials: { username: "admin", password } });
    await manager.goto(base + "/admin?boat=nord");
    const rates = manager.locator("#edit-rental-rates");
    assert.equal(await rates.getByLabel("Тарифы аренды").inputValue(), "category");
    await rates.getByLabel("Тарифы аренды").selectOption("vessel");
    const spring = rates.locator(".rate-season").filter({ hasText: "Весна" });
    await spring.locator("summary").click();
    await spring.getByLabel("С какого дня").fill("01.03");
    await spring.getByLabel("По какой день включительно").fill("21.05");
    await spring.getByLabel("Коэффициент").fill("0.8");
    await rates.getByLabel("Начало интервала").selectOption("21");
    await rates.getByLabel("Конец интервала").selectOption("7");
    await rates.getByLabel("Коэффициент времени суток").fill("1.5");
    await rates.getByRole("button", { name: "Добавить событие" }).click();
    await rates.getByLabel("Название события").fill("Салют 9 мая");
    await rates.getByLabel("Первый день").fill(trip.date);
    await rates.getByLabel("Цена за час, ₽").fill("12000");
    await rates.getByRole("button", { name: "Добавить событие" }).click();
    const forum = rates.locator("[data-editor-row]").last();
    await forum.getByLabel("Название события").fill("Форум");
    await forum.getByLabel("Первый день").fill(`${rentalYear}-06-03`);
    await forum.getByLabel("Последний день, если их несколько").fill(`${rentalYear}-06-05`);
    await forum.getByLabel("Цена за час, ₽").fill("14000");
    assert.ok(await manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const save = async (expected = 303) => {
      const [response] = await Promise.all([
        manager.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/admin"),
        manager.getByRole("button", { name: "Сохранить изменения" }).click(),
      ]);
      assert.equal(response.status(), expected);
      await manager.locator(expected === 303 ? ".saved" : '[role="alert"]').waitFor();
    };
    await spring.getByLabel("По какой день включительно").fill("");
    await save(422);
    assert.match(await manager.getByRole("alert").innerText(), /Укажите обе даты сезона/);
    assert.equal(await forum.getByLabel("Цена за час, ₽").inputValue(), "14000");
    assert.deepEqual(await quote("nord"), before[0]);
    await spring.getByLabel("По какой день включительно").fill("21.05");
    await save();
    assert.equal(await rates.getByLabel("Цена за час, ₽").first().inputValue(), "12000");
    const saved = await json(path);
    const rules = saved.rentalRates;
    assert.deepEqual(rules.seasons.spring, { from: "03-01", to: "05-21", factor: .8 });
    assert.deepEqual(rules.specialDates[0], { label: "Салют 9 мая", from: trip.date, to: trip.date, price: 12000 });
    assert.deepEqual((await json("/api/v1/vessels/nord")).rentalRates, rules);
    const actual = await quote("nord");
    assert.equal(actual.hire, 24000);
    assert.equal(actual.total, 29000);
    for (const date of [`${rentalYear}-06-03`, `${rentalYear}-06-04`, `${rentalYear}-06-05`]) {
      assert.equal((await quote("nord", { ...trip, date })).hire, 28000);
    }
    assert.deepEqual(await Promise.all(others.map(slug => quote(slug))), before.slice(1));
    assert.equal((await quote("nord", { ...trip, hour: 23 })).hire, 12000 + 9000);
    const quoted = await call("/api/v1/estimate", "POST", { slug: "nord", selection: trip, pricingRevision: before[0].pricingRevision });
    assert.equal(quoted.status, 409);

    await customer.reload();
    await calc.locator("[name=date]").fill(trip.date);
    await calc.getByLabel("Начало", { exact: true }).selectOption(String(trip.hour));
    await calc.getByLabel("Часов", { exact: true }).selectOption(String(trip.hours));
    await calc.getByLabel("Гостей", { exact: true }).selectOption(String(trip.guests));
    await calc.getByRole("checkbox", { name: /Сервировка/ }).check();
    const money = node => node.innerText().then(value => Number(value.replace(/\D/g, "")));
    assert.deepEqual(await Promise.all((await calc.locator(".estimate__lines dd").all()).map(money)), [24000,5000]);
    assert.equal(await money(calc.locator(".estimate__total strong")), actual.total);
    await calc.getByRole("button", { name: "Продолжить к заявке" }).click();
    const snapshot = JSON.parse(await customer.locator('dialog.enquire-dialog input[name="estimate"]').inputValue());
    assert.equal(snapshot.pricingRevision, actual.pricingRevision);
    assert.equal(snapshot.expectedTotal, actual.total);
    const lead = await json("/api/v1/enquiries", "POST", { name: "Гость", contact: "rates@example.invalid", privacy: true, data: true, terms: true, estimate: snapshot }, {}, 201);
    assert.deepEqual(JSON.parse((await json("/api/admin/enquiries/" + lead.id)).estimate), actual);
    await restart();
    assert.deepEqual((await json(path)).rentalRates, rules);
    assert.deepEqual(await quote("nord"), actual);

    const special = rules.specialDates[0];
    for (const invalid of [
      { seasons: { ...rules.seasons, spring: { ...rules.seasons.spring, to: "02-30" } } },
      { seasons: { ...rules.seasons, spring: { ...rules.seasons.spring, to: "05-22" } } },
      { specialDates: [special, { ...special, label: "Другой тариф" }] },
      { specialDates: [{ ...special, to: `${rentalYear}-05-08` }] },
      { timeBand: { ...rules.timeBand, endHour: rules.timeBand.startHour } },
    ]) {
      const response = await call(path, "PATCH", { rentalRates: { ...rules, ...invalid } }, version(saved.revision));
      assert.equal(response.status, 422);
    }
    assert.equal((await json(path)).revision, saved.revision);
    await manager.goto(base + "/admin?boat=nord");
    await forum.getByRole("button", { name: "Удалить событие" }).click();
    await save();
    assert.equal((await json(path)).rentalRates.specialDates.length, 1);
    assert.notEqual((await quote("nord", { ...trip, date: `${rentalYear}-06-04` })).hire, 28000);
    await manager.goto(base + "/admin?boat=nord");
    await rates.getByLabel("Тарифы аренды").selectOption("category");
    await save();
    assert.equal((await json(path)).rentalRates, null);
    assert.deepEqual(await quote("nord"), before[0]);
    assert.deepEqual(JSON.parse((await json("/api/admin/enquiries/" + lead.id)).estimate), actual);
  } finally {
    await browser.close();
  }
  console.log("OK · vessel calendar, special date, overnight quote, mobile admin and customer, unchanged peers, immutable enquiry");
}
