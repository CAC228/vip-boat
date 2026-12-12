import { test, expect } from "@playwright/test";
import { programStory, programTeaser } from "./program-copy.mjs";

for (const [section, path] of [
  ["routes", "/routes/finskiy-zaliv"],
  ["events", "/events/raising-bridges-by-boat"],
  ["events", "/events/wedding"],
  ["catering", "/catering/furshet"],
  ["partners", "/catering/partners/vi-group"],
]) {
  test(path + " keeps a short preview and the full description on its own page", async ({ page }) => {
    await page.goto("/" + path.split("/")[1]);
    const link = page.locator('a.link-arrow[href="' + path + '"]');
    const card = page.getByRole("article").filter({ has: link });
    const text = card.locator("p:not(.kicker)").first();
    const preview = await text.textContent();
    expect(preview.trim().length).toBeGreaterThan(0);
    expect(preview.length).toBeLessThanOrEqual(160);
    if (section !== "events") expect(preview).toBe(programTeaser);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(path);

    const detail = page.locator("article.editorial-feature");
    const full = detail.locator(".editorial-description");
    if (section === "events") {
      const saved = await full.textContent();
      expect(saved.length).toBeGreaterThan(160);
      expect(saved.replace(/\s+/gu, " ")).toContain(preview.replace(/…$/, ""));
    } else await expect(full).toHaveText(programStory);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [861, 860, 320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const { gap, overflow, overlap } = await detail.evaluate(async el => {
        // На границе колонок снимаем размеры в первом кадре после поворота.
        await new Promise(resolve => requestAnimationFrame(resolve));
        const media = el.firstElementChild.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el.querySelector(".editorial-description"));
        return {
          gap: media.top - el.getBoundingClientRect().top,
          overflow: el.scrollWidth - el.clientWidth,
          overlap: [...range.getClientRects()].some(r => r.width > 0 && r.left < media.right - 1 && r.top < media.bottom - 1),
        };
      });
      expect(Math.abs(gap), path + " media gap at " + width).toBeLessThanOrEqual(1);
      expect(overflow, path + " overflow at " + width).toBeLessThanOrEqual(1);
      expect(overlap, path + " text over media at " + width).toBe(false);
    }
    await detail.locator(".editorial-actions button").first().click({ trial: true });
  });
}

test("the sale photo stays beside the introduction and stops at the end of the section", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/prodazha-yacht");
  await page.evaluate(() => document.fonts.ready);
  const grid = page.locator(".sale__grid");
  const media = grid.locator(".sale__media");
  await expect(grid.locator(".sale__text")).toHaveText(programStory);
  const topGap = await grid.evaluate(el =>
    el.querySelector(".sale__media").getBoundingClientRect().top - el.getBoundingClientRect().top);
  expect(Math.abs(topGap)).toBeLessThanOrEqual(1);
  await grid.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top + 250, behavior: "instant" }));
  await expect(media).toBeInViewport({ ratio: 0.99 });
  await expect(grid.locator(".sale__text")).toHaveText(programStory);
  await grid.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().bottom - 250, behavior: "instant" }));
  const photoBox = await media.boundingBox();
  const gridBox = await grid.boundingBox();
  expect(photoBox.y + photoBox.height).toBeLessThanOrEqual(gridBox.y + gridBox.height + 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(media).toHaveCSS("position", "static");
});

test("unbroken text does not widen public columns on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  for (const [url, selectors] of [
    ["/", [".manifesto__text", ".review p", ".reason__text", ".vessel p"]],
    ["/prodazha-yacht", [".sale__text", ".sale__steps li p"]],
    ["/catering", [".editorial-feature__body h2", ".partner-preview p"]],
    ["/arenda-yachty/meridian-381", [".vessel-detail__body > section > p"]],
  ]) {
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    for (const selector of selectors) {
      const overflow = await page.locator(selector).first().evaluate(el => {
        const node = el.firstChild;
        const original = node.textContent;
        try {
          node.textContent = "Прогулка".repeat(12);
          return Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth);
        } finally {
          node.textContent = original;
        }
      });
      expect(overflow, url + " " + selector).toBeLessThanOrEqual(1);
    }
  }
});
