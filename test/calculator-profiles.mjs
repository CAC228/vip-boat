import { rentalYear } from "./fixtures/rental-dates.mjs";
import assert from "node:assert/strict";
import { chromium, webkit } from "@playwright/test";

export async function verifyCalculatorProfiles({ base, password, call, json, version, restart }) {
  const common = "/api/admin/pricing";
  const scope = "arenda-catera";
  const scoped = common + "/" + scope;
  const yacht = common + "/arenda-yachty";
  const sailing = common + "/arenda-parusnyh-yacht";
  const publicPricing = "/api/v1/pricing/";
  const selection = { date: `${rentalYear}-01-11`, hour: 12, hours: 3, guests: 4, catering: "none", extras: [] };
  const first = await json(scoped);
  assert.equal(first.inherited, true);
  assert.equal((await call(common + "/unknown")).status, 404);
  assert.equal(
    (await call(scoped, "PATCH", { minHours: 4, maxHours: 2 }, version(first.revision))).status,
    422,
  );
  const browser = await chromium.launch();
  let proposal, savedQuote;
  try {
    const manager = await browser.newPage({ httpCredentials: { username: "admin", password } });
    await manager.goto(base + "/admin?section=pricing");
    const nav = manager.getByRole("navigation", { name: "Категория судна" });
    assert.equal(await nav.getByRole("link").count(), 5);
    await nav.getByRole("link", { name: "Катера", exact: true }).click();
    const editor = manager.locator("#pricing form.edit");
    await editor.locator("[name=minHours]").fill("3");
    await editor.locator("[name=maxHours]").fill("6");
    await editor.locator("[name=buffetEnabled]").selectOption("false");
    await editor.locator("[name=banquetEnabled]").selectOption("false");
    const rows = editor.locator(".calc-service");
    const existing = (id) =>
      rows.filter({ has: manager.locator('input[name="extra.id"][value="' + id + '"]') });
    await existing("serving").locator(":scope > summary").click();
    await existing("serving").getByRole("button", { name: "Удалить услугу" }).click();
    await existing("decor").locator(":scope > summary").click();
    await existing("decor").getByLabel("Название услуги").fill("Палубный декор");
    await existing("photographer").locator(":scope > summary").click();
    await existing("photographer").getByLabel("В калькуляторе").selectOption("false");
    for (const [label, translated, unit, price] of [
      ["Инструктор", "Onboard instructor", "hour", "1200"],
      ["Плед", "Blanket", "guest", "300"],
    ]) {
      await editor.getByRole("button", { name: "Добавить услугу" }).click();
      const row = rows.last();
      await row.getByLabel("Название услуги").fill(label);
      await row.getByLabel("Как считать").selectOption(unit);
      await row.getByLabel("Цена, ₽").fill(price);
      assert.match(await row.locator(":scope > summary").innerText(), new RegExp(label + ".*" + (unit === "hour" ? "за час" : "за гостя"), "s"));
      await row.getByText("Перевод названия").click();
      await row.getByLabel("English").fill(translated);
    }
    await editor.getByRole("button", { name: "Сохранить", exact: true }).click();
    await manager.locator(".saved").waitFor();
    assert.equal(new URL(manager.url()).searchParams.get("id"), scope);
    const config = await json(scoped);
    assert.equal(config.inherited, false);
    assert.equal((await call(scoped, "PATCH", { serving: 5000 }, version(config.revision))).status, 422);
    const live = await json(publicPricing + scope);
    assert.deepEqual(
      live.extras.map((s) => s.label),
      ["Палубный декор", "Инструктор", "Плед"],
    );
    assert.equal(config.extras.find((s) => s.id === "photographer").enabled, false);
    assert.equal((await json(yacht)).inherited, true);
    assert.equal((await json(yacht)).extras.find((s) => s.id === "decor").label, "Оформление палубы");
    const ids = live.extras.slice(1).map((s) => s.id);
    assert.equal(new Set(ids).size, 2);
    assert.equal(
      (await call(scoped, "PATCH", { extras: [live.extras[0], live.extras[0]] }, version(config.revision)))
        .status,
      422,
    );
    assert.equal((await call(scoped, "PATCH", { maxHours: 8 }, version(first.revision))).status, 409);
    for (const params of [
      { ...selection, hours: 2 },
      { ...selection, catering: "buffet" },
      { ...selection, extras: ["serving"] },
      { ...selection, extras: ["photographer"] },
      { ...selection, extras: [ids[0], ids[0]] },
    ]) {
      assert.equal(
        (await call("/api/v1/estimate", "POST", { slug: "demo-boat", selection: params })).status,
        422,
      );
    }
    assert.equal(
      (
        await call("/api/v1/estimate", "POST", {
          slug: "meridian-381",
          selection: { ...selection, extras: ids },
        })
      ).status,
      422,
    );
    const apiQuote = await json("/api/v1/estimate", "POST", {
      slug: "demo-boat",
      selection: { ...selection, extras: ids },
    });
    assert.equal(apiQuote.total, 25800);
    assert.deepEqual(
      apiQuote.extras.map((s) => [s.quantity, s.unitPrice, s.price]),
      [
        [3, 1200, 3600],
        [4, 300, 1200],
      ],
    );

    const customer = await browser.newPage({ timezoneId: "America/Los_Angeles" });
    await customer.clock.setFixedTime(new Date(`${rentalYear - 1}-12-31T20:45:00Z`));
    await customer.goto(base + "/arenda-catera/demo-boat#estimate");
    const calc = customer.locator("#estimate-drawer");
    const hours = calc.getByLabel("Часов", { exact: true });
    assert.equal(await hours.inputValue(), "3");
    assert.equal(await calc.locator("[name=date]").inputValue(), `${rentalYear}-01-01`);
    assert.equal(await calc.getByLabel("Начало", { exact: true }).inputValue(), "0");
    assert.doesNotMatch(await calc.locator(".estimate__header p").innerText(), /демонстрац|тестов|прототип/i);
    assert.deepEqual(await hours.locator("option").allTextContents(), ["3", "4", "5", "6"]);
    assert.equal(await calc.locator("[name=catering]").count(), 0);
    await calc.locator("[name=date]").fill(selection.date);
    await calc.getByLabel("Начало", { exact: true }).selectOption("12");
    await calc.getByLabel("Гостей", { exact: true }).selectOption("4");
    for (const id of ids) await calc.locator('input[value="' + id + '"]').check();
    assert.equal((await calc.locator(".estimate__total strong").innerText()).replace(/\D/g, ""), "25800");
    await calc.getByRole("button", { name: "Продолжить к заявке" }).click();
    const form = customer.locator("dialog.enquire-dialog form");
    assert.ok((await form.innerText()).includes("Инструктор"));
    await form.locator("[name=name]").fill("Гость калькулятора");
    await form.locator("[name=contact]").fill("category@example.invalid");
    for (const consent of ["data", "terms", "privacy"]) await form.locator("[name=" + consent + "]").check();
    await Promise.all([customer.waitForURL(/spasibo/), form.locator("button[type=submit]").click()]);
    proposal = (await json("/api/admin/enquiries?q=category%40example.invalid")).items[0];
    savedQuote = JSON.parse(proposal.estimate);
    assert.deepEqual(savedQuote, apiQuote);
    await manager.goto(base + "/admin?section=enquiries&id=" + proposal.id);
    await manager.locator(".quote-breakdown > summary").click();
    assert.match(await manager.locator("main").innerText(), /3\s*ч\s*=\s*3\s*600/);

    const commonBefore = await json(common);
    const openInherited = await json(yacht);
    await json(common, "PATCH", { decor: 17777 }, version(commonBefore.revision));
    assert.equal((await json(scoped)).revision, config.revision);
    assert.equal((await json(yacht)).decor, 17777);
    assert.equal((await call(yacht, "PATCH", { minHours: 5 }, version(openInherited.revision))).status, 409);
    const ship = await json(publicPricing + "arenda-teplohoda");
    assert.equal(ship.inherited, true);
    assert.equal(ship.decor, 17777);
    const shipQuote = await json("/api/v1/estimate", "POST", {
      slug: "siesta",
      selection: { ...selection, extras: ["decor"] },
    });
    assert.equal(shipQuote.extras[0].price, 17777);
    const sail = await json(sailing);
    await json(
      sailing,
      "PATCH",
      { buffetEnabled: false, banquetEnabled: true, extras: [], minHours: 5, maxHours: 5 },
      version(sail.revision),
    );

    await restart();
    assert.deepEqual((await json(scoped)).extras, config.extras);
    const current = await json(scoped);
    const updated = current.extras.map((s) => (s.id === ids[0] ? { ...s, label: "Гид", price: 999 } : s));
    await json(scoped, "PATCH", { extras: updated }, version(current.revision));
    assert.equal(
      (
        await call("/api/v1/enquiries", "POST", {
          name: "Устаревший расчёт",
          contact: "discard@example.invalid",
          terms: true,
          data: true,
          privacy: true,
          estimate: {
            slug: "demo-boat",
            selection: { ...selection, extras: ids },
            pricingRevision: apiQuote.pricingRevision,
            expectedTotal: apiQuote.total,
          },
        })
      ).status,
      409,
    );
    assert.equal((await json("/api/admin/enquiries?q=discard%40example.invalid")).total, 0);
    assert.equal((await json("/api/admin/enquiries/" + proposal.id)).estimate, proposal.estimate);
    const phone = await webkit.launch();
    try {
      const mobile = await phone.newPage({
        viewport: { width: 360, height: 800 },
        timezoneId: "Asia/Shanghai",
        httpCredentials: { username: "admin", password },
      });
      await mobile.clock.setFixedTime(new Date(`${rentalYear}-01-01T18:35:00Z`));
      await mobile.goto(base + "/en/arenda-catera/demo-boat#estimate");
      const mobileCalc = mobile.locator("#estimate-drawer");
      await mobileCalc.getByRole("checkbox", { name: /Onboard instructor/ }).waitFor();
      assert.equal(await mobileCalc.locator("[name=date]").inputValue(), `${rentalYear}-01-01`);
      assert.equal(await mobileCalc.getByLabel("Departure", { exact: true }).inputValue(), "22");
      assert.doesNotMatch(await mobileCalc.locator(".estimate__header p").innerText(), /\b(demo|test|sample)\b/i);
      assert.equal(await mobileCalc.getByRole("checkbox", { name: /Photographer/ }).count(), 0);
      assert.ok(await mobileCalc.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      const sailingPage = await mobile.goto(base + "/zh/arenda-parusnyh-yacht/pauline#estimate");
      assert.equal(sailingPage.status(), 200);
      const sailCalc = mobile.locator("#estimate-drawer[open]");
      await sailCalc.getByRole("radio", { name: /宴会/ }).waitFor();
      assert.doesNotMatch(await sailCalc.locator(".estimate__header p").innerText(), /演示|示例|测试/);
      assert.deepEqual(
        await sailCalc.locator("input[name=catering]").evaluateAll((ns) => ns.map((n) => n.value)),
        ["none", "banquet"],
      );
      assert.ok((await sailCalc.locator('label:has([value="banquet"])').textContent()).includes("宴会"));
      assert.equal(await sailCalc.getByRole("checkbox").count(), 0);
      await mobile.goto(base + "/admin?section=pricing&id=" + scope);
      const mode = mobile.locator('[name="rateMode"]');
      const initialMode = await mode.inputValue();
      await mobile.evaluate(() => document.fonts.ready);
      for (const width of [360, 390, 320, 360]) {
        await mobile.setViewportSize({ width, height: 800 });
        for (const value of ["vessel", "category"]) {
          await mode.selectOption(value);
          assert.equal(await mobile.locator("[data-rate-fields]").isVisible(), value === "vessel");
          assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), value + " at " + width);
        }
      }
      await mode.selectOption(initialMode);
      await mobile.getByRole("button", { name: "Вернуть общие настройки" }).click();
      await mobile.locator(".saved").waitFor();
      assert.equal((await json(scoped)).inherited, true);
      assert.equal((await json(scoped)).decor, 17777);
      assert.equal((await json(sailing)).inherited, false);
      assert.deepEqual((await json(sailing)).extras, []);
    } finally {
      await phone.close();
    }
  } finally {
    await browser.close();
  }
  console.log(
    "OK · category-specific calculators, manager-edited services, browser quote, immutable enquiry, mobile and inheritance after restart",
  );
}
