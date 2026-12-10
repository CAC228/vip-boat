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
    const list = el.closest(".cards");
    const grid = getComputedStyle(list);
    const gap = parseFloat(grid.columnGap);
    return {
      card: size(el), cover: size(el.querySelector(".card__media")),
      columns: Math.round((list.clientWidth + gap) / (el.getBoundingClientRect().width + gap)), gap: grid.gap,
      source: image.getAttribute("src"), sizes: image.sizes, variants: image.srcset,
      avif: el.querySelector("picture source")?.srcset, crop: getComputedStyle(image).objectFit,
      heading: getComputedStyle(el.querySelector("h2, h3")).font, price: el.querySelector(".card__price").textContent,
    };
  });
}

test("the same yacht has the catalog dimensions and cover on the home and related lists", async ({ page }) => {
  const catalog = await cardLayout(page, "/arenda-yachty");
  expect(catalog.crop).toBe("cover");
  const expectedCovers = { 320: [294, 160], 768: [178, 96], 1440: [334, 180] };
  const expected = expectedCovers[page.viewportSize().width];
  if (expected) expect(catalog.cover).toEqual(expected);
  for (const path of ["/", "/arenda-yachty/kalifornia-62"]) {
    expect(await cardLayout(page, path)).toEqual(catalog);
  }
});

test("the rental grid keeps the reference margins and switches from one to three columns at 768px", async ({ page }) => {
  await page.goto("/arenda-catera");
  for (const [width, columns, left, coverWidth, coverHeight] of [
    [390, 1, 15.6, 358.8, 195], [767, 1, 30.68, 705.64, 383.5], [768, 3, 206.4, 178.24, 96],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(async () => {
      const covers = await page.locator(".catalog-results .fleet-card").evaluateAll(nodes =>
        nodes.map(node => {
          const { x, y, width, height } = node.querySelector(".card__media").getBoundingClientRect();
          return { x, y, width, height, priceTop: node.querySelector(".card__price").getBoundingClientRect().top };
        }));
      const first = covers[0];
      const row = covers.filter(box => Math.abs(box.y - first.y) < 1);
      expect(row).toHaveLength(columns);
      for (const card of row) expect(Math.abs(card.priceTop - first.priceTop)).toBeLessThan(1);
      expect(Math.abs(first.x - left)).toBeLessThan(1);
      expect(Math.abs(first.width - coverWidth)).toBeLessThan(1);
      expect(Math.abs(first.height - coverHeight)).toBeLessThan(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }).toPass({ timeout: 3000 });
  }
});

test("the first six rental photographs fit in two rows on a laptop at normal zoom", async ({ page, isMobile }) => {
  test.skip(isMobile, "This scenario checks a laptop viewport.");
  for (const [width, height] of [[1280, 720], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    for (const catalog of ["arenda-yachty", "arenda-catera", "arenda-teplohoda"]) {
      await page.goto("/" + catalog);
      await page.evaluate(() => document.fonts.ready);
      const covers = await page.locator(".catalog-results .card__media").evaluateAll(nodes =>
        nodes.map(node => {
          const { left, top, width, height, bottom } = node.getBoundingClientRect();
          return { left, top, width, height, bottom };
        }));
      expect(covers).toHaveLength(6);
      expect(Math.abs(covers[0].height - width / 8)).toBeLessThan(1);
      for (let column = 0; column < 3; column++) {
        expect(covers[column].top).toBe(covers[0].top);
        expect(covers[column + 3].top).toBe(covers[3].top);
        expect(covers[column + 3].left).toBe(covers[column].left);
      }
      expect(covers[3].top).toBeGreaterThan(covers[0].bottom);
      expect(covers[3].bottom, catalog + " at " + width + "×" + height).toBeLessThanOrEqual(height);
    }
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

test("the letters reveal a photograph without an outline and stay filled on plain paper", async ({ page }) => {
  await page.goto("/arenda-yachty");
  const logo = page.getByRole("link", { name: "Vip Boat", exact: true }).first();
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  await page.evaluate(() => {
    const swatch = document.createElement("div");
    swatch.id = "backdrop-sample";
    swatch.style.cssText = "position:fixed;inset:0;z-index:49;pointer-events:none";
    document.querySelector("main").prepend(swatch);
  });
  async function pixelsOn(background) {
    await page.locator("#backdrop-sample").evaluate((el, color) => { el.style.background = color; }, background);
    return sharp(await logo.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  }
  const blue = 0x1689b2, orange = 0xee6b2a;
  const first = await pixelsOn("linear-gradient(90deg, #1689b2 50%, #ee6b2a 50%)");
  const second = await pixelsOn("linear-gradient(90deg, #ee6b2a 50%, #1689b2 50%)");
  const swatch = page.locator("#backdrop-sample");
  await swatch.evaluate(el => {
    el.style.removeProperty("background");
    el.style.backgroundColor = "white";
    el.classList.add("paper");
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const white = await sharp(await logo.screenshot()).removeAlpha().raw().toBuffer();
  const { width, height, channels } = first.info;
  let paper = 0, outline = 0, filled = 0;
  const cutout = [0, 0];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const offset = (y * width + x) * channels;
      const a = first.data.readUIntBE(offset, 3), b = second.data.readUIntBE(offset, 3);
      const left = x < width / 2;
      if (a === (left ? blue : orange) && b === (left ? orange : blue)) cutout[left ? 0 : 1]++;
      if (a === 0xffffff && b === 0xffffff) paper++;
      // The photograph and white paper both have a green channel of at least 107.
      // Any darker rim around the cutouts would introduce a third color.
      if (Math.min(first.data[offset + 1], second.data[offset + 1]) < 105) outline++;
      if (a !== b && white.readUIntBE(offset, 3) === 0x1f2b2e) filled++;
    }
  }
  expect(cutout[0], "blue background visible through the left letters").toBeGreaterThan(12);
  expect(cutout[1], "orange background visible through the right letters").toBeGreaterThan(12);
  expect(paper / ((width - 4) * (height - 4))).toBeGreaterThan(0.75);
  expect(outline, "no dark stroke around the photographic letters").toBe(0);
  expect(filled, "the openings are filled with ink over plain white").toBeGreaterThan(30);
  for (const viewportWidth of [390, 391]) {
    await page.setViewportSize({ width: viewportWidth, height: page.viewportSize().height });
    const edge = await pixelsOn("#19313c");
    const { width, height, channels } = edge.info;
    const redAt = (x, y) => edge.data[(y * width + x) * channels];
    // Both slices cross the plate from border to border, clear of the letters.
    const row = Array.from({ length: width }, (_, x) => redAt(x, 4));
    const column = Array.from({ length: height }, (_, y) => redAt(width - 5, y));
    for (const line of [row, column]) {
      const first = line.findIndex(value => value >= 230);
      const last = line.findLastIndex(value => value >= 230);
      expect(last - first).toBeGreaterThan(line.length - 5);
      expect(Math.min(...line.slice(first, last + 1)), `seam inside the plate at ${viewportWidth}px`).toBeGreaterThanOrEqual(220);
    }
  }
  await logo.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
});

test("the first screen keeps its layout as scripts and fonts arrive", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/(?:_next\/static\/.*\.js|fonts\/.*\.woff2)(?:\?|$)/, async route => {
    await gate;
    await route.continue();
  });
  const hero = page.locator(".hero--carousel");
  const pause = hero.getByRole("button", { name: "Остановить перелистывание" });
  function geometry() {
    return page.evaluate(() => [".header-logo", ".header__nav", ".header__right", ".hero__title", ".hero__cta a", ".hero .media-carousel__controls", ".strip", ".strip a"].map(selector => {
      const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
      return [x, y, width, height];
    }));
  }
  let first;
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(pause).toBeVisible();
    await expect(page.getByRole("banner")).toHaveCSS("color", "rgb(255, 255, 255)");
    // Let the browser paint the fallback on a slow first visit.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 300))));
    first = await geometry();
  } finally {
    release();
  }
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  const timer = hero.locator(".carousel-timer i");
  await expect(timer).toHaveAttribute("data-playing", "true");
  expect(await geometry()).toEqual(first);
  await pause.click();
  await expect(hero.getByRole("button", { name: "Возобновить перелистывание" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(hero.locator(".carousel-autoplay-toggle")).toBeHidden();
  await expect(timer).toHaveAttribute("data-playing", "false");
});
