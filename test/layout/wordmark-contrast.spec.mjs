import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.use({ deviceScaleFactor: 2 });

test("the home header keeps the page visible around the white logo plate", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  const logo = header.getByRole("link", { name: "Vip Boat", exact: true });
  const featured = page.locator(".featured");
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.evaluate(() => document.fonts.ready);
  const bar = await header.boundingBox();
  const plate = await logo.evaluate(el => el.getBoundingClientRect().toJSON());
  const clip = { x: 0, y: 0, width: Math.floor(bar.width), height: Math.floor(bar.height) };

  const sampleHeader = async (style) => {
    // В WebKit атрибут шапки меняется раньше, чем отрисуется новый градиент.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // У края на полпикселя WebKit при уменьшении снимка подмешивает цвет фона.
    const png = await page.screenshot({ style, scale: "device", clip });
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const scale = info.width / clip.width;
    const devicePixel = (x, y) => {
      const offset = (y * info.width + x) * 3;
      return [...data.subarray(offset, offset + 3)];
    };
    const pixel = (x, y) => devicePixel(Math.floor(x * scale), Math.floor(y * scale));
    return { pixel, devicePixel, scale, png };
  };
  const { devicePixel, scale, png } = await sampleHeader();
  // Проверяем обе кромки по всей высоте, включая стык белой рамки и SVG.
  for (const edge of ["left", "right"]) {
    let minChannel = 255;
    for (let dx = 1; dx < 3 * scale; dx++) {
      const x = edge === "left" ? Math.ceil(plate.left * scale) + dx : Math.floor(plate.right * scale) - 1 - dx;
      for (let y = Math.ceil(plate.top * scale) + 1; y < Math.floor(plate.bottom * scale) - 1; y++) {
        minChannel = Math.min(minChannel, ...devicePixel(x, y));
      }
    }
    if (minChannel <= 247) await test.info().attach("header", { body: png, contentType: "image/png" });
    expect(minChannel, `clean inner edge of the logo (${edge})`).toBeGreaterThan(247);
  }

  const intro = page.locator(".manifesto");
  await intro.evaluate(section => section.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(header).toHaveAttribute("data-past-hero", "");
  // Край фото над плашкой должен выглядеть так же, как при скрытой шапке.
  const checkBackground = async () => {
    const { pixel } = await sampleHeader();
    const { pixel: pagePixel } = await sampleHeader(".header { opacity: 0 !important }");
    for (const fraction of [0.2, 0.5, 0.8]) {
      const x = plate.x + plate.width * fraction;
      for (const y of [plate.y / 2, plate.y + plate.height + plate.y / 2]) {
        const expected = pagePixel(x, y);
        const difference = pixel(x, y).map((value, i) => Math.abs(value - expected[i]));
        expect(Math.max(...difference), `background at ${x}, ${y}`).toBeLessThan(5);
      }
      expect(pixel(x, plate.y + 3)).toEqual([255, 255, 255]);
    }
  };
  // При переходе по якорю scroll-margin оставляет над секцией белую полосу категорий.
  for (const position of ["anchor", "section top"]) {
    if (position === "section top") {
      await intro.evaluate(section => scrollBy({ top: section.getBoundingClientRect().top, behavior: "instant" }));
      expect(Math.abs((await intro.boundingBox()).y)).toBeLessThan(1);
    }
    await checkBackground();
  }
  const gradient = await header.locator(".header__inner").evaluate(el => getComputedStyle(el, "::before").backgroundImage);
  expect(gradient).toContain("linear-gradient");

  for (const top of [55, 22, 55]) {
    await featured.evaluate((section, y) => scrollBy({
      top: section.getBoundingClientRect().top - y, behavior: "instant",
    }), top);
    await expect(header).toHaveAttribute("data-past-hero", "");
    await checkBackground();
  }
});

test("home navigation resets when scrolling back through the exact hero boundary", async ({ page }) => {
  // При такой высоте край первого экрана попадает на целый пиксель.
  await page.setViewportSize({ width: page.viewportSize().width, height: 920 });
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.locator(".header-logo")).toHaveAttribute("data-cutout-ready", "");
  const hero = page.locator(".hero");
  const barHeight = (await header.boundingBox()).height;
  for (const bottom of [barHeight, 41, 40, 39, 40, 41, 39, barHeight, barHeight + 1]) {
    const actual = await hero.evaluate((section, y) => {
      scrollBy({ top: section.getBoundingClientRect().bottom - y, behavior: "instant" });
      return section.getBoundingClientRect().bottom;
    }, bottom);
    expect(actual).toBeCloseTo(bottom);
    await expect(header).toHaveCSS("color", bottom < 40 ? "rgb(31, 43, 46)" : "rgb(255, 255, 255)");
  }
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(header).toHaveCSS("color", "rgb(255, 255, 255)");
});

for (const scene of ["catalog", "footer"]) test("the " + scene + " keeps the wordmark legible during compositor scrolling without a strip outside the plate", async ({ page }, info) => {
  await page.addInitScript(() => {
    window.addEventListener("scroll", event => {
      if (window.holdWordmarkScroll) event.stopImmediatePropagation();
    }, { capture: true, passive: true });
  });
  await page.goto(scene === "footer" ? "/arenda-yachty/azimut-62" : "/arenda-yachty", { waitUntil: "networkidle" });
  const logo = page.locator(".header-logo");
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  const plate = await logo.boundingBox();
  // Give both ends of the page enough scroll range for an independent compositor scroll.
  await page.addStyleTag({ content: "body::after{content:'';display:block;height:100vh;flex:none}" });
  if (scene === "footer") {
    await expect.poll(() => page.locator(".footer__phone").evaluate(async (phone, top) => {
      scrollTo({ top: scrollY + phone.getBoundingClientRect().top - top, behavior: "instant" });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return Math.abs(phone.getBoundingClientRect().top - top);
    }, plate.y)).toBeLessThan(1);
  } else {
    await page.locator("main").evaluate(main => {
      const section = document.createElement("section");
      section.style.cssText = "height:150vh;background:white";
      main.prepend(section);
      scrollTo({ top: scrollY + section.getBoundingClientRect().top + 140, behavior: "instant" });
    });
  }
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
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
    let white = 0, sampled = 0;
    for (let x = 0; x < crop.width; x++) {
      for (let y = Math.floor(plate.y + plate.height * .25); y < plate.y + plate.height * .75; y++) {
        const i = (crop.width * y + x) * 3;
        const pixel = actual.subarray(i, i + 3);
        sampled++;
        if (Math.min(...pixel) > 245) white++;
        if (Math.max(...pixel) < 145) ink.push(x);
      }
    }
    expect(white / sampled, "white plate between the letters").toBeGreaterThan(.55);
    expect(ink.length, "visible letter strokes").toBeGreaterThan(crop.width * .6);
    expect(Math.max(...ink) - Math.min(...ink), "letters span the plate").toBeGreaterThan(crop.width * .6);
  }
  await info.attach(scene + "-scroll", { body: await page.screenshot({ scale: "css" }), contentType: "image/png" });
  await page.addStyleTag({ content: ".header-logo{visibility:hidden}" });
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

test("the Azimut wordmark keeps its white plate and shows the original photo colours across the footer boundary", async ({ page }) => {
  await page.goto("/arenda-yachty/azimut-62", { waitUntil: "networkidle" });
  const logo = page.getByRole("banner").getByRole("link", { name: "Vip Boat", exact: true });
  await expect(logo).toHaveAttribute("data-cutout-ready", "");
  const colours = [0x1689b2, 0xee6b2a];
  const photo = await sharp(Buffer.from([0x16, 0x89, 0xb2, 0xee, 0x6b, 0x2a]), { raw: { width: 2, height: 1, channels: 3 } }).png().toBuffer();
  await page.evaluate(async src => {
    const makePhoto = () => {
      const img = new Image();
      img.src = src;
      img.style.cssText = "display:block;width:100%;height:220px;object-fit:fill;image-rendering:pixelated";
      return img;
    };
    const footer = document.querySelector("footer.footer");
    footer.style.paddingTop = "0";
    const before = makePhoto(), after = makePhoto();
    document.querySelector("main").append(before);
    footer.prepend(after);
    await Promise.all([before.decode(), after.decode()]);
  }, "data:image/png;base64," + photo.toString("base64"));
  const plate = await logo.boundingBox();
  const footer = page.locator("footer.footer");
  for (const offset of [-80, 12, 80, -20]) {
    await footer.evaluate((el, y) => scrollTo({ top: scrollY + el.getBoundingClientRect().top + y, behavior: "instant" }), offset - plate.y);
    await expect(async () => {
      const { data, info } = await sharp(await logo.screenshot({ scale: "css" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const seen = [0, 0];
      let paper = 0;
      for (let y = 2; y < info.height - 2; y++) {
        for (let x = 2; x < info.width - 2; x++) {
          const pixel = data.readUIntBE((y * info.width + x) * 3, 3);
          const half = x < info.width / 2 ? 0 : 1;
          if (pixel === colours[half]) seen[half]++;
          if (pixel === 0xffffff) paper++;
        }
      }
      for (const count of seen) expect(count, "original photo through each half of the name").toBeGreaterThan(12);
      expect(paper / ((info.width - 4) * (info.height - 4)), "white area outside the lettering").toBeGreaterThan(.75);
    }).toPass({ timeout: 5000 });
  }
});

test("the logo inverts only overlapping type and dark UI, including where both cross a photograph", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args) => !args.some(arg => arg.includes("rgb(from")) && supports(...args);
  });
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
    // Let WebKit settle after the scroll and capture both layers, including on busy workers.
    await expect(async () => {
      // Read the original page glyphs at precisely the same location.
      const unpaint = await page.addStyleTag({ content: ".header {opacity:0!important;transition:none!important}" });
      await expect(page.getByRole("banner")).toHaveCSS("opacity", "0");
      const backdrop = await sample();
      await unpaint.evaluate(style => style.remove());
      await expect(page.getByRole("banner")).toHaveCSS("opacity", "1");
      const displayed = await sample();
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
    }).toPass({ timeout: 5000, intervals: [60, 120] });
  }
});
