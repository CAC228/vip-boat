import { expect, test } from "@playwright/test";

test.skip(({ isMobile }) => !isMobile, "Touch controls");

async function tapBeside(page, target, selector) {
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
    return { x, y, offset: Math.abs(y - center), gap: floating.left - box.right, hit: button.contains(document.elementFromPoint(x, y)) };
  }, selector);
  expect(point.offset).toBeLessThanOrEqual(1);
  expect(point.gap, selector).toBeGreaterThanOrEqual(0);
  expect(point.hit, selector).toBe(true);
  // A locator tap could scroll the target out from under the floating button.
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

test("inline video settings remain reachable alongside chat", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/arenda-yachty/meridian-381");
  const frame = page.locator(".vessel-video__player");
  await frame.getByRole("button", { name: "Смотреть видео" }).tap();
  await frame.getByRole("button", { name: "Пауза" }).tap();
  await tapBeside(page, frame.getByRole("button", { name: "Настройки видео" }), ".visitor-chat-launcher");
  await expect(frame.getByRole("combobox", { name: "Скорость" })).toBeVisible();

  await page.goto("/");
  const social = page.locator(".social-videos");
  await social.getByRole("button", { name: "Смотреть видео" }).tap();
  await social.getByRole("button", { name: "Пауза" }).tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await tapBeside(page, social.getByRole("button", { name: "Настройки видео" }), ".visitor-chat-launcher");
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
