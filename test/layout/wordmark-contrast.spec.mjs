import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.use({ deviceScaleFactor: 2 });

test("the footer keeps the wordmark legible during compositor scrolling without a strip outside the plate", async ({ page }, info) => {
  await page.addInitScript(() => {
    window.addEventListener("scroll", event => {
      if (window.holdWordmarkScroll) event.stopImmediatePropagation();
    }, { capture: true, passive: true });
  });
  await page.goto("/arenda-yachty", { waitUntil: "networkidle" });
  const logo = page.locator(".header-logo");
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  const plate = await logo.boundingBox();
  // Give short desktop footers enough scroll range to pass under the fixed header.
  await page.addStyleTag({ content: "body::after{content:'';display:block;height:100vh;flex:none}" });
  await page.locator(".footer__phone").evaluate((phone, top) =>
    scrollTo({ top: scrollY + phone.getBoundingClientRect().top - top, behavior: "instant" }), plate.y);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(logo).toHaveAttribute("data-footer-contrast", "");
  // Touch scrolling can move the page before the main thread gets its next frame.
  await page.evaluate(() => { window.holdWordmarkScroll = true; });
  const crop = { x: Math.ceil(plate.x + 5), y: 0, width: Math.floor(plate.width - 10), height: Math.ceil(plate.y + plate.height + 80) };
  const captured = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const full = await page.screenshot({ scale: "css" });
    return sharp(full).extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height }).removeAlpha().raw().toBuffer();
  };
  const frames = [];
  for (const delta of [-55, 96]) {
    await page.evaluate(dy => scrollBy({ top: dy, behavior: "instant" }), delta);
    const actual = await captured();
    frames.push({ actual, top: await page.evaluate(() => scrollY) });
    const ink = [];
    for (let x = 0; x < crop.width; x++) {
      for (let y = Math.floor(plate.y + plate.height * .25); y < plate.y + plate.height * .75; y++) {
        const i = (crop.width * y + x) * 3;
        if (Math.max(...actual.subarray(i, i + 3)) < 145) ink.push(x);
      }
    }
    expect(ink.length, "visible letter strokes").toBeGreaterThan(crop.width * .6);
    expect(Math.max(...ink) - Math.min(...ink), "letters span the plate").toBeGreaterThan(crop.width * .6);
  }
  await info.attach("footer-scroll", { body: await page.screenshot({ scale: "css" }), contentType: "image/png" });
  await expect(page.locator("[data-wordmark-paint]")).toHaveCount(0);
  await page.addStyleTag({ content: ".header-logo{visibility:hidden} [data-wordmark-paint]{background-image:none!important;-webkit-text-fill-color:currentColor!important}" });
  for (const { top, actual } of frames) {
    await page.evaluate(top => scrollTo({ top, behavior: "instant" }), top);
    const reference = await captured();
    let longestStrip = 0;
    for (let y = 0; y < crop.height; y++) {
      if (y >= plate.y - 1 && y <= plate.y + plate.height + 1) continue;
      let run = 0;
      for (let x = 0; x < crop.width; x++) {
        const i = (crop.width * y + x) * 3;
        const changed = [0, 1, 2].some(channel => Math.abs(actual[i + channel] - reference[i + channel]) > 16);
        run = changed ? run + 1 : 0;
        longestStrip = Math.max(longestStrip, run);
      }
    }
    // Text antialiasing can differ around individual strokes. A leaked brush spans the plate.
    expect(longestStrip, "no visible strip above or below the logo").toBeLessThan(crop.width / 8);
  }
});

test("overlapping text changes color when the browser only supports legacy RGB colors", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args) => {
      if (args.some(arg => arg.includes("rgb(from"))) return false;
      return supports(...args);
    };
  });
  await page.goto("/", { waitUntil: "networkidle" });
  const title = page.locator(".hero__title span").last();
  await title.evaluate(el => scrollTo({ top: scrollY + el.getBoundingClientRect().top - 18, behavior: "instant" }));
  await expect(title).toHaveAttribute("data-wordmark-paint", "text");
  await expect.poll(() => title.evaluate(el => getComputedStyle(el).backgroundImage))
    .toMatch(/linear-gradient\(rgb\(0, 0, 0\)/);
});

test("the logo inverts only overlapping type and dark UI, including where both cross a photograph", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const logo = page.getByRole("banner").getByRole("link", { name: "Vip Boat", exact: true });
  // Wait for the header to hydrate before inserting a scene into the page.
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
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
        if (source === "surface") {
          const r = observed >> 16, g = (observed >> 8) & 255, b = observed & 255;
          // A dark teal surface becomes warm ink with at least 4.5:1 contrast on white.
          if (r > g && g > b && b > (solid & 255) && r <= 118) matches.surface++;
          continue;
        }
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
