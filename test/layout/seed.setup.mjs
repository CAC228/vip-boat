import { expect, test as setup } from "@playwright/test";

setup.use({ httpCredentials: { username: "admin", password: process.env.VIP_BOAT_ADMIN_PASSWORD } });

setup("save replacement media through the local admin", async ({ page, request }) => {
  async function save(query, section, fields) {
    await page.goto("/admin" + query);
    const form = page.locator(section + " form[method=post]");
    for (const [name, value] of Object.entries(fields)) {
      await form.locator(`[name="${name}"]`).fill(value);
    }
    await form.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(page.getByRole("status").filter({hasText:"Изменения сохранены"})).toContainText("Изменения сохранены");
  }

  const portrait = "/media/showcase/meridian-tour.mp4";
  const square = "/layout-fixtures/square.mp4";
  const rutube = "https://rutube.ru/video/00000000000000000000000000000000/";
  await save("?boat=meridian-381", "#boats", { pierVideo: square });
  // Warm pages that also show California before the editor changes its video.
  for (const path of ["/", "/arenda-yachty/meridian-381"]) expect((await request.get(path)).ok()).toBe(true);
  await save("?boat=kalifornia-62", "#boats", { previewVideo: square, video: "/layout-fixtures/square.webm" });
  await save("?partner=vi-group", "#partners", { video: portrait });
  await save("?partner=eva-catering", "#partners", { video: rutube });
  await save("?section=media", "#media", { social: square, cruiseVideo: "/media/showcase/meridian-preview.mp4" });
  await save("?boat=moulin-rouge", "#boats", {
    photos: "/media/moulin-rouge-480.webp",
    interiorPhotos: "",
    video: "https://vkvideo.ru/video-100000000_1000",
    pierVideo: rutube,
  });
});
