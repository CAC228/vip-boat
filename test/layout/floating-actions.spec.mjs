import { expect, test } from "@playwright/test";

test.skip(({ isMobile }) => !isMobile, "Touch controls");

async function tapBeside(page, target, selector, { video = false } = {}) {
  await expect(target).toBeVisible();
  const point = await target.evaluate(async (button, selector) => {
    await document.fonts.ready;
    const floating = document.querySelector(selector).getBoundingClientRect();
    const center = floating.top + floating.height / 2;
    const rect = button.getBoundingClientRect();
    scrollBy({ top: rect.top + rect.height / 2 - center, behavior: "instant" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    return { x, y, offset: Math.abs(y - center), gap: floating.left - box.right };
  }, selector);
  expect(point.offset).toBeLessThanOrEqual(1);
  if (video) {
    expect(point.gap, selector).toBeLessThan(0);
    await expect(page.locator(".visitor-chat-launcher")).toBeHidden();
    await expect(page.locator(".header__contact")).toBeHidden();
  } else {
    expect(point.gap, selector).toBeGreaterThanOrEqual(0);
    await expect(page.locator(selector)).toBeVisible();
  }
  expect(await target.evaluate((button, { x, y }) => button.contains(document.elementFromPoint(x, y)), point), selector).toBe(true);
  await page.touchscreen.tap(point.x, point.y);
  await expect(page.locator("#visitor-chat[open], #site-contact[open]")).toHaveCount(0);
}

test("contact and chat never take a tap meant for the next cruise photo", async ({ page }) => {
  await page.goto("/cruises");
  const gallery = page.locator(".editorial-list .editorial-carousel").nth(1);
  const next = gallery.locator(".carousel-arrow").last();
  const position = gallery.locator(".carousel-position");
  await expect(position).toHaveText("1 / 5");
  await tapBeside(page, next, ".header__contact");
  await expect(position).toHaveText("2 / 5");
  await tapBeside(page, next, ".visitor-chat-launcher");
  await expect(position).toHaveText("3 / 5");
});

test("floating actions clear the inline video without closing an open chat", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/arenda-yachty/meridian-381");
  const frame = page.locator(".vessel-video__player");
  const gear = frame.getByRole("button", { name: "Настройки видео" });
  const chat = page.locator(".visitor-chat-launcher");
  const phone = page.locator(".header__contact");
  const center = () => frame.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await center();
  await frame.getByRole("button", { name: "Смотреть видео" }).tap();
  await frame.getByRole("button", { name: "Пауза" }).tap();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    for (const selector of [".visitor-chat-launcher", ".header__contact"]) {
      await center();
      await expect(chat).toBeVisible();
      await expect(phone).toBeVisible();
      const before = await gear.boundingBox();
      await tapBeside(page, gear, selector, { video: true });
      await expect(frame.getByRole("combobox", { name: "Скорость" })).toBeVisible();
      expect((await gear.boundingBox()).x).toBeCloseTo(before.x);
      await gear.tap();
    }
  }
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(frame.locator("video")).toHaveJSProperty("controls", true);
  const alignBottom = delta => frame.evaluate((el, delta) => {
    const top = document.querySelector(".visitor-chat-launcher").getBoundingClientRect().top;
    scrollBy({ top: el.getBoundingClientRect().bottom - top - delta, behavior: "instant" });
  }, delta);
  await alignBottom(-4);
  await expect(chat).toBeVisible();
  await alignBottom(4);
  await expect(chat).toBeHidden();
  await page.setViewportSize({ width: 390, height: 740 });
  await expect(gear).toBeVisible();
  await center();
  await phone.tap();
  await page.locator("#site-contact .dialog-close").tap();
  await chat.tap();
  const draft = page.locator("#visitor-chat").getByRole("textbox");
  await draft.fill("Посмотреть яхту");
  await frame.evaluate(el => el.scrollIntoView({ block: "end", behavior: "instant" }));
  await expect(phone).toBeHidden();
  await expect(draft).toBeVisible();
  await expect(draft).toHaveValue("Посмотреть яхту");
  await center();
  await page.locator("#visitor-chat .dialog-close").tap();
  await expect(chat).toBeVisible();
  await expect(phone).toBeVisible();
});

test("inline video settings remain reachable after rotation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const social = page.locator(".social-videos");
  await social.getByRole("button", { name: "Смотреть видео" }).tap();
  await social.getByRole("button", { name: "Пауза" }).tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await tapBeside(page, social.getByRole("button", { name: "Настройки видео" }), ".visitor-chat-launcher", { video: true });
  await expect(social.getByRole("combobox", { name: "Скорость" })).toBeVisible();
});

test("gallery buttons clear the floating actions with autoplay and after rotation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const [url, controls] of [
    ["/", ".hero .carousel-autoplay-toggle, .reason-carousel .carousel-autoplay-toggle"],
    ["/en/cruises", ".editorial-carousel .carousel-autoplay-toggle"],
    ["/en/arenda-yachty", ".card-media-action, .catalog-pagination a"],
    ["/arenda-yachty/majesty-44", ".related-pager button"],
  ]) {
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[320, 740], [915, 412], [390, 844], [768, 1024]]) {
      await page.setViewportSize({ width, height });
      const targets = page.locator(controls);
      await expect(targets.first()).toBeVisible();
      await expect.poll(() => targets.evaluateAll(buttons => {
        const floating = document.querySelectorAll(".visitor-chat-launcher, .header__contact");
        const left = Math.min(...Array.from(floating, el => el.getBoundingClientRect().left));
        return buttons.filter(el => el.getBoundingClientRect().right > left).map(el => el.getAttribute("aria-label") || el.textContent);
      }), { message: url + " at " + width }).toEqual([]);
    }
  }
});
