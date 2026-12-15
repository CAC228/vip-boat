import { expect, test } from "@playwright/test";

const catalog = "/arenda-yachty";
const vessel = catalog + "/kalifornia-62";

test.describe("Rental dates in St Petersburg", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("an open calculator rejects the previous date at St Petersburg midnight", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2031-02-14T20:55:00Z"));
    await page.goto(vessel + "#estimate");
    const drawer = page.locator("#estimate-drawer[open]");
    const date = drawer.locator('input[name="date"]');
    const next = drawer.getByRole("button", { name: "Продолжить к заявке" });
    const enquiry = page.locator("dialog.enquire-dialog[open]");

    await expect(date).toHaveAttribute("min", "2031-02-14");
    await date.fill("2031-02-13");
    await expect(date).toHaveAttribute("aria-invalid", "true");
    await expect(next).toBeDisabled();
    await date.fill("2031-02-14");
    await expect(next).toBeEnabled();

    await page.clock.setFixedTime(new Date("2031-02-14T21:01:00Z"));
    await next.click();
    await expect(date).toHaveAttribute("min", "2031-02-15");
    await expect(drawer.getByRole("status").filter({ hasText: "Дата рейса уже прошла" })).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(enquiry).toHaveCount(0);

    await date.fill("2031-02-15");
    await next.click();
    await expect(enquiry.locator("time")).toHaveAttribute("datetime", /^2031-02-15/);
  });
});

test("Back dismisses the estimate on California, Forward restores it and the next Back reaches the yacht list", async ({ page }) => {
  await page.goto(catalog);
  await page.locator('[data-vessel="kalifornia-62"] .card__body').click();
  const opener = page.getByRole("button", { name: /Калькулятор аренды/ });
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
