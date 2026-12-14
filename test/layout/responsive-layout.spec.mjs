import { expect, test } from "@playwright/test";

test("catering cards keep three, two or one column across breakpoints", async ({ page }) => {
  await page.goto("/catering");
  const grid = page.locator(".catering-partners .cards");
  await expect(grid).toBeVisible();
  for (const [width, columns] of [[1101, 3], [1100, 2], [561, 2], [560, 1]]) {
    await page.setViewportSize({ width, height: 800 });
    const count = await grid.evaluate(list => {
      const first = list.firstElementChild.offsetTop;
      return [...list.children].filter(card => card.offsetTop === first).length;
    });
    expect(count, `cards in the first row at ${width}px`).toBe(columns);
  }
  await expect(page.locator(".header__contact")).toHaveCSS("padding", "0px");
});

test.describe("admin navigation", () => {
  test.use({ httpCredentials: { username: "admin", password: process.env.VIP_BOAT_ADMIN_PASSWORD } });

  test("the admin switches between a menu and the sidebar on resize", async ({ page }) => {
    await page.goto("/admin");
    const menu = page.locator("details.mobile");
    const sidebar = page.locator("aside nav");
    await page.setViewportSize({ width: 820, height: 760 });
    await expect(sidebar).toBeHidden();
    await menu.locator("summary").click();
    await expect(menu.locator("nav")).toHaveCSS("display", "grid");
    await page.setViewportSize({ width: 821, height: 760 });
    await expect(menu).toBeHidden();
    await expect(sidebar).toBeVisible();
  });
});
