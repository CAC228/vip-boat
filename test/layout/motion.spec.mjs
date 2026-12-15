import { expect, test } from "@playwright/test";
import { changeFrame, swipeFrame } from "./carousel.mjs";

const secondHeroImage = /\/media\/meridian-381-cover-\d+\.(?:avif|webp)(?:\?|$)/;
const meridian = "/arenda-yachty/meridian-381";

async function openHero(page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const hero = page.locator(".hero .media-carousel");
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  const cover = hero.locator("img").first();
  await expect.poll(() => cover.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  return hero;
}

test("a failed or decoding slide keeps the last photograph and can be retried", async ({ page, isMobile }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let fail = true;
  await page.route(secondHeroImage, async route => {
    await gate;
    if (fail) await route.abort();
    else await route.continue();
  });
  try {
    const hero = await openHero(page);
    const position = hero.locator(".carousel-position > span").first();
    const src = await hero.locator("img").first().evaluate(img => img.currentSrc);
    const old = hero.locator("img").filter({ visible: true }).first();
    await changeFrame(hero, isMobile);
    await expect(hero.getByRole("status")).toContainText("Загрузка");
    await expect(position).toHaveText("1 / 3");
    expect(await old.evaluate(img => img.currentSrc)).toBe(src);
    release();
    const retry = hero.getByRole("button", { name: "Повторить" });
    await expect(retry).toBeVisible();
    const feedback = await hero.locator(".media-carousel__feedback").boundingBox();
    for (const selector of [".hero__cta a", ".hero__title", ".hero .media-carousel__controls", ".header-logo"]) {
      const box = await page.locator(selector).boundingBox();
      const overlapX = Math.min(box.x + box.width, feedback.x + feedback.width) - Math.max(box.x, feedback.x);
      const overlapY = Math.min(box.y + box.height, feedback.y + feedback.height) - Math.max(box.y, feedback.y);
      expect(overlapX <= 0 || overlapY <= 0, "Retry message overlaps " + selector).toBe(true);
    }
    expect(await old.evaluate(img => img.complete && img.naturalWidth > 0 && img.currentSrc)).toBe(src);
    fail = false;
    await page.evaluate(() => {
      const original = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = async function () {
        await original.call(this);
        if (this.closest(".hero") && this.currentSrc.includes("meridian-381-cover")) {
          await new Promise(resolve => { window.releaseSlideDecode = resolve; });
        }
      };
    });
    await retry.click();
    await expect.poll(() => page.evaluate(() => typeof window.releaseSlideDecode)).toBe("function");
    await expect(position).toHaveText("1 / 3");
    expect(await old.evaluate(img => img.currentSrc)).toBe(src);
    await page.evaluate(() => window.releaseSlideDecode());
    await expect(position).toHaveText("2 / 3");
    await expect.poll(() => old.evaluate(img => img.currentSrc)).toMatch(secondHeroImage);
    await expect(retry).toHaveCount(0);
  } finally { release(); }
});

test("a slow slide cannot replace a later selection", async ({ page, isMobile }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(secondHeroImage, async route => { await gate; await route.continue().catch(() => {}); });
  try {
    const hero = await openHero(page);
    await changeFrame(hero, isMobile);
    await expect(hero.getByRole("status")).toContainText("Загрузка");
    await changeFrame(hero, isMobile);
    const current = hero.locator(".carousel-position > span").first();
    await expect(current).toHaveText("3 / 3");
    release();
    await page.waitForLoadState("load");
    await expect(current).toHaveText("3 / 3");
    expect(await hero.locator("img:visible").evaluate(img => img.complete && img.naturalWidth > 0 && img.currentSrc)).toContain("/alta-");
  } finally { release(); }
});

test("home carousels keep arrows and swipes across rotation except for the swipe-only length band", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch navigation");
  const initial = page.viewportSize();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const hero = await openHero(page);
  const pause = hero.getByRole("button", { name: "Остановить перелистывание" });
  await pause.tap();
  const resume = hero.getByRole("button", { name: "Возобновить перелистывание" });
  for (const viewport of [initial, { width: 932, height: 430 }, initial]) {
    await page.setViewportSize(viewport);
    await expect(page.locator(".featured__arrow:visible")).toHaveCount(0);
    await expect(page.locator(".featured__gesture")).toBeVisible();
    await expect(resume).toBeVisible();
    for (const carousel of [hero, page.locator(".reason-carousel")]) {
      await expect(carousel.locator(".carousel-arrow:visible")).toHaveCount(2);
      const count = carousel.locator(".carousel-position > span").first();
      await expect(count).toHaveText(/^1 \//);
      await changeFrame(carousel, isMobile);
      await expect(count).toHaveText(/^2 \//);
      await swipeFrame(carousel.locator(".media-carousel__frame:not([data-pending], [data-leaving])"), -1);
      await expect(count).toHaveText(/^1 \//);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await resume.tap();
  await expect(pause).toBeVisible();
});

test("pointer and keyboard pauses follow the visitor's playback choice", async ({ page, isMobile }) => {
  test.skip(isMobile, "Uses a mouse and keyboard");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const hero = await openHero(page);
  const timer = hero.locator(".carousel-timer i");
  await page.bringToFront();
  await page.locator(".burger").hover();
  await expect(timer).toHaveAttribute("data-playing", "true");
  await hero.locator("img").first().hover({ position: { x: 45, y: 145 } });
  await expect(timer).toHaveAttribute("data-playing", "false");
  await page.locator(".strip a").first().hover();
  await expect(timer).toHaveAttribute("data-playing", "true");
  const next = hero.getByRole("button", { name: "Следующий кадр" });
  await next.focus();
  const play = hero.getByRole("button", { name: "Возобновить перелистывание" });
  await expect(play).toBeVisible();
  await page.locator(".hero__cta a").focus();
  await expect(timer).toHaveAttribute("data-playing", "false");
  await play.focus();
  await page.keyboard.press("Enter");
  await expect(timer).toHaveAttribute("data-playing", "true");
  await expect(hero.locator(".carousel-position > span").first()).toHaveText("2 / 3", { timeout: 9500 });
  const pause = hero.getByRole("button", { name: "Остановить перелистывание" });
  await expect(pause).toBeFocused();
  await page.keyboard.press("Space");
  await page.locator(".hero__cta a").focus();
  await expect(play).toBeVisible();
  await expect(timer).toHaveAttribute("data-playing", "false");
});

test("the cover video respects live motion preferences, visibility and manual pause", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(meridian, { waitUntil: "domcontentloaded" });
  const cover = page.locator(".vessel-gallery__cover");
  const video = cover.locator(".vessel-preview video");
  const toggle = cover.locator(".vessel-preview__toggle");
  const show = () => cover.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const hide = () => page.evaluate(() => scrollTo({ top: innerHeight * 3, behavior: "instant" }));
  await show();
  await expect(toggle).toBeVisible();
  await expect(video).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(toggle).toHaveAttribute("data-playing", "true", { timeout: 9000 });
  await hide();
  await expect(video).toHaveJSProperty("paused", true);
  await show();
  await expect(toggle).toHaveAttribute("data-playing", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(video).toHaveJSProperty("paused", true);
  await toggle.click();
  await expect(toggle).toHaveAttribute("data-playing", "true");
  await toggle.click();
  await expect(video).toHaveJSProperty("paused", true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await hide(); await show();
  await expect(toggle).toHaveAttribute("data-playing", "false");
  await expect(video).toHaveJSProperty("paused", true);
});

test("the menu icon rotates without changing its layout coordinates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openHero(page);
  const menu = page.locator(".burger");
  const stripes = menu.locator("span");
  const tops = () => stripes.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).top));
  const before = await tops();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => stripes.first().evaluate(n => new DOMMatrix(getComputedStyle(n).transform).b)).toBeCloseTo(Math.SQRT1_2, 2);
  expect(await tops()).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(stripes.first()).toHaveCSS("transition-property", "none");
});
