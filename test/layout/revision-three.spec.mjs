import { expect, test } from "@playwright/test";

const meridian = "/arenda-yachty/meridian-381";

test("the length band matches the selected yacht and remains usable without animation", async ({ page, isMobile }) => {
  await page.goto("/");
  const section = page.locator(".featured");
  const slider = section.getByRole("slider", { name: "Длина яхты" });
  await expect(slider).toHaveAttribute("aria-valuenow", "1");
  const original = await slider.getAttribute("aria-valuetext");
  if (isMobile) await expect(section.getByRole("button", { name: "Следующая яхта по размеру" })).toBeHidden();
  else {
    await section.getByRole("button", { name: "Следующая яхта по размеру" }).click();
    await expect(slider).toHaveAttribute("aria-valuenow", "2");
  }
  await slider.press("End");
  const last = await slider.getAttribute("aria-valuemax");
  await expect(slider).toHaveAttribute("aria-valuenow", last);
  await expect(slider).not.toHaveAttribute("aria-valuetext", original);
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", original);
  await expect(section.locator(".featured__photo")).toHaveAttribute("href", meridian);
  const height = await section.boundingBox();
  expect(height.height).toBeLessThan(790);
  expect(await section.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("a native swipe on the length band selects a yacht on touch screens", async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== "chromium", "CDP native touch input");
  await page.goto("/");
  const stage = page.locator(".featured__stage");
  await stage.scrollIntoViewIfNeeded();
  const box = await stage.boundingBox();
  const session = await page.context().newCDPSession(page);
  const point = x => ({ x: Math.round(box.x + x * box.width), y: Math.round(box.y + .79 * box.height) });
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(.69)] });
  for (const x of [.58, .46, .32]) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(x)] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("slider", { name: "Длина яхты" })).toHaveAttribute("aria-valuenow", "2");
  await expect(page).toHaveURL("/");
});

test("the length band keeps its photo until the next yacht's photo is ready", async ({ page }) => {
  const sealine = /\/media\/catalog\/f24f299ec942fe4a7125e481-\d+(?:x\d+)?\.webp$/;
  let release, fail = true;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route(sealine, async route => {
    await waiting;
    if (fail) await route.abort();
    else await route.continue().catch(() => {});
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const section = page.locator(".featured");
    const slider = section.getByRole("slider", { name: "Длина яхты" });
    const cover = section.locator(".featured__photo");
    await slider.scrollIntoViewIfNeeded();
    await expect.poll(() => cover.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await slider.press("ArrowRight");
    await expect(section.getByRole("status")).toHaveText("Загружаем фото…");
    await expect(slider).toHaveAttribute("aria-valuenow", "1");
    await expect(cover).toHaveAttribute("href", meridian);
    release();
    const retry = section.getByRole("button", { name: "Повторить загрузку фото" });
    await expect(retry).toBeVisible();
    await expect(cover).toHaveAttribute("href", meridian);
    fail = false;
    await retry.click();
    await expect(slider).toHaveAttribute("aria-valuenow", "2");
    await expect(cover).toHaveAttribute("href", "/arenda-yachty/sealine-39-amo");
    await expect.poll(() => cover.locator("img").evaluate(img => img.naturalWidth > 0 && img.currentSrc)).toMatch(sealine);
  } finally { release(); }
});

test("browser Back closes the photo gallery before leaving the vessel", async ({ page }) => {
  await page.goto("/arenda-yachty");
  await page.locator('[data-vessel="meridian-381"] h2').click();
  const all = page.locator(".vessel-gallery__all");
  const gallery = page.locator(".vessel-lightbox");
  await all.click();
  await expect(gallery).toBeVisible();
  await expect(page).toHaveURL(meridian + "#gallery");
  await page.goBack();
  await expect(page).toHaveURL(meridian);
  await expect(gallery).toBeHidden();
  await expect(all).toBeFocused();
  await page.goForward();
  await expect(gallery).toBeVisible();
  await page.reload();
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "", { timeout: 12_000 });
  await expect(gallery).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(meridian);
  await expect(gallery).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL("/arenda-yachty");
});

test("a catalog navigation keeps the painted wordmark ready", async ({ page }) => {
  await page.goto("/arenda-yachty");
  const logo = page.locator(".header-logo");
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  await logo.evaluate(el => {
    window.cutoutRemovals = 0;
    new MutationObserver(records => {
      if (!el.hasAttribute("data-cutout-ready") && records.length) window.cutoutRemovals++;
    }).observe(el, { attributes: true, attributeFilter: ["data-cutout-ready"] });
  });
  await page.locator('.fleet-nav a[href="/arenda-catera"]').click();
  await expect(page).toHaveURL("/arenda-catera");
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  expect(await page.evaluate(() => window.cutoutRemovals)).toBe(0);
});

test("the reason slideshow continues when the pointer leaves the logo", async ({ page, isMobile }) => {
  test.skip(isMobile, "Uses a mouse");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.bringToFront();
  const reasons = page.locator(".reason-carousel");
  await reasons.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
  const timer = reasons.locator(".carousel-timer i");
  await expect(timer).toHaveAttribute("data-playing", "true");
  await page.locator(".header-logo").hover();
  await reasons.locator(".reason__title").hover();
  await expect(timer).toHaveAttribute("data-playing", "true");
  const pause = reasons.getByRole("button", { name: "Остановить перелистывание" });
  await pause.click();
  await expect(timer).toHaveAttribute("data-playing", "false");
});
