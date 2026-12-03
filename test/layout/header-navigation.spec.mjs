import { expect, test } from "@playwright/test";

test("cruises and catering open from the laptop bar, tablet bar or first screen of the phone menu", async ({ page, viewport, isMobile }) => {
  const width = isMobile ? viewport.width : 1280;
  await page.setViewportSize({ width, height: viewport.height });
  await page.goto("/");
  const header = page.getByRole("banner");
  const dialog = page.getByRole("dialog", { name: "Меню" });
  const menu = header.getByRole("button", { name: "Меню" });
  const edgeWidth = () => header.locator(".header-logo__edge").evaluate(el => parseFloat(getComputedStyle(el).strokeWidth));
  const photoEdge = await edgeWidth();

  for (const [label, href, heading] of [
    ["Круизы", "/cruises", "Круизы из Петербурга"],
    ["Кейтеринг", "/catering", "Кейтеринг на борту"],
  ]) {
    if (width < 600) await menu.click();
    const region = width < 600 ? dialog : header;
    const link = region.getByRole("link", { name: label, exact: true });
    await expect(link).toBeInViewport({ ratio: 1 });
    await expect(link).toHaveAttribute("href", href);
    await link.click();
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await expect(header).toHaveCSS("color", "rgb(31, 43, 46)");
    await expect(dialog).toBeHidden();
    await header.getByRole("link", { name: "Vip Boat" }).click();
    await expect(page.locator(".hero")).toBeVisible();
  }
  await page.evaluate(() => scrollTo({ top: document.querySelector(".hero").offsetHeight + 10, behavior: "instant" }));
  await expect(header).toHaveCSS("color", "rgb(31, 43, 46)");
  await expect.poll(edgeWidth).toBeGreaterThan(photoEdge);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect.poll(edgeWidth).toBe(photoEdge);
});

test("translated service links keep their locale and leave space for the logo", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const [locale, services, cruises, catering] of [
    ["en", "Services", "Cruises", "Catering"], ["zh", "服务", "游轮", "餐饮"],
  ]) {
    await page.goto("/" + locale);
    await page.evaluate(() => document.fonts.ready);
    const header = page.getByRole("banner");
    const links = header.getByRole("navigation", { name: services });
    await expect(links.getByRole("link", { name: cruises })).toHaveAttribute("href", "/" + locale + "/cruises");
    await expect(links.getByRole("link", { name: catering })).toHaveAttribute("href", "/" + locale + "/catering");
    const fleet = await header.locator(".header__nav").boundingBox();
    const logo = await header.getByRole("link", { name: "Vip Boat" }).boundingBox();
    const right = await links.boundingBox();
    expect(logo.x - (fleet.x + fleet.width)).toBeGreaterThan(10);
    expect(right.x - (logo.x + logo.width)).toBeGreaterThan(10);
  }
});
