import { expect, test } from "@playwright/test";
import { changeFrame, swipeFrame } from "./carousel.mjs";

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
  { name: "cruise detail", url: "/cruises/ladoga", frame: "#cruise-video .vessel-video__player", source: wide },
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
      if (placement.carousel) await changeFrame(frame, isMobile, -1);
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
      const original = page.viewportSize();
      for (const viewport of [{ width: 551, height: 800 }, original]) {
        await page.setViewportSize(viewport);
        await page.waitForFunction(width => matchMedia("(width: " + width + "px)").matches, viewport.width);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expectPlayerFits(frame);
        await expectPageFits(page);
        const logo = await page.locator(".header-logo").evaluate(el => {
          const glyph = el.querySelector("#vip-boat-glyphs");
          return {
            glyph: getComputedStyle(glyph).fontSize, label: getComputedStyle(el).fontSize,
            textWidth: glyph.getComputedTextLength(), available: el.clientWidth,
          };
        });
        expect(logo.glyph).toBe(logo.label);
        expect(logo.textWidth).toBeLessThanOrEqual(logo.available);
      }
    }

    if (placement.cover) {
      await frame.getByRole("button", { name: "Поставить видео на паузу" }).click();
      await expect(video).toHaveJSProperty("paused", true);
    }
    if (placement.carousel) {
      if (opensDialog) await frame.getByRole("button", { name: "Закрыть" }).tap();
      else await changeFrame(frame, isMobile);
      await expect(video).toHaveCount(0);
      await expectSameSize(frame, before);
    }
  });
}

test("compact review controls leave room for touch, seek and survive rotation", async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, meridian);
  const frame = page.locator(overview);
  const video = frame.locator("video");
  const bar = frame.locator(".video-controls");
  const seek = bar.getByRole("slider", { name: "Перемотка" });
  const activate = (item, options) => hasTouch ? item.tap(options) : item.click(options);
  await activate(frame.getByRole("button", { name: "Смотреть видео" }));
  await expectPlaying(video);
  await activate(bar.getByRole("button", { name: "Пауза" }));
  await expect(video).toHaveJSProperty("paused", true);
  const expand = await video.evaluate(el => document.fullscreenEnabled || Boolean(el.webkitSupportsFullscreen && el.webkitEnterFullscreen));
  const gear = bar.getByRole("button", { name: "Настройки видео" });
  for (const width of [300, 320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(video).toHaveJSProperty("controls", false);
    const compactSound = expand && width < 320;
    const mute = bar.getByRole("button", { name: "Выключить звук" });
    const box = await video.boundingBox();
    const controls = await bar.boundingBox();
    expect(controls.x - box.x).toBeCloseTo(8, 0);
    expect(box.x + box.width - controls.x - controls.width).toBeCloseTo(8, 0);
    await expect(mute).toHaveCount(compactSound ? 0 : 1);
    await expect(bar.getByRole("button", { name: "На весь экран" })).toHaveCount(expand ? 1 : 0);
    const targets = await bar.locator("button, input, a").evaluateAll(items => items.map(el => el.getBoundingClientRect().toJSON()));
    expect(targets).toHaveLength(3 + Number(expand) + Number(!compactSound));
    expect(await bar.locator(".video-controls__seek span").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    let right = box.x;
    for (const target of targets) {
      expect(target.left - right).toBeGreaterThanOrEqual(4);
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect(target.bottom).toBeLessThanOrEqual(box.y + box.height - 6);
      right = target.right;
    }
    expect(box.x + box.width - right).toBeGreaterThanOrEqual(8);
    if (compactSound) await activate(gear);
    const soundControls = compactSound ? frame.getByRole("group", { name: "Настройки видео" }) : bar;
    await activate(soundControls.getByRole("button", { name: "Выключить звук" }));
    await expect(video).toHaveJSProperty("muted", true);
    await activate(soundControls.getByRole("button", { name: "Включить звук" }));
    await expect(video).toHaveJSProperty("muted", false);
    if (compactSound) {
      await activate(gear);
      await expect(soundControls).toBeHidden();
    }
  }
  const track = await seek.boundingBox();
  await activate(seek, { position: { x: track.width * .6, y: track.height * .65 } });
  const duration = await video.evaluate(el => el.duration);
  await expect.poll(() => video.evaluate(el => el.currentTime)).toBeGreaterThan(duration * .5);
  const at = await video.evaluate(el => el.currentTime);
  await seek.press("ArrowRight");
  await expect.poll(() => video.evaluate(el => el.seeking ? 0 : el.currentTime)).toBeGreaterThan(at);
  await activate(bar.getByRole("button", { name: "Воспроизвести" }));
  await expect.poll(() => video.evaluate(el => el.paused ? 0 : el.currentTime)).toBeGreaterThan(at + 1.3);
  await expect(bar.getByRole("button", { name: "Пауза" })).toHaveCount(1);
  await expect(bar).toHaveCSS("opacity", "0", { timeout: 6500 });
  await activate(video);
  await expect(bar).toHaveCSS("opacity", "1");

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(video).toHaveJSProperty("controls", true);
  await expect(bar).toHaveCount(0);
  await expect.poll(() => video.evaluate(el => el.paused ? 0 : el.currentTime)).toBeGreaterThan(at);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(video).toHaveJSProperty("controls", false);
  await expectPlayerFits(frame);
});

test("the gear changes playback speed inside the compact vessel review", async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, meridian);
  const frame = page.locator(overview);
  const video = frame.locator("video");
  const gear = frame.getByRole("button", { name: "Настройки видео" });
  const panel = frame.getByRole("group", { name: "Настройки видео" });
  const speed = panel.getByRole("combobox", { name: "Скорость" });
  const activate = item => hasTouch ? item.tap() : item.click();
  await activate(frame.getByRole("button", { name: "Смотреть видео" }));
  await expectPlaying(video);
  const pages = page.context().pages().length;
  await activate(gear);
  await expect(gear).toHaveAttribute("aria-expanded", "true");
  await expect(speed).toHaveValue("1");
  const playerBox = await video.boundingBox();
  const menuBox = await panel.boundingBox();
  const buttonBox = await gear.boundingBox();
  expect(menuBox.y).toBeGreaterThanOrEqual(playerBox.y);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(buttonBox.y);
  expect(menuBox.x).toBeGreaterThanOrEqual(playerBox.x);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(playerBox.x + playerBox.width);
  await speed.selectOption("1.5");
  await expect(video).toHaveJSProperty("playbackRate", 1.5);
  const start = await video.evaluate(el => el.currentTime);
  await expect.poll(() => video.evaluate(el => el.paused ? 0 : el.currentTime), { timeout: 9000 }).toBeGreaterThan(start + 6);
  await expect(frame.locator(".video-controls")).toHaveCSS("opacity", "1");
  expect(page.context().pages().length).toBe(pages);
  await speed.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(gear).toBeFocused();
  await gear.press("Enter");
  await expect(speed).toHaveValue("1.5");
  await speed.selectOption("1");
  await expect(video).toHaveJSProperty("playbackRate", 1);
  await activate(frame.getByRole("button", { name: "Пауза" }));
  await expect(panel).toHaveCount(0);
  await expect(video).toHaveJSProperty("paused", true);
});

test("a late restart after a speed change respects Pause and allows explicit replay", async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, meridian);
  const frame = page.locator(overview);
  const video = frame.locator("video");
  const activate = item => hasTouch ? item.tap() : item.click();
  await activate(frame.getByRole("button", { name: "Смотреть видео" }));
  await expectPlaying(video);
  await activate(frame.getByRole("button", { name: "Настройки видео" }));
  await video.evaluate(el => {
    el.addEventListener("pause", () => {
      el.addEventListener("play", () => { el.dataset.restarted = "true"; }, { once: true });
      void el.play().catch(() => {});
    }, { once: true });
  });
  await frame.getByRole("combobox", { name: "Скорость" }).selectOption("1.5");
  await activate(frame.getByRole("button", { name: "Пауза" }));
  await expect(video).toHaveAttribute("data-restarted", "true");
  await expect(video).toHaveJSProperty("paused", true);
  const at = await video.evaluate(el => el.currentTime);
  await activate(frame.getByRole("button", { name: "Воспроизвести" }));
  await expect.poll(() => video.evaluate(el => el.paused ? 0 : el.currentTime)).toBeGreaterThan(at + 0.2);
});

test("compact reviews can open in the system player", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, meridian);
  const frame = page.locator(overview);
  await frame.getByRole("button", { name: "Смотреть видео" }).click();
  const video = frame.locator("video");
  await expectPlaying(video);
  const canExpand = await video.evaluate(el => document.fullscreenEnabled || Boolean(el.webkitSupportsFullscreen && el.webkitEnterFullscreen));
  if (!canExpand) await frame.getByRole("button", { name: "Настройки видео" }).click();
  if (canExpand) {
    await frame.getByRole("button", { name: "На весь экран" }).click();
    await expect.poll(() => video.evaluate(el => document.fullscreenElement === el || Boolean(el.webkitDisplayingFullscreen))).toBe(true);
    await expect(video).toHaveJSProperty("controls", true);
    await video.evaluate(el => document.fullscreenElement ? document.exitFullscreen() : el.webkitExitFullscreen());
    await expect(video).toHaveJSProperty("controls", false);
  } else {
    const link = frame.getByRole("link", { name: "Открыть видео отдельно" });
    await video.evaluate(el => { el.currentTime = 8; });
    await expect(link).toHaveAttribute("href", /#t=8$/);
    const [separate] = await Promise.all([page.waitForEvent("popup"), link.click()]);
    await expect(separate).toHaveURL(url => url.pathname === portrait && Number(url.hash.slice(3)) >= 8);
    await expect(video).toHaveJSProperty("paused", true);
  }
});

test("a replacement WebM plays inside the review frame", async ({ page, browserName }) => {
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
  { name: "VK review", url: moulin, selector: overview, embed: "https://vkvideo.ru/video_ext.php?oid=-100000000&id=1000&js_api=1" },
  { name: "RuTube pier", url: moulin, selector: pier, embed: rutube },
  { name: "RuTube carousel", url: "/catering/partners/eva-catering", selector: ".editorial-carousel", embed: rutube, carousel: true },
]) {
  test(name + " fits after a link replacement", async ({ page, isMobile }) => {
    await page.route(url => url.href === embed, route => route.fulfill({
      contentType: "text/html", body: "<button onclick='this.textContent=\"Playing\"'>Play</button>",
    }));
    await open(page, url);
    const frame = page.locator(selector);
    const before = await frame.boundingBox();
    if (carousel) await changeFrame(frame, isMobile, -1);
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
      await changeFrame(frame, isMobile);
      await page.waitForFunction(() => typeof window.finishPhotoAfterVideo === "function");
      await expect(frame.locator("iframe")).toHaveCount(0);
      await page.evaluate(() => window.finishPhotoAfterVideo());
      await expect(frame.locator(".carousel-position > span").first()).toHaveText(/^1 \//);
    }
  });
}

test("loading, failure and retry preserve the review frame and restore contact buttons", async ({ page, isMobile }) => {
  await open(page, meridian);
  const frame = page.locator(overview);
  const before = await frame.boundingBox();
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
  if (isMobile) {
    await frame.evaluate(el => el.scrollIntoView({ block: "end", behavior: "instant" }));
    await expect(page.locator(".visitor-chat-launcher")).toBeHidden();
  }
  await frame.locator("video").dispatchEvent("audit-decoder-error");
  await expect(frame.getByRole("alert")).toBeVisible();
  await expect(page.locator(".visitor-chat-launcher")).toBeVisible();
  await expect(page.locator(".header__contact")).toBeVisible();
  await expectSameSize(frame, before);
  await frame.getByRole("button", { name: "Повторить" }).click();
  await expectPlaying(frame.locator("video"));
  await expectPlayerFits(frame);
  await expectSameSize(frame, before);
});

test("the vessel gallery, tour and estimate fit the viewport and can be closed", async ({ page }) => {
  await page.route("https://3dmytour.ru/**", route => route.fulfill({ contentType: "text/html", body: "<title>Tour</title>" }));
  await open(page, meridian);
  await expect(page.locator(".vessel-gallery__tour")).toHaveCount(0);
  await open(page, "/arenda-yachty/azimut-62");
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
  await changeFrame(carousel, isMobile, -1);
  await carousel.getByRole("button", { name: "Смотреть видео" }).click();
  const video = carousel.locator("video");
  await expectPlaying(video);
  await swipeFrame(video);
  await expect(video).toBeVisible();
  const seek = carousel.getByRole("slider", { name: "Перемотка" });
  if (await seek.count()) {
    await swipeFrame(seek);
    await expect(video).toBeVisible();
    await carousel.getByRole("button", { name: "Настройки видео" }).tap();
    await swipeFrame(carousel.getByRole("group", { name: "Настройки видео" }));
    await expect(video).toBeVisible();
  }
  const strip = carousel.locator(".media-carousel__controls");
  await expect(strip.locator(".carousel-arrow:visible")).toHaveCount(2);
  expect((await strip.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await swipeFrame(strip.locator(".carousel-position"));
  await expect(video).toHaveCount(0);
  const position = carousel.locator(".carousel-position");
  await expect(position).toHaveText(/^1 \/ /);
  await swipeFrame(carousel.locator(".media-carousel__frame img").first());
  await expect(position).toHaveText(/^2 \/ /);
});
