import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.use({ deviceScaleFactor: 2 });

test("the wordmark stays legible when the browser only supports legacy RGB colors", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args) => {
      if (args.some(arg => arg.includes("rgb(from"))) return false;
      return supports(...args);
    };
  });
  await page.goto("/", { waitUntil: "networkidle" });
  const logo = page.getByRole("banner").getByRole("link", { name: "Vip Boat", exact: true });
  const geometry = await logo.evaluate(el => {
    const opening = getComputedStyle(el.querySelector(".header-logo__opening"));
    const edge = getComputedStyle(el.querySelector(".header-logo__edge"));
    return {
      opening: parseFloat(opening.strokeWidth),
      rim: (parseFloat(edge.strokeWidth) - parseFloat(opening.strokeWidth)) / 2,
      alignment: edge.transform,
    };
  });
  expect(geometry.opening).toBeGreaterThanOrEqual(.85);
  expect(geometry.rim).toBeGreaterThanOrEqual(.69);
  expect(geometry.alignment).toBe("none");

  const title = page.locator(".hero__title span").last();
  await title.evaluate(el => scrollTo({ top: scrollY + el.getBoundingClientRect().top - 18, behavior: "instant" }));
  await expect(title).toHaveAttribute("data-wordmark-paint", "text");
  await expect.poll(() => title.evaluate(el => getComputedStyle(el).backgroundImage))
    .toMatch(/linear-gradient\(rgb\(0, 0, 0\)/);
});

test("the logo inverts only overlapping type and dark UI, including where both cross a photograph", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const logo = page.getByRole("banner").getByRole("link", { name: "Vip Boat", exact: true });
  const solid = 0x142830;
  const photo = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#142830" } }).png().toBuffer();
  await page.evaluate(async src => {
    const section = document.createElement("section");
    section.id = "wordmark-scene";
    section.style.cssText = "position:relative;height:400px;background-color:#142830";
    const image = new Image();
    image.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    image.src = src;
    section.append(image);
    document.querySelector("main").prepend(section);
    await image.decode();
  }, "data:image/png;base64," + photo.toString("base64"));
  const raster = async png => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const box = await logo.boundingBox();
  const clip = { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) };
  async function sample() {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return raster(await page.screenshot({ clip }));
  }
  const reference = await sample();
  const image = page.locator("#wordmark-scene img");
  await image.evaluate(el => { el.style.filter = "invert(1)"; });
  const lightReference = await sample();
  await image.evaluate(el => { el.style.filter = ""; el.style.width = "50%"; });
  await page.locator("#wordmark-scene").evaluate(section => {
    const title = document.createElement("h2");
    title.style.cssText = "position:absolute;inset:8px 0 auto;overflow:hidden;text-align:center;white-space:nowrap;color:white;font:900 80px/1 monospace";
    title.textContent = "ННННННННННННННННННННННННННННННННННН";
    section.append(title);
  });
  for (const top of [0, 17, 47]) {
    if (top === 47) {
      await page.locator("#wordmark-scene h2").evaluate(title => {
        title.style.cssText = "position:absolute;top:3px;left:50%;width:195px;margin-left:-97.5px;color:white;font:900 36px/1 monospace";
        const link = document.createElement("a");
        link.textContent = "ННН ННН ННН ННН ННН ННН ННН ННН";
        title.replaceChildren(link);
      });
    }
    await page.evaluate(top => scrollTo({ top, behavior: "instant" }), top);
    const text = page.locator(top === 47 ? "#wordmark-scene h2 a" : "#wordmark-scene h2");
    await expect(text).toHaveAttribute("data-wordmark-paint", "text");
    const displayed = await sample();
    // Read the original page glyphs at precisely the same location.
    const unpaint = await page.addStyleTag({ content: ".header {opacity:0!important;transition:none!important} [data-wordmark-paint] {transition:none!important;background-image:none!important;background-clip:border-box!important;-webkit-text-fill-color:currentColor!important}" });
    await expect(page.getByRole("banner")).toHaveCSS("opacity", "0");
    const backdrop = await sample();
    await unpaint.evaluate(style => style.remove());
    const { width, height, channels } = reference.info;
    const totals = { photo: 0, surface: 0, text: 0 };
    const matches = { ...totals };
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const i = (y * width + x) * channels;
        // Two opposite backgrounds distinguish a fully open letter from its anti-aliased rim.
        if (reference.data.readUIntBE(i, 3) !== solid || lightReference.data.readUIntBE(i, 3) !== (0xffffff ^ solid)) continue;
        if (Math.abs(x - width / 2) < 4) continue;
        const raw = backdrop.data.readUIntBE(i, 3);
        const observed = displayed.data.readUIntBE(i, 3);
        if (raw !== solid && raw !== 0xffffff) continue;
        if ([i - channels, i + channels, i - width * channels, i + width * channels]
          .some(adjacent => backdrop.data.readUIntBE(adjacent, 3) !== raw)) continue;
        const source = raw === 0xffffff ? "text" : x < width / 2 ? "photo" : "surface";
        totals[source]++;
        const expected = source === "photo" ? solid : 0xffffff ^ raw;
        if (Math.abs((observed >> 16) - (expected >> 16)) <= 3 &&
            Math.abs((observed >> 8 & 255) - (expected >> 8 & 255)) <= 3 &&
            Math.abs((observed & 255) - (expected & 255)) <= 3) matches[source]++;
      }
    }
    for (const source of Object.keys(totals)) {
      expect(totals[source], source).toBeGreaterThan(5);
      expect(matches[source] / totals[source], JSON.stringify({ top, source, totals, matches })).toBeGreaterThan(.9);
    }
  }
});
