import { expect, test } from "@playwright/test";
import sharp from "sharp";

async function checkUnderline(page, target) {
  await target.evaluate(async el => {
    el.scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect(target).toHaveCSS("text-decoration-line", "none");
  const before = await target.boundingBox();
  // При повторном наведении locator.hover() в WebKit сам прокручивает страницу.
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await expect(target).toHaveCSS("text-decoration-line", "underline");
  expect(await target.boundingBox()).toEqual(before);
  const clip = await target.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rect = range.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(el).fontSize) * .3;
    return {
      x: Math.ceil(rect.x) + 1, y: Math.floor(rect.y),
      width: Math.floor(rect.width) - 4, height: Math.ceil(rect.height + padding),
    };
  });
  const image = await page.screenshot({ clip, scale: "css" });
  const { data, info } = await sharp(image).greyscale().raw().toBuffer({ resolveWithObject: true });
  const ink = Array.from({ length: info.height }, (_, row) => {
    const pixels = data.subarray(row * info.width, (row + 1) * info.width);
    return pixels.filter(value => value < 190).length / info.width;
  });
  const line = ink.findIndex(ratio => ratio > .98);
  expect(line, "continuous underline below the text").toBeGreaterThan(info.height / 2);
  expect(ink[line - 1], "gap between descenders and underline").toBe(0);
  expect(ink.filter(value => value > .98).length, "thin underline").toBeLessThanOrEqual(2);
  await page.mouse.move(clip.x + clip.width / 2, clip.y + line + .5);
  await expect(target).toHaveCSS("text-decoration-line", "underline");
}

test("hover underlines clear the descenders of contact numbers and model names", async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, "Mouse hover");
  await page.goto("/");
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  await page.evaluate(() => document.fonts.ready);
  for (const viewport of [page.viewportSize(), { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.locator(".header__contact").click();
    const phone = page.locator("#site-contact .contact-dialog__phone");
    await expect(phone).toHaveAttribute("href", /^tel:/);
    await checkUnderline(page, phone);
    await page.mouse.move(5, 5);
    await expect(phone).toHaveCSS("text-decoration-line", "none");
    await page.locator("#site-contact .modal__close").focus();
    await page.keyboard.press("Tab");
    if (browserName === "webkit") await phone.focus();
    await expect(phone).toBeFocused();
    await expect(phone).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Escape");
    await expect(page.locator("#site-contact")).toBeHidden();
    await checkUnderline(page, page.locator(".featured__match-name").filter({ hasText: "Meridian 381" }).first());
  }
});
