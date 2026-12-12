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
