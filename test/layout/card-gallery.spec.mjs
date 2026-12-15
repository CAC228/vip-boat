import { expect, test } from "@playwright/test";
import { setTimeout as delay } from "node:timers/promises";
import { swipeFrame } from "./carousel.mjs";

const catalog = "/arenda-yachty";
const meridian = '[data-vessel="meridian-381"]';

async function swipe(page, track, vertical = false) {
  const { x, y, width, height } = await track.boundingBox();
  const session = await page.context().newCDPSession(page);
  const point = step => ({
    x: Math.round(x + width * (vertical ? 0.5 : 0.82 - 0.07 * step)),
    y: Math.round(y + height * (vertical ? 0.84 - 0.065 * step : 0.5)),
  });
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(0)] });
    for (let step = 1; step <= 9; step++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(step)] });
      await delay(35);
    }
    await delay(140);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
}

test("the server renders the linked cover once, with separate photo and video actions", async ({ request }) => {
  const response = await request.get(catalog);
  expect(response.status()).toBe(200);
  const card = (await response.text()).match(/<article\b[^>]*data-vessel="meridian-381"[\s\S]*?<\/article>/)?.[0];
  expect(card).toBeTruthy();
  expect(card.match(/<img\b/g)).toHaveLength(1);
  expect(card).toContain('href="/arenda-yachty/meridian-381"');
  expect(card).toContain("Открыть все фотографии · Яхта Meridian 381 · 1/15");
  expect(card).toContain("Смотреть видео · Яхта Meridian 381");
  expect(card).not.toMatch(/<(?:video|iframe)\b/);
});

test("the interior preview never changes the selected slide or the next arrow", async ({ page, isMobile }) => {
  test.skip(isMobile, "Mouse preview");
  for (const path of ["/", catalog]) {
    await page.goto(path);
    await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
    const card = page.locator(meridian);
    const frame = card.locator(".media-carousel__frame:not([data-pending])");
    const position = card.locator(".carousel-position");
    const next = card.getByRole("button", { name: "Следующий кадр" });
    const previous = card.getByRole("button", { name: "Предыдущий кадр" });
    const preview = card.locator(".card-cover__interior");
    await frame.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(position).toHaveText("1 / 16");
    const cover = await frame.locator("img").first().getAttribute("src");
    await frame.hover({ position: { x: 80, y: 60 } });
    await expect(preview).toHaveCSS("opacity", "1");
    await expect(preview).toHaveText("Интерьер");
    await expect(preview.locator("span")).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(preview.locator("img")).toHaveAttribute("src", /\/meridian-381-salon-\d{3,4}\.webp$/);
    await expect(position).toHaveText("1 / 16");

    await next.hover();
    await expect(preview).toHaveCount(0);
    await expect(frame.locator("img")).toHaveAttribute("src", cover);
    await next.click();
    await expect(position).toHaveText("2 / 16");
    await expect(frame.locator("img")).not.toHaveAttribute("src", cover);
    await previous.click();
    await expect(position).toHaveText("1 / 16");
    await frame.hover({ position: { x: 80, y: 60 } });
    await expect(preview).toHaveCSS("opacity", "1");
    await next.press("Enter");
    await expect(position).toHaveText("2 / 16");
    await expect(preview).toHaveCount(0);
  }
});

test("open decks are not labelled as cabins and deleted previews stay gone", async ({ page, isMobile }) => {
  test.skip(isMobile, "Mouse preview");
  await page.goto("/arenda-catera");
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  const nord = page.locator('[data-vessel="nord"]');
  await nord.locator(".card-cover").hover();
  await expect(nord.locator(".card-cover__interior[data-ready]")).toHaveText("На борту");
  const replaced = page.locator('[data-vessel="moulin-rouge"]');
  await expect(replaced.locator(".card-cover")).toHaveCount(0);
});

test("slow card photos keep the selected frame unobstructed and errors can still be retried", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop carousel");
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let fail = true;
  await page.route(/\/meridian-381-river-1-\d+\.(?:avif|webp)$/, async route => {
    await gate;
    if (fail) await route.abort();
    else await route.continue();
  });
  try {
    await page.goto(catalog);
    const card = page.locator(meridian);
    const position = card.locator(".carousel-position");
    const frame = card.locator(".media-carousel__frame:not([data-pending]) img").first();
    await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
    await frame.evaluate(img => img.decode());
    const cover = await frame.getAttribute("src");
    await card.getByRole("button", { name: "Следующий кадр" }).click();
    await expect(card.locator(".visually-hidden [role=status]")).toHaveText("Загрузка…");
    await expect(card.locator(".media-carousel__feedback")).toHaveCount(0);
    await expect(position).toHaveText("1 / 16");
    await expect(frame).toHaveAttribute("src", cover);
    release();
    const retry = card.getByRole("button", { name: "Повторить" });
    await expect(retry).toBeVisible();
    await expect(position).toHaveText("1 / 16");
    fail = false;
    await retry.click();
    await expect(position).toHaveText("2 / 16");
    await expect(retry).toHaveCount(0);
    await expect(frame).not.toHaveAttribute("src", cover);
  } finally { release(); }
});

test("the card keeps the chosen photo and catalog position through gallery and video playback", async ({ page, isMobile, browserName }) => {
  const videoRequests = [];
  page.on("request", req => { if (req.url().includes("meridian-preview.mp4")) videoRequests.push(req.url()); });
  await page.goto(catalog);
  const card = page.locator(meridian);
  if (!isMobile) {
    await expect(card.getByRole("button", { name: "Следующий кадр" })).toBeVisible();
    await expect(card.getByRole("button", { name: /^Открыть все фотографии/ })).toHaveCount(0);
    await expect(card.locator(".carousel-position")).toHaveText("1 / 16");
    return;
  }

  const track = card.locator(".card-photo-track");
  const photos = card.getByRole("button", { name: /^Открыть все фотографии/ });
  const videoButton = card.getByRole("button", { name: /^Смотреть видео ·/ });
  const dialog = card.getByRole("dialog");
  await expect(track.locator("img")).toHaveCount(1);
  await track.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(photos).toHaveText("Фото 1/15");
  await expect(card.locator(".carousel-arrow")).toHaveCount(0);
  for (const action of [photos, videoButton]) {
    const box = await action.boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  if (browserName === "chromium") await swipe(page, track);
  else await track.evaluate(el => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  await expect(photos).toHaveText("Фото 2/15");
  await expect.poll(() => track.evaluate(el => Math.abs(el.scrollLeft - el.clientWidth))).toBeLessThan(1);
  await expect(page).toHaveURL(new RegExp(catalog + "$"));

  await photos.tap();
  await expect(dialog.getByRole("button", { name: "Фото 2/15", exact: true })).toBeInViewport();
  await dialog.getByRole("button", { name: "Фото 3/15", exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(photos).toHaveText("Фото 3/15");
  await expect(photos).toBeFocused();
  await expect(track.locator(".card-photo-slide").nth(2).getByRole("link")).toBeInViewport({ ratio: 0.98 });
  expect(videoRequests).toHaveLength(0);

  const top = await page.evaluate(() => scrollY);
  await videoButton.tap();
  const video = dialog.locator("video");
  await expect.poll(() => video.evaluate(el => !el.paused && el.currentTime > 0.08)).toBe(true);
  await video.evaluate(el => { el.currentTime = 3; });
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(3);
  if ((await video.boundingBox()).width < 480) {
    const gear = dialog.getByRole("button", { name: "Настройки видео" });
    await gear.tap();
    await expect(dialog.getByRole("combobox", { name: "Скорость" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(gear).toBeFocused();
    await expect(gear).toHaveAttribute("aria-expanded", "false");
  }
  await dialog.getByRole("button", { name: "Закрыть" }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(card.locator("video")).toHaveCount(0);
  await expect(videoButton).toBeFocused();
  expect(Math.abs(await page.evaluate(() => scrollY) - top)).toBeLessThanOrEqual(1);
  await expect(photos).toHaveText("Фото 3/15");

  await videoButton.tap();
  await page.setViewportSize({ width: 844, height: 390 });
  const close = dialog.getByRole("button", { name: "Закрыть" });
  await expect(close).toBeInViewport({ ratio: 1 });
  await expect(video).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(photos).toHaveText("Фото 3/15");
  await track.locator(".card-photo-slide").nth(2).getByRole("link").tap();
  await expect(page).toHaveURL(/\/arenda-yachty\/meridian-381$/);
});

test("the photo selected while offline recovers on reconnect without losing the swipe", async ({ page, context, browserName, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(catalog);
  const card = page.locator(meridian);
  const track = card.locator(".card-photo-track");
  await track.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await track.locator("img").first().evaluate(img => img.decode());
  const top = await page.evaluate(() => scrollY);
  await context.setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  if (isMobile && browserName === "chromium") await swipe(page, track);
  else await track.evaluate(el => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
  const counter = card.locator(".card-media-action--photos");
  const second = track.locator(".card-photo-slide").nth(1);
  const retry = second.getByRole("button", { name: "Повторить" });
  await expect(counter).toHaveText("Фото 2/15");
  await expect(retry).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => second.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(retry).toHaveCount(0);
  await expect(counter).toHaveText("Фото 2/15");
  await expect.poll(() => track.evaluate(el => Math.abs(el.scrollLeft - el.clientWidth))).toBeLessThan(1.5);
  expect(Math.abs(top - await page.evaluate(() => scrollY))).toBeLessThanOrEqual(1);
});

test("returning from the compact gallery restores the cover even without an online event", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const photo = /\/media\/nord-\d+\.(?:webp|avif)$/;
  await page.route(photo, route => route.abort());
  await page.goto("/arenda-catera");
  const card = page.locator('[data-vessel="nord"]');
  const track = card.locator(".card-photo-track");
  const photos = card.locator(".card-media-action--photos");
  await track.scrollIntoViewIfNeeded();
  await expect(track.getByRole("button", { name: "Повторить" })).toBeVisible();
  await photos.click();
  const dialog = card.getByRole("dialog");
  const first = dialog.locator("li").first();
  const retry = first.getByRole("button", { name: "Повторить" });
  await expect(retry).toBeVisible();
  await page.unroute(photo);
  await retry.click();
  await expect.poll(() => first.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => track.locator("img").first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(photos).toHaveText("Фото 1/11");
});

test("reconnecting restores the open mobile gallery and the vessel cover together", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const photo = /\/media\/meridian-381-\d+\.(?:webp|avif)$/;
  await page.route(photo, route => route.abort("internetdisconnected"));
  await page.goto(catalog + "/meridian-381");
  await expect(page.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  const cover = page.locator(".vessel-gallery__cover .photo img").first();
  await expect.poll(() => cover.evaluate(img => img.complete && !img.naturalWidth)).toBe(true);
  await context.setOffline(true);
  await page.locator(".vessel-gallery__all").click();
  const first = page.locator(".vessel-lightbox__stack li").first();
  const retry = first.getByRole("button", { name: "Повторить" });
  await expect(retry).toBeVisible();
  await page.unroute(photo);
  await context.setOffline(false);
  for (const image of [first.locator("img"), cover]) {
    await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0), { message: String(image) }).toBe(true);
  }
  await expect(retry).toHaveCount(0);
  await expect(first).toBeInViewport();
  await expect(page).toHaveURL(/#gallery$/);
});

test("the open gallery keeps the current photo when rotating between list and slides", async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile, "Touch gallery");
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 915, height: 412 };
  await page.setViewportSize(portrait);
  await page.goto(catalog + "/meridian-381");
  await page.locator(".vessel-gallery__all").tap();
  const dialog = page.locator(".vessel-lightbox[open]");
  const list = dialog.locator(".vessel-lightbox__stack");
  const media = dialog.locator(".vessel-lightbox__media");
  await expect(list).toBeVisible();
  await list.evaluate(el => new Promise(resolve => {
    el.addEventListener("scroll", () => resolve(), { once: true });
    el.scrollTop = el.children[3].offsetTop;
  }));
  for (const index of [3, 4]) {
    await page.setViewportSize(landscape);
    await expect(media.locator(".carousel-position")).toHaveText((index + 1) + " / 15");
    await expect(media.locator(".carousel-arrow:visible")).toHaveCount(2);
    await media.getByRole("button", { name: "Предыдущий кадр" }).tap();
    await expect(media.locator(".carousel-position")).toHaveText(index + " / 15");
    await media.getByRole("button", { name: "Следующий кадр" }).tap();
    await expect(media.locator(".carousel-position")).toHaveText((index + 1) + " / 15");
    const frame = media.locator(".media-carousel__frame").first();
    if (browserName === "chromium") await swipe(page, frame);
    else await swipeFrame(frame);
    await expect(media.locator(".carousel-position")).toHaveText((index + 2) + " / 15");
    await page.setViewportSize(portrait);
    await expect(list).toBeVisible();
    await expect.poll(() => list.evaluate((el, i) => Math.abs(el.scrollTop - el.children[i].offsetTop), index + 1)).toBeLessThan(2);
  }
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/meridian-381$/);
});

test("a vertical touch across a vessel photo scrolls the catalog", async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== "chromium", "CDP native touch input");
  await page.goto(catalog);
  const card = page.locator(meridian);
  const track = card.locator(".card-photo-track");
  await track.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const before = await page.evaluate(() => scrollY);
  await swipe(page, track, true);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 12);
  await expect(card.getByRole("button", { name: /^Открыть все фотографии/ })).toHaveText("Фото 1/15");
});

test("a swipe below the photo moves to the next related vessel", async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== "chromium", "CDP native touch input");
  await page.goto("/arenda-yachty/majesty-44");
  const rail = page.locator(".related-rail");
  const first = rail.locator("[data-vessel]").first();
  const body = first.locator(".card__body");
  await body.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const position = page.locator(".related-pager span");
  const before = await position.innerText();
  await swipe(page, body);
  await expect(position).not.toHaveText(before);
  await expect(first.getByRole("button", { name: /^Открыть все фотографии/ })).toHaveText(/^Фото 1\//);
  await expect(page).toHaveURL(/\/majesty-44$/);
});

test("card actions reflect the admin photo list, video fallback and catalog language", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch card actions");
  const embed = "https://vkvideo.ru/video_ext.php?oid=-100000000&id=1000&js_api=1";
  let requests = 0;
  await page.route(url => url.href === embed, route => {
    requests++;
    return route.fulfill({ contentType: "text/html", body: "<title>VK</title>" });
  });
  await page.goto("/arenda-catera");
  const moulin = page.locator('[data-vessel="moulin-rouge"]');
  await expect(moulin.getByRole("button", { name: /^Открыть все фотографии/ })).toHaveText("Фото 1/1");
  expect(requests).toBe(0);
  await moulin.getByRole("button", { name: /^Смотреть видео/ }).tap();
  await expect(moulin.getByRole("dialog").locator("iframe")).toHaveAttribute("src", embed);
  await expect.poll(() => requests).toBe(1);
  await moulin.getByRole("button", { name: "Закрыть" }).tap();
  await expect(moulin.locator("iframe")).toHaveCount(0);
  for (const [prefix, photos, play] of [["en", "Open all photos", "Play video"], ["zh", "查看全部照片", "播放视频"]]) {
    await page.goto("/" + prefix + catalog);
    const card = page.locator(meridian);
    const trigger = card.getByRole("button", { name: new RegExp("^" + photos) });
    await expect(trigger).toHaveText(/1\/15/);
    await expect(card.getByRole("button", { name: new RegExp("^" + play) })).toBeVisible();
    await expect(page.locator('[data-vessel="yahta-monaco"] .card-media-action--video')).toHaveCount(0);
  }
});
