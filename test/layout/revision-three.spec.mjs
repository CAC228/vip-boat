import { expect, test } from "@playwright/test";

const meridian = "/arenda-yachty/meridian-381";
const twelveMetres = [meridian, "/arenda-yachty/sealine-39-amo"];
const thirteenMetres = "/arenda-yachty/jocore-a";

test("the length band groups yachts by size and remains usable without animation", async ({ page, isMobile }) => {
  await page.goto("/");
  const section = page.locator(".featured");
  const slider = section.getByRole("slider", { name: "Длина яхты" });
  const next = section.getByRole("button", { name: "Следующая длина" });
  const matches = section.getByRole("list", { name: "Подходящие яхты" });
  const links = () => matches.getByRole("link").evaluateAll(items => items.map(link => new URL(link.href).pathname));
  await expect(slider).toHaveAttribute("aria-valuenow", "1");
  await expect(slider).toHaveAttribute("aria-valuetext", "12 м");
  await expect.poll(links).toEqual(twelveMetres);

  if (isMobile) {
    await expect(next).toBeHidden();
    await slider.press("ArrowRight");
  } else {
    await next.click();
  }
  await expect(slider).toHaveAttribute("aria-valuenow", "2");
  await expect(slider).toHaveAttribute("aria-valuetext", "13 м");
  await expect.poll(links).toEqual([thirteenMetres]);

  if (isMobile) {
    const portrait = page.viewportSize();
    for (const viewport of [{ width: 932, height: 430 }, portrait]) {
      await page.setViewportSize(viewport);
      await expect(section.locator(".featured__arrow:visible")).toHaveCount(0);
      await expect(section.locator(".featured__gesture")).toBeVisible();
      await expect(slider).toHaveAttribute("aria-valuetext", "13 м");
      await expect.poll(links).toEqual([thirteenMetres]);
    }
  }

  await slider.press("End");
  const last = await slider.getAttribute("aria-valuemax");
  await expect(slider).toHaveAttribute("aria-valuenow", last);
  await expect(slider).not.toHaveAttribute("aria-valuetext", "12 м");
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "12 м");
  await expect(section.locator(".featured__photo img")).toHaveAttribute("alt", "Яхта Meridian 381");
  await expect.poll(links).toEqual(twelveMetres);
  const height = await section.boundingBox();
  expect(height.height).toBeLessThan(790);
  expect(await section.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

  await matches.getByRole("link", { name: /Meridian 381/ }).click();
  await expect(page).toHaveURL(meridian);
});

test("the desktop arrow moves the same length mark along the curve", async ({ page, isMobile }) => {
  test.skip(isMobile, "Uses the desktop arrow");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const stage = page.locator(".featured__stage");
  const mark = stage.locator('.featured__ribbon--front [data-ribbon-index="1"]');
  await expect(mark).toBeVisible();
  await stage.scrollIntoViewIfNeeded();
  const stageTop = () => stage.evaluate(el => el.getBoundingClientRect().top + scrollY);
  const initialTop = await stageTop();
  await mark.evaluate(el => {
    window.lengthFrames = [];
    const sample = () => {
      const { b, e, f } = new DOMMatrix(getComputedStyle(el).transform);
      const cover = el.closest(".featured__stage").querySelector(".featured__photo-pending");
      window.lengthFrames.push({ tilt: b, x: e, y: f, opacity: cover && Number(getComputedStyle(cover).opacity) });
    };
    sample();
    new MutationObserver(sample).observe(el, { attributes: true, attributeFilter: ["style"] });
  });
  await stage.getByRole("button", { name: "Следующая длина" }).click();
  await expect(stage.getByRole("slider")).toHaveAttribute("aria-valuenow", "2");
  const samples = await page.evaluate(() => window.lengthFrames);
  expect(new Set(samples.map(frame => Math.round(frame.x))).size).toBeGreaterThanOrEqual(4);
  expect(samples[0].x - samples.at(-1).x).toBeGreaterThan(100);
  expect(samples.at(-1).y - samples[0].y).toBeGreaterThan(4);
  expect(Math.abs(samples[0].tilt)).toBeGreaterThan(.05);
  expect(samples.at(-1).tilt).toBeCloseTo(0);
  expect(samples.some(frame => frame.opacity > .15 && frame.opacity < .85)).toBe(true);
  expect(Math.abs(await stageTop() - initialTop)).toBeLessThanOrEqual(1);
});

test("a native swipe on the length band selects the next size on touch screens", async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== "chromium", "CDP native touch input");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const stage = page.locator(".featured__stage");
  await stage.scrollIntoViewIfNeeded();
  const mark = stage.locator('.featured__ribbon--front [data-ribbon-index="1"]');
  const position = () => mark.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).e);
  const before = await position();
  const box = await stage.boundingBox();
  const session = await page.context().newCDPSession(page);
  const point = x => ({ x: Math.round(box.x + x * box.width), y: Math.round(box.y + .79 * box.height) });
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(.69)] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(.58)] });
    await expect.poll(position).toBeLessThan(before - 32);
    await expect(stage.getByRole("slider")).toHaveAttribute("aria-valuenow", "1");
    const during = await position();
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(.46)] });
    await expect.poll(position).toBeLessThan(during - 30);
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(.32)] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally { await session.detach(); }
  await expect(page.getByRole("slider", { name: "Длина яхты" })).toHaveAttribute("aria-valuetext", "13 м");
  await expect(page.locator("#featured-yachts").getByRole("link")).toHaveAttribute("href", thirteenMetres);
  await expect(page).toHaveURL("/");
});

test("the length band keeps the photo and results until the next size is ready", async ({ page, request, context, isMobile }) => {
  const vessel = await (await request.get("/api/v1/vessels/jocore-a")).json();
  expect(vessel.length).toBe("13");
  const prefix = vessel.images[0].match(/^\/media\/catalog\/[a-f0-9]+-/)[0];
  const nextPhoto = new RegExp(prefix + "\\d+(?:x\\d+)?\\.webp$");
  let release, fail = true;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route(nextPhoto, async route => {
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
    const matches = section.getByRole("list", { name: "Подходящие яхты" });
    await expect(cover.locator("img")).toHaveAttribute("alt", "Яхта Meridian 381");
    await expect(matches.getByRole("link")).toHaveCount(twelveMetres.length);
    release();
    const retry = section.getByRole("button", { name: "Повторить загрузку фото" });
    await expect(retry).toBeVisible();
    await expect(cover.locator("img")).toHaveAttribute("alt", "Яхта Meridian 381");
    await expect(matches.getByRole("link")).toHaveCount(twelveMetres.length);
    fail = false;
    if (isMobile) {
      await context.setOffline(true);
      await context.setOffline(false);
    } else await retry.click();
    await expect(slider).toHaveAttribute("aria-valuetext", "13 м");
    await expect(matches.getByRole("link")).toHaveAttribute("href", thirteenMetres);
    await expect.poll(() => cover.locator("img").evaluate(img => img.naturalWidth > 0 && img.currentSrc)).toMatch(nextPhoto);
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
