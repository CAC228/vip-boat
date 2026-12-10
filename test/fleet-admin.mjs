import assert from "node:assert/strict";
import { chromium, devices, expect } from "@playwright/test";
import sharp from "sharp";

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
    await json(saleOrder, "PATCH", { order: [saleB.slug, saleA.slug] }, version(salePrevious.revision));
    await page.goto("/prodazha-yacht");
    await expect(page.locator(".sale__cards h3")).toHaveText([saleB.name, saleA.name]);
    const savedSales = await (await fetch(base + "/api/v1/sales")).json();
    assert.deepEqual(savedSales.items.map(row => row.slug), [saleB.slug, saleA.slug]);
    await page.goto("/admin?section=fleet-order&category=prodazha-yacht");
    await expect(page.locator(".fleet-order-list li a")).toHaveText([saleB.name, saleA.name]);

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
