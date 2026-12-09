import { expect, test } from "@playwright/test";

const catalog = "/arenda-yachty";
const vessel = catalog + "/kalifornia-62";

test("Back dismisses the estimate on California, Forward restores it and the next Back reaches the yacht list", async ({ page }) => {
  await page.goto(catalog);
  await page.locator('[data-vessel="kalifornia-62"] .card__body').click();
  const opener = page.getByRole("button", { name: /Рассчитать аренду/ });
  const drawer = page.locator("#estimate-drawer");
  await opener.click();
  await drawer.getByLabel("Часов", { exact: true }).selectOption("4");
  const details = drawer.getByRole("link", { name: /Детали/ });
  if (await details.isVisible()) {
    await details.click();
    await expect(drawer.locator("#estimate-summary")).toBeFocused();
  }
  await expect(page).toHaveURL(url => url.pathname === vessel && url.hash === "#estimate");
  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(url => url.pathname === vessel && !url.hash);
  await expect(opener).toBeFocused();
  await page.goForward();
  await expect(drawer).toBeVisible();
  await expect(drawer.getByLabel("Часов", { exact: true })).toHaveValue("4");
  await drawer.getByRole("button", { name: "Закрыть" }).click();
  await expect(page).toHaveURL(url => url.pathname === vessel && !url.hash);
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(url => url.pathname === vessel && !url.hash);
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === catalog);
});

test("a direct estimate link can be reloaded and closed to the vessel before leaving", async ({ page }) => {
  await page.goto(catalog);
  await page.goto(vessel + "?from=catalog#estimate");
  const drawer = page.locator("#estimate-drawer");
  await expect(drawer).toBeVisible();
  await page.reload();
  await expect(drawer).toBeVisible();
  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(url => url.pathname === vessel && url.search === "?from=catalog" && !url.hash);
  await page.goBack();
  await expect(page).toHaveURL(url => url.pathname === catalog);
});
