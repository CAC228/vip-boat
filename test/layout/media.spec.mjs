import { expect, test } from "@playwright/test";

const meridian = "/arenda-yachty/meridian-381";
const moulin = "/arenda-catera/moulin-rouge";
const boatCard = '[data-vessel="meridian-381"] .card__media';
const overview = ".vessel-video__player";
const pier = ".pier-film__player";
const wide = "/media/showcase/meridian-preview.mp4";
const portrait = "/media/showcase/meridian-tour.mp4";
const square = "/layout-fixtures/square.mp4";

const placements = [
  { name: "vessel cover", url: meridian, frame: ".vessel-gallery__cover", source: wide, cover: true },
  { name: "vessel overview", url: meridian, frame: overview, source: portrait },
  { name: "pier review", url: meridian, frame: pier, source: square },
  { name: "home page", url: "/", frame: ".social-videos .external-media", source: square },
  { name: "home fleet cards", url: "/", frame: boatCard, source: wide, carousel: true, boatCard: true },
  { name: "fleet catalog", url: "/arenda-yachty", frame: boatCard, source: wide, carousel: true, boatCard: true },
  { name: "related vessels", url: "/arenda-yachty/kalifornia-62", frame: boatCard, source: wide, carousel: true, boatCard: true },
  { name: "cruise list", url: "/cruises", frame: ".editorial-carousel", source: wide, carousel: true },
  { name: "cruise detail", url: "/cruises/ladoga", frame: ".editorial-carousel", source: wide, carousel: true },
  { name: "catering partner", url: "/catering/partners/vi-group", frame: ".editorial-carousel", source: portrait, carousel: true },
];

async function open(page, url) {
  const response = await page.goto(url);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("link", { name: "Vip Boat", exact: true }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expectPageFits(page);
}

async function expectPageFits(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "horizontal page overflow in CSS pixels").toBeLessThanOrEqual(1);
}

async function expectPlaying(video) {
  await expect.poll(() => video.evaluate(el => el.readyState >= 2 && el.videoWidth > 0 && el.currentTime > 0.08)).toBe(true);
}

async function expectPlayerFits(frame, fit = "contain") {
  await expect(async () => {
    // Measure both boxes in the same frame, including after viewport rotation.
    const sizes = await frame.evaluate(root => {
      const rect = el => el.getBoundingClientRect().toJSON();
      const slot = root.querySelector(".media-carousel__frame") ?? root;
      const player = slot.querySelector("video, iframe");
      const controls = root.querySelector(".media-carousel__controls");
      return {
        outer: rect(root), slot: rect(slot), player: rect(player), controls: controls && rect(controls),
        fit: player.tagName === "VIDEO" ? getComputedStyle(player).objectFit : null,
      };
    });
    const { outer, slot, player, controls } = sizes;
    for (const edge of ["left", "right", "top", "bottom"]) {
      expect(Math.abs(player[edge] - slot[edge]), "player " + edge + " edge").toBeLessThanOrEqual(1);
    }
    expect(player.height).toBeGreaterThan(44);
    expect(player.top).toBeGreaterThanOrEqual(outer.top - 1);
    expect(player.bottom).toBeLessThanOrEqual(outer.bottom + 1);
    expect(sizes.fit).toBe(fit);
    if (controls) {
      expect(controls.top, "carousel buttons overlap the player").toBeGreaterThanOrEqual(player.bottom - 1);
      expect(controls.bottom).toBeLessThanOrEqual(outer.bottom + 1);
    }
  }).toPass({ timeout: 5000 });
}

async function expectSameSize(frame, before) {
  const after = await frame.boundingBox();
  expect(Math.abs(after.height - before.height), "reserved frame height changed").toBeLessThanOrEqual(1);
  expect(Math.abs(after.width - before.width), "reserved frame width changed").toBeLessThanOrEqual(1);
}

for (const placement of placements) {
  test(placement.name + " keeps its bounds during playback", async ({ page, isMobile }) => {
    await open(page, placement.url);
    const frame = page.locator(placement.frame).first();
    const before = await frame.boundingBox();
    const opensDialog = placement.boatCard && isMobile;
    let playerFrame = frame;
    if (opensDialog) {
      await frame.getByRole("button", { name: /^Смотреть видео ·/ }).tap();
      playerFrame = frame.getByRole("dialog").locator(".card-media-dialog__player");
    } else {
      if (placement.carousel) {
        await frame.getByRole("button", { name: "Предыдущий кадр" }).press("Enter");
      }
      const play = placement.cover ? "Включить видео" : "Смотреть видео";
      await frame.getByRole("button", { name: play, exact: true }).click();
    }
    const video = playerFrame.locator("video");
    await expect(video).toHaveAttribute("src", placement.source);
    await expectPlaying(video);
    await expectPlayerFits(playerFrame, placement.cover ? "cover" : "contain");
    await expectSameSize(frame, before);
    await expectPageFits(page);
    if (placement.name === "home page") {
      await page.setViewportSize({ width: 551, height: 800 });
      await expectPlayerFits(frame);
      await expectPageFits(page);
    }

    if (placement.cover) {
      await frame.getByRole("button", { name: "Поставить видео на паузу" }).click();
      await expect(video).toHaveJSProperty("paused", true);
    }
    if (placement.carousel) {
      if (opensDialog) await frame.getByRole("button", { name: "Закрыть" }).tap();
      else await frame.getByRole("button", { name: "Следующий кадр" }).click();
      await expect(video).toHaveCount(0);
      await expectSameSize(frame, before);
    }
  });
}

test("a replacement WebM plays inside the review frame", async ({ page, browserName }) => {
  // The Windows WebKit test shell lacks a working VP8 decoder. Linux CI runs this in both engines.
  test.fixme(process.platform === "win32" && browserName === "webkit", "VP8 decoding unavailable in Windows Playwright WebKit");
  await open(page, "/arenda-yachty/kalifornia-62");
  const frame = page.locator(overview);
  const before = await frame.boundingBox();
  await frame.getByRole("button", { name: "Смотреть видео" }).click();
  const video = frame.locator("video");
  await expect(video).toHaveAttribute("src", "/layout-fixtures/square.webm");
  await expectPlaying(video);
  await expectPlayerFits(frame);
  await expectSameSize(frame, before);
});

test("the playing portrait review leaves the next vessel link clickable after scrolling and resizing", async ({ page }) => {
  await open(page, meridian);
  const frame = page.locator(overview);
  const heading = page.locator(".related-vessels h2");
  const documentTop = () => heading.evaluate(el => el.getBoundingClientRect().top + scrollY);
  const before = await documentTop();
  await frame.getByRole("button", { name: "Смотреть видео" }).click();
  const video = frame.locator("video");
  await expectPlaying(video);
  await video.evaluate(el => { el.currentTime = 12; });
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(12);
  expect(Math.abs((await documentTop()) - before)).toBeLessThanOrEqual(1);
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    const coverOverhang = await page.evaluate(() => {
      const gallery = document.querySelector(".vessel-gallery");
      return gallery.querySelector(".vessel-gallery__cover").getBoundingClientRect().right - gallery.getBoundingClientRect().right;
    });
    expect(coverOverhang, "cover stays inside its gallery during rotation").toBeLessThanOrEqual(1);
    await expectPlayerFits(frame);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expectPageFits(page);
  }
  await heading.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const headingReceivesPointer = await heading.evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(headingReceivesPointer).toBe(true);
  const link = page.locator(".related-vessels .card__body").nth(1);
  const destination = new URL(await link.getAttribute("href"), page.url());
  await link.click();
  await expect(page).toHaveURL(destination.href);
});

const rutube = "https://rutube.ru/play/embed/00000000000000000000000000000000/";
for (const { name, url, selector, embed, carousel } of [
  { name: "VK review", url: moulin, selector: overview, embed: "https://vkvideo.ru/video_ext.php?oid=-100000000&id=1000" },
  { name: "RuTube pier", url: moulin, selector: pier, embed: rutube },
  { name: "RuTube carousel", url: "/catering/partners/eva-catering", selector: ".editorial-carousel", embed: rutube, carousel: true },
]) {
  test(name + " fits after a link replacement", async ({ page }) => {
    // The provider page is external. Exercise the real saved URL, iframe and hit target offline.
    await page.route(url => url.href === embed, route => route.fulfill({
      contentType: "text/html", body: "<button onclick='this.textContent=\"Playing\"'>Play</button>",
    }));
    await open(page, url);
    const frame = page.locator(selector);
    const before = await frame.boundingBox();
    if (carousel) await frame.getByRole("button", { name: "Предыдущий кадр" }).click();
    await frame.getByRole("button", { name: "Смотреть видео" }).click();
    await expect(frame.locator("iframe")).toHaveAttribute("src", embed);
    const button = frame.frameLocator("iframe").getByRole("button");
    await button.click();
    await expect(button).toHaveText("Playing");
    await expectPlayerFits(frame, null);
    await expectSameSize(frame, before);
    await expectPageFits(page);
    if (carousel) {
      await page.evaluate(() => {
        const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = async function () {
          await decode.call(this);
          if (this.closest(".media-carousel__frame[data-pending]"))
            await new Promise(resolve => { window.finishPhotoAfterVideo = resolve; });
        };
      });
      await frame.getByRole("button", { name: "Следующий кадр" }).click();
      await page.waitForFunction(() => typeof window.finishPhotoAfterVideo === "function");
      await expect(frame.locator("iframe")).toHaveCount(0);
      await page.evaluate(() => window.finishPhotoAfterVideo());
      await expect(frame.locator(".carousel-position > span").first()).toHaveText(/^1 \//);
    }
  });
}

test("loading, failure and retry preserve the review frame", async ({ page }) => {
  await open(page, meridian);
  const frame = page.locator(overview);
  const before = await frame.boundingBox();
  // A decoder can fail after the play gesture. Reject only the first attempt so retry uses the real file.
  await page.evaluate(() => {
    const original = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!this.closest(".vessel-video__player")) return original.call(this);
      HTMLMediaElement.prototype.play = original;
      return new Promise((_, reject) => this.addEventListener("audit-decoder-error", () => {
        reject(new DOMException("Test decoder failure", "NotSupportedError"));
      }, { once: true }));
    };
  });
  await frame.getByRole("button", { name: "Смотреть видео" }).click();
  await expect(frame.getByRole("status")).toBeVisible();
  await expectSameSize(frame, before);
  await frame.locator("video").dispatchEvent("audit-decoder-error");
  await expect(frame.getByRole("alert")).toBeVisible();
  await expectSameSize(frame, before);
  await frame.getByRole("button", { name: "Повторить" }).click();
  await expectPlaying(frame.locator("video"));
  await expectPlayerFits(frame);
  await expectSameSize(frame, before);
});

test("the vessel gallery, tour and estimate fit the viewport and can be closed", async ({ page }) => {
  await page.route("https://3dmytour.ru/**", route => route.fulfill({ contentType: "text/html", body: "<title>Tour</title>" }));
  await open(page, meridian);
  for (const [trigger, selector] of [
    [".vessel-gallery__all", ".vessel-lightbox"],
    [".vessel-gallery__tour", ".vessel-tour"],
    ["button[aria-controls='estimate-drawer']", ".estimate-drawer"],
  ]) {
    await page.locator(trigger).click();
    const dialog = page.locator(selector + "[open]");
    await expect(dialog).toBeVisible();
    const { x, y, width, height } = await dialog.boundingBox();
    const viewport = page.viewportSize();
    expect(x).toBeGreaterThanOrEqual(-1);
    expect(y).toBeGreaterThanOrEqual(-1);
    expect(x + width).toBeLessThanOrEqual(viewport.width + 1);
    expect(y + height).toBeLessThanOrEqual(viewport.height + 1);
    await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expectPageFits(page);
  }
});

test("touch drags keep a playing video selected and still advance photos", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Touch gesture");
  await open(page, "/catering/partners/vi-group");
  const carousel = page.locator(".editorial-carousel");
  await carousel.getByRole("button", { name: "Предыдущий кадр" }).click();
  await carousel.getByRole("button", { name: "Смотреть видео" }).click();
  const video = carousel.locator("video");
  await expectPlaying(video);
  async function swipeLeft(target) {
    await target.evaluate(el => {
      for (const [type, x] of [["touchstart", 120], ["touchend", 40]]) {
        const event = new Event(type, { bubbles: true });
        const point = { clientX: x, clientY: 70 };
        Object.assign(event, { touches: type === "touchstart" ? [point] : [], changedTouches: [point] });
        el.dispatchEvent(event);
      }
    });
  }
  await swipeLeft(video);
  await expect(video).toBeVisible();
  await carousel.getByRole("button", { name: "Следующий кадр" }).click();
  await expect(video).toHaveCount(0);
  const position = carousel.locator(".carousel-position");
  await expect(position).toHaveText(/^1 \/ /);
  await swipeLeft(carousel.locator(".media-carousel__frame img").first());
  await expect(position).toHaveText(/^2 \/ /);
});
