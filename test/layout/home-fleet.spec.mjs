import { expect, test } from "@playwright/test";
import sharp from "sharp";

const meridian = '[data-vessel="meridian-381"]';

async function cardLayout(page, path) {
  await page.goto(path);
  const card = page.locator(meridian);
  await card.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  await card.locator("img").first().evaluate(img => img.decode());
  return card.evaluate(el => {
    const size = node => {
      const { width, height } = node.getBoundingClientRect();
      return [Math.round(width), Math.round(height)];
    };
    const image = el.querySelector("img");
    const grid = getComputedStyle(el.closest(".cards"));
    return {
      card: size(el), cover: size(el.querySelector(".card__media")),
      columns: grid.gridTemplateColumns.split(" ").length, gap: grid.gap,
      source: image.getAttribute("src"), sizes: image.sizes, variants: image.srcset,
      avif: el.querySelector("picture source")?.srcset, crop: getComputedStyle(image).objectFit,
      heading: getComputedStyle(el.querySelector("h2, h3")).font, price: el.querySelector(".card__price").textContent,
    };
  });
}

test("the same yacht has the catalog dimensions and cover on the home and related lists", async ({ page }) => {
  const catalog = await cardLayout(page, "/arenda-yachty");
  expect(catalog.crop).toBe("cover");
  for (const path of ["/", "/arenda-yachty/kalifornia-62"]) {
    expect(await cardLayout(page, path)).toEqual(catalog);
  }
});

test("an admin video replacement reaches previously cached cards on the first visit", async ({ page, isMobile }) => {
  for (const path of ["/", "/arenda-yachty", "/arenda-yachty/meridian-381"]) {
    await page.goto(path);
    const media = page.locator('[data-vessel="kalifornia-62"] .card__media');
    if (isMobile) {
      await media.getByRole("button", { name: /^Смотреть видео ·/ }).tap();
    } else {
      await media.getByRole("button", { name: "Предыдущий кадр" }).press("Enter");
      await media.getByRole("button", { name: "Смотреть видео", exact: true }).click();
    }
    const video = media.locator("video");
    await expect(video).toHaveAttribute("src", "/layout-fixtures/square.mp4");
    await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  }
});

test("the fixed wordmark keeps its white plate and blends the letters with the page", async ({ page }) => {
  await page.goto("/arenda-yachty");
  const logo = page.getByRole("link", { name: "Vip Boat", exact: true }).first();
  await page.evaluate(() => {
    const swatch = document.createElement("div");
    swatch.id = "backdrop-sample";
    swatch.style.cssText = "position:fixed;inset:0;z-index:49;pointer-events:none";
    document.body.append(swatch);
  });
  async function inkOn(background) {
    await page.locator("#backdrop-sample").evaluate((el, color) => { el.style.background = color; }, background);
    const { data, info } = await sharp(await logo.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x, y) => (info.width * y + x) * info.channels;
    for (const x of [4, info.width - 5]) {
      for (const y of [4, info.height - 5]) {
        expect(Array.from(data.subarray(at(x, y), at(x, y) + 3))).toEqual([255, 255, 255]);
      }
    }
    const ink = [];
    for (let y = 5; y < info.height - 5; y++) {
      for (let x = 6; x < info.width - 6; x++) {
        const i = at(x, y);
        const value = (data[i] + data[i + 1] + data[i + 2]) / 3;
        if (value < 150) ink.push(value);
      }
    }
    expect(ink.length).toBeGreaterThan(50);
    ink.sort((a, b) => a - b);
    return ink[Math.floor(ink.length / 4)];
  }
  const dark = await inkOn("#111111");
  const light = await inkOn("#ffffff");
  expect(dark).toBeGreaterThan(light + 45);
  await logo.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
});
