import { expect, test } from "@playwright/test";

async function resize(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForFunction(w => matchMedia("(width: " + w + "px)").matches, width);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test("category counts stay legible and aligned when the strip wraps", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const strip = page.locator(".strip__tab em");
  await expect(strip.first()).toBeVisible();
  await expect(page.locator(".tile__label em")).toHaveCount(await strip.count());
  const counts = page.locator(".strip__tab em, .tile__label em");
  async function checkLayout(width) {
    await resize(page, width);
    const problems = await counts.evaluateAll(nodes => {
      const failures = [];
      for (const item of nodes) {
        const label = item.parentElement;
        const { fontSize, letterSpacing } = getComputedStyle(item);
        const box = item.getBoundingClientRect();
        const container = label.getBoundingClientRect();
        if (parseFloat(fontSize) < 13 || parseFloat(letterSpacing) > 0 ||
            box.height < 20 || box.left < container.left - 1 || box.right > container.right + 1 ||
            box.top < container.top - 1 || box.bottom > container.bottom + 1 ||
            box.right > innerWidth || item.scrollWidth > item.clientWidth + 1 || label.scrollWidth > label.clientWidth + 1) {
          failures.push([label.className, label.textContent, fontSize, box.width, box.height]);
        }
      }
      return failures;
    });
    expect(problems, "Category counters at " + width).toEqual([]);
  }
  for (const width of [1540, 1440, 1280, 1024, 768, 561, 390, 320]) await checkLayout(width);
  await counts.evaluateAll(nodes => nodes.forEach(el => { el.textContent = "128"; }));
  for (const width of [1440, 561, 320]) await checkLayout(width);
  await strip.first().click();
  await expect(page).toHaveURL(/\/arenda-yachty$/);
});

test("the length ribbon stays readable after SVG scaling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/");
  const stage = page.locator(".featured__stage");
  const slider = stage.getByRole("slider");
  await expect(slider).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", await slider.getAttribute("aria-valuemax"));
  for (const width of [320, 401, 561]) {
    await resize(page, width);
    const { sizes, gaps } = await stage.evaluate(el => {
      const sizes = [...el.querySelectorAll("svg text")].map(node => {
        const { a, b } = node.getScreenCTM();
        return parseFloat(getComputedStyle(node).fontSize) * Math.hypot(a, b);
      });
      const boxes = [...el.querySelectorAll(".featured__length")].map(n => n.getBoundingClientRect());
      return { sizes, gaps: boxes.slice(1).map((box, i) => box.left - boxes[i].right) };
    });
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.min(...sizes), "Scaled digits at " + width).toBeGreaterThanOrEqual(12);
    expect(Math.min(...gaps), "Adjacent lengths at " + width).toBeGreaterThan(0);
  }
});

test("small prices, labels and gallery filters keep a readable type size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  async function check(selector) {
    const elements = page.locator(selector).filter({ visible: true });
    await expect(elements.first()).toBeVisible();
    const sizes = await elements.evaluateAll(nodes => nodes.map(el => parseFloat(getComputedStyle(el).fontSize)));
    expect(Math.min(...sizes), selector).toBeGreaterThanOrEqual(12);
  }
  await page.goto("/");
  await check(".card__price s");
  await check(".form label span, .form label small");
  await check(".btn--sm");
  await page.goto("/arenda-yachty/meridian-381");
  await page.locator(".vessel-gallery__all").click();
  await check(".vessel-lightbox__filters button, .vessel-lightbox__filters span");
  await page.keyboard.press("Escape");
  await page.locator('button[aria-controls="estimate-drawer"]').click();
  await check(".estimate small");
});
