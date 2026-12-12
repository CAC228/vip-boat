import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.use({ deviceScaleFactor: 2 });

test("the visible cross stays centred in the chat and other dialog buttons", async ({ page }) => {
  await page.route("https://3dmytour.ru/**", route => route.fulfill({ contentType: "text/html", body: "<title>Tour</title>" }));
  await page.goto("/arenda-yachty/azimut-62");
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  const launcher = page.getByRole("button", { name: "Чат", exact: true });

  async function checkClose(selector, light = false) {
    const dialog = page.locator(selector + "[open]");
    const button = dialog.getByRole("button", { name: "Закрыть", exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect([box.width, box.height]).toEqual([44, 44]);
    // Измеряем сам крестик, исключая рамку и обводку фокуса.
    const { data, info } = await sharp(await button.screenshot()).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
    const xs = [], ys = [];
    for (let y = Math.ceil(info.height / 4); y < info.height * .75; y++) {
      for (let x = Math.ceil(info.width / 4); x < info.width * .75; x++) {
        const value = data[y * info.width + x];
        if (light ? value > 185 : value < 120) { xs.push(x); ys.push(y); }
      }
    }
    for (const [pixels, size] of [[xs, info.width], [ys, info.height]]) {
      const start = Math.min(...pixels), end = Math.max(...pixels) + 1;
      expect(end - start, selector + " visible strokes").toBeGreaterThan(size * .20);
      expect(Math.abs(start + end - size) / 2, selector + " centre offset").toBeLessThanOrEqual(size / 44);
    }
    await button.click();
    await expect(dialog).toHaveCount(0);
  }

  await launcher.click();
  await checkClose("#visitor-chat", true);
  await expect(launcher).toBeFocused();
  await page.locator(".header__contact").click();
  await checkClose("#site-contact");
  await page.locator(".header__contact").click();
  await page.locator(".contact-dialog__callback").click();
  await checkClose(".enquire-dialog");
  await page.locator(".vessel-gallery__all").click();
  await checkClose(".vessel-lightbox");
  await page.locator(".vessel-gallery__tour").click();
  await checkClose(".vessel-tour");
  await page.locator("button[aria-controls='estimate-drawer']").click();
  await checkClose("#estimate-drawer");
});

test("the floating chat leaves the page scrollable and the site menu usable", async ({ page, isMobile }) => {
  await page.goto("/");
  const launcher = page.locator(".visitor-chat-launcher");
  const chat = page.locator("#visitor-chat[open]");
  const menu = page.locator("#site-menu");
  const burger = page.locator(".burger");
  const draft = "Подберите яхту на 6 гостей";
  await launcher.click();
  await expect(chat.getByRole("checkbox")).toBeVisible();
  await expect(chat.locator(".visitor-chat__intro")).toHaveText("Поможем подобрать судно, маршрут и услуги для вашей прогулки.");
  await expect(page.locator('footer a[href="/ai-content-agreement"]')).toHaveCount(0);
  expect(await chat.evaluate(el => el.matches(":modal"))).toBe(false);
  await expect(page.locator("body")).not.toHaveCSS("overflow-y", "hidden");
  await chat.getByRole("textbox").fill(draft);
  await chat.getByRole("checkbox").check();

  if (!isMobile) {
    const position = await chat.boundingBox();
    await page.mouse.move(80, 260);
    await page.mouse.wheel(0, 460);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    expect(await chat.boundingBox()).toEqual(position);
  }
  await burger.click();
  await expect(menu).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow-y", "hidden");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(chat).toBeVisible();
  await expect(page.locator("body")).not.toHaveCSS("overflow-y", "hidden");

  await burger.click();
  await menu.locator('a[href="/arenda-yachty"]').first().click();
  await expect(page).toHaveURL(/\/arenda-yachty$/);
  await expect(chat.getByRole("checkbox")).toBeChecked();
  const input = chat.getByRole("textbox");
  await expect(input).toHaveValue(draft);
  await input.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(launcher).toBeFocused();
  await launcher.click();
  await expect(chat.getByRole("textbox")).toHaveValue(draft);
  await expect(chat.getByRole("checkbox")).toBeChecked();
});

test("the chat preserves a draft when reconnecting on a short screen", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  let unavailable = true;
  await page.route("**/api/v1/chat?socket=1", route => unavailable ? route.fulfill({ status: 503 }) : route.continue());
  await page.goto("/cruises");
  const launcher = page.getByRole("button", { name: "Чат", exact: true });
  await launcher.click();
  const chat = page.getByRole("dialog", { name: "Чат Vip Boat" });
  const input = chat.getByRole("textbox");
  const send = chat.getByRole("button", { name: "Отправить" });
  await expect(chat.getByRole("alert")).toBeVisible();
  await input.fill("Что входит в круиз?");
  await expect(send).toBeDisabled();
  await expect(send).toBeInViewport({ ratio: 1 });
  const retry = chat.getByRole("button", { name: "Повторить" });
  await retry.click();
  await expect(chat.getByRole("alert")).toBeVisible();
  unavailable = false;
  await expect(chat.getByRole("checkbox")).toBeVisible();
  await expect(chat.getByRole("alert")).toHaveCount(0);
  await expect(input).toHaveValue("Что входит в круиз?");
  await expect(send).toBeInViewport({ ratio: 1 });
  await chat.getByRole("checkbox").check();
  await send.click({ trial: true });
  await input.press("Escape");
  await expect(launcher).toBeFocused();
});

test("chat keeps consent, the draft and the send button usable when a phone rotates", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByRole("button", { name: "Чат", exact: true }).click();
  const chat = page.locator("#visitor-chat[open]");
  const consent = chat.getByRole("checkbox");
  const message = chat.getByRole("textbox", { name: "Сообщение" });
  const send = chat.getByRole("button", { name: "Отправить" });
  await expect(consent).toBeVisible();
  await message.fill("Подберите яхту на 6 гостей");

  for (const [width, height] of [[568, 320], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.locator(".burger").click({ trial: true });
    await expect(async () => {
      const intro = await chat.locator(".visitor-chat__intro").boundingBox();
      const form = await chat.locator("form").boundingBox();
      const panel = await chat.boundingBox();
      const submit = await send.boundingBox();
      expect(intro.height).toBeGreaterThan(60);
      expect(intro.y + intro.height).toBeLessThanOrEqual(form.y + 1);
      expect(submit.y + submit.height).toBeLessThanOrEqual(Math.min(panel.y + panel.height, height));
      expect(await chat.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }).toPass({ timeout: 2000 });
    if (width === 568) await consent.click();
    await expect(consent).toBeChecked();
    await expect(message).toHaveValue("Подберите яхту на 6 гостей");
    await send.click({ trial: true });
  }
  await chat.getByRole("button", { name: "Закрыть" }).click();
  await expect(chat).toHaveCount(0);
});
