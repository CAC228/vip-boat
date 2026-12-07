import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

test("a route plays the saved video, then opens its scheme and stops the video", async ({ page }) => {
  await page.goto("/routes/finskiy-zaliv");
  const media = page.locator(".route-media");
  await expect(media.locator("video")).toHaveCount(0);
  await media.getByRole("button", { name: "Смотреть видео", exact: true }).click();
  const video = media.locator("video");
  await expect(video).toHaveAttribute("src", "/layout-fixtures/square.mp4");
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  await media.getByRole("button", { name: "Схема маршрута" }).click();
  await expect(video).toHaveCount(0);
  await expect(media.getByRole("link")).toHaveAttribute("href", /venice-\d+\.webp/);
  await media.getByRole("button", { name: "Видеообзор маршрута" }).click();
  await expect(media.getByRole("button", { name: "Смотреть видео", exact: true })).toBeVisible();
});

test("a cruise keeps its own galleries, cabin tour, boarding details, video and plans", async ({ page }) => {
  await page.route("https://example.invalid/cabin-tour", route => route.fulfill({ contentType: "text/html", body: "<title>Cabin</title>" }));
  await page.goto("/cruises/sankt-peterburg-moskva");
  const gallery = page.locator(".vessel-gallery");
  await gallery.getByRole("button", { name: "Посещаемые места", exact: true }).click();
  const photos = page.locator("dialog.vessel-lightbox");
  await expect(photos.getByRole("button", { name: /Посещаемые места 2/ })).toHaveAttribute("aria-pressed", "true");
  await photos.getByRole("button", { name: /Яхты программы 2/ }).click();
  await expect(photos.getByRole("button", { name: /Яхты программы 2/ })).toHaveAttribute("aria-pressed", "true");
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
  await expect(plans.getByRole("link")).toHaveAttribute("href", /venice-\d+\.webp/);
  await plans.getByRole("button", { name: "Планировка судна" }).click();
  await expect(plans.getByRole("link")).toHaveAttribute("href", "/media/showcase/petersburg-moscow-route.svg");
  const film = page.locator("#cruise-video");
  await film.getByRole("button", { name: "Смотреть видео", exact: true }).click();
  await expect(film.locator("video")).toHaveAttribute("src", "/layout-fixtures/square.mp4");
  await expect.poll(() => film.locator("video").evaluate(el => el.currentTime)).toBeGreaterThan(0.08);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.goto("/cruises/ladoga");
  await expect(page.getByRole("button", { name: /Тур по каюте|Яхты программы/ })).toHaveCount(0);
  await expect(page.getByText("Речной причал", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Описание каюты" })).toBeVisible();
});

test("the other vessels rail reaches every yacht independently of card photographs", async ({ page }) => {
  await page.goto("/arenda-yachty?size=all");
  const fleet = await page.locator("[data-vessel]").evaluateAll(cards => cards.map(c => c.dataset.vessel));
  await page.goto("/arenda-yachty/majesty-44");
  const section = page.locator(".related-vessels");
  const rail = section.locator(".related-rail");
  const ids = await rail.locator("[data-vessel]").evaluateAll(cards => cards.map(c => c.dataset.vessel));
  const index = fleet.indexOf("majesty-44");
  expect(index).toBeGreaterThanOrEqual(0);
  expect(ids).toEqual([...fleet.slice(index + 1), ...fleet.slice(0, index)]);
  const back = section.getByRole("button", { name: "Предыдущие суда" });
  const next = section.getByRole("button", { name: "Следующие суда" });
  await expect(back).toBeDisabled();
  const range = section.locator(".related-pager span");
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
  test("opens every page and previews an existing image without discarding the draft or duplicating the file", async ({ page, request }) => {
    await page.goto("/admin?section=routes&id=finskiy-zaliv&assetPage=1");
    const form = page.locator("#routes form");
    await form.locator('[name="name.ru"]').fill("Несохранённое название");
    const library = page.locator("#media-library");
    await expect(library.locator("li")).toHaveCount(12);
    await library.getByRole("link", { name: /Смотреть дальше/ }).click();
    await expect(library.locator("li")).toHaveCount(1);
    await expect(library.locator(".pager")).toContainText("Страница 2 из 2");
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
    expect((await (await request.get("/api/admin/uploads?page=1")).json()).total).toBe(13);
    await expect(form.locator('[name="name.ru"]')).toHaveValue("Несохранённое название");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});
