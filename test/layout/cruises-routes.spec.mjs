import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { ladogaIntro, ladogaStory } from "./cruise-copy.mjs";

test("the cruise teaser is short and Details opens the full saved story", async ({ page }) => {
  await page.goto("/cruises");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Ладожские шхеры" }) });
  const description = card.locator(".editorial-feature__body > p:not(.kicker)");
  expect(await description.textContent()).toBe(ladogaIntro);
  await page.evaluate(() => document.fonts.ready);
  const { topGap, overflow } = await card.evaluate(el => ({
    topGap: el.querySelector(".editorial-carousel").getBoundingClientRect().top - el.getBoundingClientRect().top,
    overflow: el.scrollWidth - el.clientWidth,
  }));
  expect(Math.abs(topGap)).toBeLessThanOrEqual(1);
  expect(overflow).toBeLessThanOrEqual(1);
  const details = card.getByRole("link", { name: /Подробнее/ });
  await details.click();
  await expect(page).toHaveURL(/\/cruises\/ladoga$/);
  await expect(page.locator(".cruise-program .vessel-story__body > p")).toHaveText(ladogaStory.split("\n\n"));
});

test("the first route play gesture works before scripts arrive and survives hydration", async ({ page }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/_next/static/chunks/**", async route => { await gate; await route.continue().catch(() => {}); });
  try {
    await page.goto("/routes/finskiy-zaliv", { waitUntil: "commit" });
    const media = page.locator(".route-media");
    const movie = media.locator("video");
    const play = media.getByRole("button", { name: "Смотреть видео", exact: true });
    await expect(play).toBeVisible();
    expect(await movie.evaluate(v => v.networkState === v.NETWORK_LOADING)).toBe(false);
    await play.click();
    await expect.poll(() => movie.evaluate(v => v.currentTime)).toBeGreaterThan(.1);
    await movie.evaluate(v => { window.earlyVideo = v; });
    release();
    await expect(media.locator("[data-media-boot]")).toHaveCount(0);
    expect(await movie.evaluate(v => v === window.earlyVideo)).toBe(true);
    await media.getByRole("button", { name: "Схема маршрута" }).click();
    await expect(movie).toHaveCount(0);
  } finally { release(); }
});

test("a cold first click opens the provider once and the embedded player survives hydration", async ({ page }) => {
  const embed = "https://rutube.ru/play/embed/00000000000000000000000000000000/";
  let release, requests = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/_next/static/chunks/**", async route => { await gate; await route.continue().catch(() => {}); });
  await page.route(embed, route => {
    requests++;
    return route.fulfill({ contentType: "text/html", body: "<button>Play</button>" });
  });
  try {
    await page.goto("/arenda-catera/moulin-rouge", { waitUntil: "commit" });
    const film = page.locator(".pier-film__player");
    const play = film.getByRole("button", { name: "Смотреть видео" });
    await expect(play).toBeVisible();
    expect(requests).toBe(0);
    await play.click();
    const player = film.frameLocator("iframe").getByRole("button", { name: "Play" });
    await expect(player).toBeVisible();
    release();
    await expect(film.locator("[data-media-boot]")).toHaveCount(0);
    await expect(player).toBeVisible();
    expect(requests).toBe(1);
  } finally { release(); }
});

test("a route plays the saved video, then opens its scheme and stops the video", async ({ page }) => {
  await page.goto("/routes");
  const listing = page.locator(".editorial-list li").filter({ has: page.getByRole("heading", { name: "Финский залив" }) });
  await listing.getByRole("button", { name: "Смотреть видео", exact: true }).click();
  await expect.poll(() => listing.locator("video").evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  await listing.getByRole("link", { name: /Подробнее/ }).click();
  await expect(page).toHaveURL(/\/routes\/finskiy-zaliv$/);
  const media = page.locator(".route-media");
  await expect(media.locator("video")).toHaveCount(0);
  await media.getByRole("button", { name: "Смотреть видео", exact: true }).click();
  const video = media.locator("video");
  await expect(video).toHaveAttribute("src", "/layout-fixtures/square.mp4");
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  await media.getByRole("button", { name: "Схема маршрута" }).click();
  await expect(video).toHaveCount(0);
  const fullMap = media.getByRole("link");
  await expect(fullMap).toHaveAttribute("href", "/media/venice-1600.webp");
  const popup = page.waitForEvent("popup");
  await fullMap.click();
  const map = await popup;
  await expect.poll(() => map.locator("img").evaluate(img => img.naturalWidth)).toBe(1600);
  await map.close();
  await media.getByRole("button", { name: "Видеообзор маршрута" }).click();
  await expect(media.getByRole("button", { name: "Смотреть видео", exact: true })).toBeVisible();
});

test("a cruise keeps its own galleries, cabin tour, boarding details, video and plans", async ({ page }) => {
  await page.route("https://example.invalid/cabin-tour", route => route.fulfill({ contentType: "text/html", body: "<title>Cabin</title>" }));
  await page.goto("/cruises/sankt-peterburg-moskva");
  const gallery = page.locator(".vessel-gallery");
  const albumName = "Достопримечательности Петербурга";
  const tile = gallery.getByRole("button", { name: albumName, exact: true });
  expect(await tile.evaluate(el => el.querySelector("span").getBoundingClientRect().right <= el.getBoundingClientRect().right + 1)).toBe(true);
  await gallery.getByRole("button", { name: "Посещаемые места", exact: true }).click();
  const photos = page.locator("dialog.vessel-lightbox");
  await expect(photos.getByRole("button", { name: /Посещаемые места 2/ })).toHaveAttribute("aria-pressed", "true");
  const album = photos.getByRole("button", { name: albumName + " 2" });
  await album.click();
  await expect(album).toHaveAttribute("aria-pressed", "true");
  expect(await album.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.parentElement.scrollWidth <= el.parentElement.clientWidth + 1)).toBe(true);
  await photos.getByRole("button", { name: "Закрыть" }).click();
  await gallery.getByRole("button", { name: /4 фото/ }).click();
  await expect(photos.getByRole("button", { name: /Все фото 4/ })).toHaveAttribute("aria-pressed", "true");
  await photos.getByRole("button", { name: "Закрыть" }).click();
  await gallery.getByRole("button", { name: /Тур по каюте/ }).click();
  const tour = page.locator("dialog.vessel-tour");
  await expect(tour.locator("iframe")).toHaveAttribute("src", "https://example.invalid/cabin-tour");
  await tour.getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByText("На борту две гостевые каюты.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: /^Работа экипажа$/ })).toBeVisible();
  await expect(page.getByText("Речной причал", { exact: true })).toBeVisible();
  await expect(page.locator(".pier-film").getByRole("button", { name: "Смотреть видео" })).toBeVisible();
  const plans = page.locator(".vessel-plans");
  await expect(plans.getByRole("link")).toHaveAttribute("href", "/media/venice-1600.webp");
  await plans.getByRole("button", { name: "Планировка судна" }).click();
  await expect(plans.getByRole("link")).toHaveAttribute("href", "/media/showcase/petersburg-moscow-route.svg");
  const film = page.locator("#cruise-video");
  await film.getByRole("button", { name: "Смотреть видео", exact: true }).click();
  await expect(film.locator("video")).toHaveAttribute("src", "/layout-fixtures/square.mp4");
  await expect.poll(() => film.locator("video").evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.goto("/cruises/ladoga");
  await expect(page.getByRole("button", { name: /Тур по каюте|Достопримечательности Петербурга/ })).toHaveCount(0);
  await expect(page.getByText("Речной причал", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Описание каюты" })).toBeVisible();
});

test("the other vessels rail reaches every yacht independently of card photographs", async ({ page, isMobile }) => {
  await page.goto("/arenda-yachty?size=all");
  const fleet = await page.locator("[data-vessel]").evaluateAll(cards => cards.map(c => c.dataset.vessel));
  await page.goto("/arenda-yachty/majesty-44");
  const section = page.locator(".related-vessels");
  const rail = section.locator(".related-rail");
  const ids = await rail.locator("[data-vessel]").evaluateAll(cards => cards.map(c => c.dataset.vessel));
  expect([...ids].sort()).toEqual(fleet.filter(slug => slug !== "majesty-44").sort());
  const list = await (await page.request.get("/api/v1/vessels?section=arenda-yachty&limit=100")).json();
  const current = list.items.find(v => v.slug === "majesty-44");
  const first = list.items.find(v => v.slug === ids[0]);
  expect(first.capacity).toBe(current.capacity);
  expect(first.tags).toContain("flybridge");
  const back = section.getByRole("button", { name: "Предыдущие суда" });
  const next = section.getByRole("button", { name: "Следующие суда" });
  const range = section.locator(".related-pager span");
  const slots = await rail.evaluate(list => Math.round(list.clientWidth / list.firstElementChild.clientWidth));
  const label = start => start + (slots > 1 ? "–" + (start + slots - 1) : "") + " / " + ids.length;
  await expect(range).toHaveText(label(1));
  if (isMobile) {
    await expect(back).toBeVisible();
    await expect(back).toBeDisabled();
    await expect(next).toBeEnabled();
    const portrait = page.viewportSize();
    await rail.evaluate(list => list.scrollIntoView({ block: "center", behavior: "instant" }));
    await next.tap();
    await expect(range).toHaveText(label(slots + 1));
    await back.tap();
    await expect(range).toHaveText(label(1));
    for (const index of [1, ids.length - slots, 0]) {
      await rail.evaluate((list, i) => list.scrollTo({
        left: list.children[i].offsetLeft - list.firstElementChild.offsetLeft, behavior: "instant",
      }), index);
      await expect(range).toHaveText(label(index + 1));
      await expect(rail.locator("li").nth(index)).toBeInViewport({ ratio: 0.94 });
      if (slots === 1 && index > 0) {
        await page.setViewportSize({ width: 915, height: 412 });
        const start = Math.min(index + 1, ids.length - 2);
        await expect(range).toHaveText(start + "–" + (start + 2) + " / " + ids.length);
        await expect(section.locator(".related-pager button:visible")).toHaveCount(2);
        if (index === 1) {
          await next.tap();
          await expect(range).toHaveText("5–7 / " + ids.length);
          await back.tap();
          await expect(range).toHaveText("2–4 / " + ids.length);
        }
        await page.setViewportSize(portrait);
        await expect(range).toHaveText(label(index + 1));
        await rail.evaluate(list => list.scrollIntoView({ block: "center", behavior: "instant" }));
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    return;
  }
  await expect(back).toBeDisabled();
  await next.evaluate(el => scrollBy(0, el.getBoundingClientRect().bottom - (innerHeight - 12)));
  const point = await next.evaluate(el => {
    const box = el.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  expect(await next.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point)).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(range).toHaveText(label(1 + slots));
  for (let n = 0; n < ids.length && await next.isEnabled(); n++) {
    const before = await range.textContent();
    await next.click();
    await expect(range).not.toHaveText(before);
  }
  await expect(next).toBeDisabled();
  await expect(rail.locator("li").last()).toBeInViewport({ ratio: 0.94 });
  await back.click();
  await expect(next).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test.describe("media library", () => {
  test.use({ httpCredentials: { username: "admin", password: process.env.VIP_BOAT_ADMIN_PASSWORD } });
  test("finds the existing Princess 58 photographs and reuses the public file after a renamed upload", async ({ page, request }) => {
    const boat = await (await request.get("/api/v1/vessels/princess-58")).json();
    const url = boat.images[0];
    const before = await (await request.get("/api/admin/uploads?q=Princess%2058&page=1")).json();
    expect(before.total).toBeGreaterThanOrEqual(boat.images.length);
    await page.goto("/admin?section=media&assetQuery=Princess%2058");
    const library = page.locator("#media-library");
    await expect(library.locator("li").first()).toContainText(/Princess 58/i);
    await library.locator("[data-preview]").first().click();
    const dialog = page.locator("[data-preview-dialog]");
    await expect.poll(() => dialog.locator("img").evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    const upload = page.locator("[data-upload]");
    await upload.locator('input[type="file"]').setInputFiles({ name: "another-name.webp", mimeType: "image/webp", buffer: await (await request.get(url)).body() });
    await upload.getByRole("button", { name: "Загрузить файл" }).click();
    await expect(upload.locator("[data-upload-status]")).toContainText("уже есть в медиатеке");
    await expect(upload.locator("[data-address] input")).toHaveValue(url);
    expect((await (await request.get("/api/admin/uploads?q=Princess%2058&page=1")).json()).total).toBe(before.total);
  });
  test("invalid route video focuses the field and retains the unsaved title", async ({ page }) => {
    await page.goto("/admin?section=routes&id=finskiy-zaliv&assetPage=2#media-library");
    const form = page.locator("#routes form");
    const video = form.getByRole("textbox", { name: /Видеообзор маршрута/ });
    await form.locator('[name="name.ru"]').fill("Маршрут вдоль берега");
    await video.fill("https://example.invalid/ordinary-page");
    await form.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(video).toBeFocused();
    await expect(video).toBeInViewport();
    await expect(video).toHaveAccessibleDescription(/Нужен файл MP4\/WebM/);
    await expect(form.locator('[name="name.ru"]')).toHaveValue("Маршрут вдоль берега");
  });
  test("opens every page and previews an existing image without discarding the draft or duplicating the file", async ({ page, request }) => {
    await page.goto("/admin?section=routes&id=finskiy-zaliv&assetPage=1");
    const form = page.locator("#routes form");
    await form.locator('[name="name.ru"]').fill("Несохранённое название");
    const library = page.locator("#media-library");
    await library.getByRole("searchbox").fill("qa-library-");
    await library.getByRole("button", { name: "Найти" }).click();
    await expect(library).toHaveAttribute("data-query", "qa-library-");
    await expect(library.locator("li")).toHaveCount(12);
    await library.getByRole("link", { name: /Смотреть дальше/ }).click();
    await expect(library.locator("li")).toHaveCount(1);
    await expect(page).toHaveURL(/assetPage=2/);
    await expect(library.locator(".pager")).toContainText("Страница 2 из 2");
    await page.goBack();
    await expect(library.locator("li")).toHaveCount(12);
    await page.goForward();
    await expect(library.locator("li")).toHaveCount(1);
    await expect(form.locator('[name="name.ru"]')).toHaveValue("Несохранённое название");
    const thumb = library.locator("[data-preview]");
    await thumb.scrollIntoViewIfNeeded();
    await expect.poll(() => thumb.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await thumb.click();
    const dialog = page.locator("[data-preview-dialog]");
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await library.getByRole("link", { name: /Назад/ }).click();
    await expect(library.locator("li")).toHaveCount(12);
    const upload = page.locator("[data-upload]");
    const file = fileURLToPath(new URL("../../public/media/alta-480.webp", import.meta.url));
    await upload.locator('input[type="file"]').setInputFiles(file);
    await expect.poll(() => upload.locator("[data-local-preview] img").evaluate(img => img.naturalWidth)).toBe(480);
    await upload.getByRole("button", { name: "Загрузить файл" }).click();
    await expect(upload.locator("[data-upload-status]")).toContainText("уже есть в медиатеке");
    const picker = upload.locator('input[type="file"]');
    const link = upload.locator("[data-address]");
    await expect(link).toBeVisible();
    await picker.setInputFiles(fileURLToPath(new URL("../../public/media/cruise-moscow-480.webp", import.meta.url)));
    await expect(link).toBeHidden();
    await expect(upload.locator("[data-upload-status]")).toBeEmpty();
    let release, started;
    const wait = new Promise(resolve => { release = resolve; });
    const pending = new Promise(resolve => { started = resolve; });
    await page.route("**/api/admin/uploads", async route => { started(); await wait; await route.continue(); }, { times: 1 });
    const completed = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/api/admin/uploads"));
    await upload.getByRole("button", { name: "Загрузить файл" }).click();
    await pending;
    try {
      await picker.setInputFiles(fileURLToPath(new URL("../../public/media/cruise-valaam-480.webp", import.meta.url)));
    } finally { release(); }
    await (await completed).finished();
    await expect(link).toBeHidden();
    await upload.getByRole("button", { name: "Загрузить файл" }).click();
    await expect(link.locator("input")).toHaveValue(/^\/media\/cruise-valaam-\d+\.webp$/);
    expect((await (await request.get("/api/admin/uploads?q=qa-library-&page=1")).json()).total).toBe(13);
    await expect(form.locator('[name="name.ru"]')).toHaveValue("Несохранённое название");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});
