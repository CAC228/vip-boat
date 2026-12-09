import { expect, test } from "@playwright/test";

const path = "/arenda-yachty/meridian-381";

test("the public vessel shows the editor's facts alongside on-board amenities", async ({ page, request }) => {
  const vessel = await (await request.get("/api/v1/vessels/meridian-381")).json();
  await page.goto(path);
  const onBoard = page.locator(".vessel-detail__body > section").first();
  const facts = onBoard.locator("dl.vessel-facts");
  const expected = vessel.specifications.map(row => row.split(" — "));
  expect(expected.length).toBeGreaterThan(10);
  expect(await facts.locator(":scope > div").evaluateAll(rows => rows.map(row =>
    [row.querySelector("dt").textContent, row.querySelector("dd").textContent]))).toEqual(expected);
  await expect(onBoard.getByText("Bluetooth", { exact: true })).toHaveCount(1);
  await expect(page.locator(".catalog-details").getByRole("heading", { name: "Характеристики" })).toHaveCount(0);
  expect(await facts.evaluate(el => Array.from(el.querySelectorAll("dt,dd")).every(row =>
    row.scrollWidth <= row.clientWidth + 1 && row.getBoundingClientRect().right <= document.documentElement.clientWidth + 1))).toBe(true);
});

test("vessel description expands from its excerpt and collapses back to a visible control", async ({ page }) => {
  await page.goto(path);
  const details = page.locator(".description-disclosure");
  const summary = details.locator("summary");
  const last = details.locator(":scope > div > :last-child");
  const faq = page.getByRole("heading", { name: "Вопросы и ответы" });
  await expect(last).toBeHidden();
  await expect(faq).toBeVisible();
  await expect(summary).toHaveText(/Показать больше/);
  await summary.press("Enter");
  await expect(last).toBeVisible();
  await expect(summary.locator(":visible").first()).toHaveText("Скрыть");
  await summary.scrollIntoViewIfNeeded();
  await summary.click();
  await expect(last).toBeHidden();
  await expect(summary).toBeInViewport();
  await expect(summary.locator(":visible").first()).toHaveText("Показать больше");
  await expect(faq).toBeVisible();
});

test.describe("server-rendered vessel descriptions", () => {
  test.use({ javaScriptEnabled: false });
  test("the entire text is delivered and the disclosure works without JavaScript", async ({ page }) => {
    await page.goto(path);
    const details = page.locator(".description-disclosure");
    const last = details.locator(":scope > div > :last-child");
    expect(await last.textContent()).toBeTruthy();
    await expect(last).toBeHidden();
    await details.locator("summary").click();
    await expect(last).toBeVisible();
  });
});
