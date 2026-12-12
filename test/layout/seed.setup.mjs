import { expect, test as setup } from "@playwright/test";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { ladogaStory } from "./cruise-copy.mjs";
import { programStory } from "./program-copy.mjs";

setup.use({ httpCredentials: { username: "admin", password: process.env.VIP_BOAT_ADMIN_PASSWORD } });

setup("save replacement media through the local admin", async ({ page, request }) => {
  async function save(query, section, fields) {
    await page.goto("/admin" + query);
    const form = page.locator(section + " form[method=post]");
    for (const [name, value] of Object.entries(fields)) {
      const selector = `[name="${name}"]`;
      const links = form.locator("details.photo-order-links:not([open])").filter({ has: page.locator(selector) });
      if (await links.count()) await links.locator("summary").click();
      await form.locator(selector).fill(value);
    }
    await form.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(page.getByRole("status").filter({hasText:"Изменения сохранены"})).toContainText("Изменения сохранены");
  }

  const portrait = "/media/showcase/meridian-tour.mp4";
  const square = "/layout-fixtures/square.mp4";
  const rutube = "https://rutube.ru/video/00000000000000000000000000000000/";
  await save("?boat=meridian-381", "#boats", { pierVideo: square });
  await save("?boat=yahta-monaco", "#boats", { previewVideo: "", video: "" });
  // Warm pages that also show California before the editor changes its video.
  for (const path of ["/", "/arenda-yachty/meridian-381"]) expect((await request.get(path)).ok()).toBe(true);
  await save("?boat=kalifornia-62", "#boats", { previewVideo: square, video: "/layout-fixtures/square.webm" });
  await save("?partner=vi-group", "#partners", { video: portrait, description: programStory });
  await save("?partner=eva-catering", "#partners", { video: rutube });
  await save("?section=landing", "#landing", { saleText: programStory });
  await save("?section=media", "#media", { social: square, cruiseVideo: "/media/showcase/meridian-preview.mp4" });
  for (const path of ["/cruises/sankt-peterburg-moskva", "/routes/finskiy-zaliv"])
    expect((await request.get(path)).ok()).toBe(true);
  await save("?section=routes&id=finskiy-zaliv", "#routes", { video: square, routeMap: "venice", "description.ru": programStory });
  await save("?section=catering&id=furshet", "#catering", { "description.ru": programStory });
  await page.goto("/admin?section=catering&id=furshet");
  await expect(page.locator('#catering textarea[name="description.ru"]')).toHaveValue(programStory);
  await save("?section=cruises&id=ladoga", "#cruises", { "description.ru": ladogaStory });
  await page.goto("/admin?section=cruises&id=ladoga");
  await expect(page.locator('#cruises textarea[name="description.ru"]')).toHaveValue(ladogaStory);
  await save("?section=cruises&id=sankt-peterburg-moskva", "#cruises", {
    placePhotos: "routes\ncruise-moscow", galleryPhotos: "reason-marina\nazimut-62",
    "galleryTitle.ru": "Достопримечательности Петербурга", cabinTour: "https://example.invalid/cabin-tour",
    "cabinDescription.ru": "На борту две гостевые каюты.", cabinPhoto: "reason-salon",
    "included.ru": "Размещение в каюте\nРабота экипажа", video: square,
    "pier.name": "Речной причал", "pier.lat": "59.965", "pier.lon": "30.255", pierVideo: portrait,
    deckPlan: "/media/showcase/petersburg-moscow-route.svg", routeMap: "venice",
  });
  await save("?boat=moulin-rouge", "#boats", {
    photos: "/media/moulin-rouge-480.webp",
    interiorPhotos: "",
    video: "https://vkvideo.ru/video-100000000_1000",
    pierVideo: rutube,
  });
});

setup("prepare two pages of real photographs in the local library", async ({ request }) => {
  for (const name of ["alta", "alta-salon", "ameli", "ameli-salon", "azimut-62", "azimut-62-salon", "fairline-65",
    "fairline-65-salon", "galeon-440", "galeon-440-salon", "cruise-moscow", "cruise-valaam", "hero"]) {
    const file = fileURLToPath(new URL("../../public/media/" + name + "-480.webp", import.meta.url));
    const data = await sharp(file).resize(97).webp().toBuffer();
    const response = await request.post("/api/admin/uploads", { data, headers: { "X-File-Name": "qa-library-" + name + ".webp" } });
    expect(response.status()).toBe(201);
  }
  const first = await (await request.get("/api/admin/uploads?q=qa-library-&page=1")).json();
  const last = await (await request.get("/api/admin/uploads?q=qa-library-&page=999")).json();
  expect([first.total, first.items.length, last.page, last.items.length]).toEqual([13, 12, 2, 1]);
  expect(new Set([...first.items, ...last.items].map(row => row.url)).size).toBe(13);
});
