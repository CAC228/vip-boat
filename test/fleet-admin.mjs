import assert from "node:assert/strict";
import { chromium, devices, expect } from "@playwright/test";
import sharp from "sharp";
import { photoKey } from "../src/lib/media.ts";

async function verifyPhotoOrder(page, context, json) {
  const vesselApi = "/api/v1/vessels/meridian-381";
  const initial = await json(vesselApi);
  await page.goto("/admin?boat=meridian-381#edit-photos");
  const list = page.getByRole("list", { name: "Фотографии экстерьера" });
  const first = list.locator("li").first();
  const second = list.locator("li").nth(1);
  const a = await first.getAttribute("data-photo");
  const b = await second.getAttribute("data-photo");
  const field = page.locator('textarea[name="photos"]');
  const draft = await field.inputValue();
  assert.deepEqual([a, b], initial.images.slice(0, 2));
  await expect(first.locator("img")).toBeVisible();
  await first.locator("img").evaluate(image => image.decode());

  const touch = await context.newCDPSession(page);
  async function dragSecondToFirst(finish) {
    await first.scrollIntoViewIfNeeded();
    const from = await second.locator("[data-photo-grip]").boundingBox();
    const to = await first.locator("[data-photo-grip]").boundingBox();
    const point = y => ({ x: Math.round(from.x + from.width / 2), y: Math.round(y) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point(from.y + from.height / 2)] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point(to.y + to.height / 3)] });
    await expect(page.locator(".photo-order-floating")).toBeVisible();
    await expect(first).toHaveAttribute("data-photo", b);
    assert.deepEqual((await json(vesselApi)).images, initial.images);
    await touch.send("Input.dispatchTouchEvent", { type: finish, touchPoints: [] });
    await expect(page.locator(".photo-order-floating")).toHaveCount(0);
  }
  try {
    await dragSecondToFirst("touchCancel");
    await expect(first).toHaveAttribute("data-photo", a);
    await expect(field).toHaveValue(draft);
    await dragSecondToFirst("touchEnd");
    await expect(first).toHaveAttribute("data-photo", b);
  } finally { await touch.detach(); }

  await list.getByRole("button", { name: "Поднять фото 2", exact: true }).press("Enter");
  await expect(first).toHaveAttribute("data-photo", a);
  await expect(list.getByRole("button", { name: "Опустить фото 1", exact: true })).toBeFocused();
  await list.getByRole("button", { name: "Опустить фото 1", exact: true }).tap();
  await expect(first).toHaveAttribute("data-photo", b);

  await page.getByRole("button", { name: "Сохранить изменения", exact: true }).tap();
  await expect(page.getByText("Изменения сохранены.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(first).toHaveAttribute("data-photo", b);
  const saved = await json(vesselApi);
  assert.deepEqual(saved.images, [b, a, ...initial.images.slice(2)]);
  assert.deepEqual(saved.interiorImages, initial.interiorImages);
}

async function verifyInteriorPreview(page, browser, base, json) {
  const api = "/api/v1/vessels/meridian-381";
  const before = await json(api);
  const visitor = await browser.newPage({ baseURL: base, viewport: { width: 1440, height: 900 } });
  async function checkPreview(photo) {
    async function checkImage(img) {
      await expect(img).toBeVisible();
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(el => el.decode());
      assert.equal(photoKey(await img.getAttribute("src")), photoKey(photo));
    }
    await visitor.goto("/arenda-yachty");
    const card = visitor.locator('[data-vessel="meridian-381"]');
    await card.locator(".card-cover").hover();
    await checkImage(card.locator(".card-cover__interior[data-ready] img"));
    await visitor.goto("/arenda-yachty/meridian-381");
    const tile = visitor.locator(".vessel-gallery__thumbnail").filter({ hasText: "Интерьер" }).first();
    await checkImage(tile.locator("img"));
  }
  try {
    await checkPreview(before.interiorImages[0]);
    await page.goto("/admin?boat=meridian-381#edit-photos");
    const list = page.getByRole("list", { name: "Фотографии интерьера" });
    await list.getByRole("button", { name: "Поднять фото 3", exact: true }).tap();
    await list.getByRole("button", { name: "Поднять фото 2", exact: true }).tap();
    await page.getByRole("button", { name: "Сохранить изменения", exact: true }).tap();
    await expect(page.getByText("Изменения сохранены.", { exact: true })).toBeVisible();
    const saved = await json(api);
    assert.equal(saved.images[0], before.images[0]);
    assert.equal(saved.interiorImages[0], before.interiorImages[2]);
    await checkPreview(saved.interiorImages[0]);
  } finally { await visitor.close(); }
}

export async function verifyFleetAndPhotoControls({ base, password, json, call, version }) {
  const section = "arenda-catera";
  const api = "/api/admin/fleet-order/" + section;
  const yachts = "/api/admin/fleet-order/arenda-yachty";
  const before = await json(api);
  const peer = await json(yachts);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, baseURL: base,
    httpCredentials: { username: "admin", password },
  });
  const page = await context.newPage();
  const vesselApi = "/api/admin/vessels/nord";
  try {
    await page.goto("/admin?section=fleet-order&category=" + section);
    const list = page.locator(".fleet-order-list");
    const last = list.locator("li").last();
    const moved = await last.locator('[name=slug]').inputValue();
    const label = await last.getByRole("link").textContent();
    await last.getByRole("button", { name: "В начало · " + label }).click();
    await expect(list.locator("li").first().getByRole("link")).toHaveText(label);
    await page.getByRole("button", { name: "Сохранить порядок" }).click();
    await expect(page.getByText("Порядок сохранён.")).toBeVisible();
    const after = await json(api);
    assert.deepEqual(after.order, [moved, ...before.order.slice(0, -1)]);
    assert.deepEqual(await json(yachts), peer);
    await json(api, "PATCH", { order: before.order }, version(before.revision), 409);
    await page.goto("/" + section);
    await expect(page.locator(".catalog-results .fleet-card").first()).toHaveAttribute("data-vessel", moved);
    const publicRows = await (await fetch(base + "/api/v1/vessels?section=" + section + "&limit=200")).json();
    assert.deepEqual(publicRows.items.map(row => row.slug), after.order);
    const least = Math.min(...publicRows.items.map(row => row.price));
    const cheapest = new Set(publicRows.items.filter(row => row.price === least).map(row => row.slug));
    await page.goto("/" + section + "?sort=price-asc");
    const first = await page.locator(".catalog-results .fleet-card").first().getAttribute("data-vessel");
    assert.ok(cheapest.has(first));
    await json(api, "PATCH", { order: before.order }, version(after.revision));

    const saleOrder = "/api/admin/fleet-order/prodazha-yacht";
    const saleA = { slug: "check-order-first", name: "Яхта для продажи А" };
    const saleB = { slug: "check-order-second", name: "Яхта для продажи Б" };
    for (const sale of [saleA, saleB]) {
      await json("/api/admin/sales", "POST", { ...sale, price: "100 ₽", meta: "12 м", image: "hero", href: "/contacts" }, {}, 201);
    }
    const salePrevious = await json(saleOrder);
    const front = [saleB.slug, saleA.slug];
    const order = [...front, ...salePrevious.order.filter(slug => !front.includes(slug))];
    await json(saleOrder, "PATCH", { order }, version(salePrevious.revision));
    const savedSales = await json("/api/v1/sales?limit=200");
    assert.deepEqual(savedSales.items.map(row => row.slug), order);
    const motorYachts = savedSales.items.filter(row => (row.category ?? "motor-yachts") === "motor-yachts");
    assert.deepEqual(motorYachts.slice(0, 2).map(row => row.name), [saleB.name, saleA.name]);
    await page.goto("/prodazha-yacht");
    await expect(page.locator("#sale-motor-yachts .sale__cards h3")).toHaveText(motorYachts.map(row => row.name));
    await page.goto("/admin?section=fleet-order&category=prodazha-yacht");
    await expect(page.locator(".fleet-order-list li a")).toHaveText(savedSales.items.map(row => row.name));

    await verifyPhotoOrder(page, context, json);
    await verifyInteriorPreview(page, browser, base, json);

    const name = "Проверка удаления фото.png";
    const bytes = await sharp({ create: { width: 37, height: 29, channels: 3, background: "#2c78ab" } }).png().toBuffer();
    const response = await context.request.post("/api/admin/uploads", {
      data: bytes, headers: { "X-File-Name": encodeURIComponent(name) },
    });
    assert.equal(response.status(), 201);
    const file = await response.json();
    assert.match(file.url, /^\/uploads\/[a-f0-9]{64}\.png$/);
    const remove = () => page.getByRole("button", { name: "Удалить фото · " + name });
    const modal = page.getByRole("dialog", { name: "Удалить фотографию?" });
    const confirm = () => modal.getByRole("button", { name: "Удалить файл" }).click();
    await page.goto("/admin?section=media&assetQuery=" + encodeURIComponent(name));
    await remove().click();
    await expect(modal.getByText(name)).toBeVisible();
    await expect(modal.getByRole("button", { name: "Оставить фото" })).toBeFocused();
    await modal.getByRole("button", { name: "Оставить фото" }).click();
    await expect(remove()).toBeVisible();
    assert.equal((await fetch(base + file.url)).status, 200);
    assert.equal((await call("/api/admin/uploads", "DELETE", { url: file.url })).status, 422);

    const vessel = await json(vesselApi);
    const linked = await json(vesselApi, "PATCH", { images: [...vessel.images, file.url] }, version(vessel.revision));
    await remove().click();
    await confirm();
    await expect(modal.getByText(/Фотография используется на сайте/)).toBeVisible();
    await modal.getByRole("button", { name: "Оставить фото" }).click();
    const unlinked = await json(vesselApi, "PATCH", { images: vessel.images }, version(linked.revision));
    await remove().click();
    await confirm();
    await expect(modal).toBeHidden();
    await expect(page.getByText("Фотография удалена.")).toBeVisible();
    await expect(remove()).toHaveCount(0);
    assert.equal((await fetch(base + file.url)).status, 404);
    await json(vesselApi, "PATCH", { images: [...vessel.images, file.url] }, version(unlinked.revision), 409);
  } finally { await browser.close(); }
}
