import { expect, test } from "@playwright/test";

const embed = "https://vkvideo.ru/video_ext.php?oid=-100000000&id=1000&js_api=1";

test("VK reviews stop at the end before and after hydration and can replay the same clip", async ({ page }) => {
  let release;
  const hydration = new Promise(resolve => { release = resolve; });
  await page.route("**/_next/static/chunks/**", async route => { await hydration; await route.continue().catch(() => {}); });
  await page.route(embed, route => route.fulfill({ contentType: "text/html", body: `
    <button disabled>Final timestamp</button><button disabled>Ended</button><button disabled>Next clip</button>
    <script>
      const buttons = document.querySelectorAll("button");
      addEventListener("message", e => {
        if (e.source !== parent || e.data?.method !== "init") return;
        parent.postMessage({event:"inited",videoId:"-100000000_1000"}, "*");
        parent.postMessage({event:"timeupdate",time:25.7,duration:25.724666}, "*");
        buttons.forEach(b => b.disabled = false);
      });
      const ends = [{event:"timeupdate",time:25.724666,duration:25.724666}, {event:"ended"},
        {event:"inited",videoId:"-51_320"}];
      buttons.forEach((b, i) => b.onclick = () => {
        parent.postMessage(ends[i], "*");
        setTimeout(() => parent.postMessage({event:"nextStarted"}, "*"), 250);
      });
    </script>` }));
  await page.addInitScript(() => {
    window.vkNextStarted = false;
    addEventListener("message", event => { if (event.data?.event === "nextStarted") window.vkNextStarted = true; });
  });
  const review = page.locator(".vessel-video__player");
  const play = review.getByRole("button", { name: "Смотреть видео" });
  try {
    await page.goto("/arenda-catera/moulin-rouge", { waitUntil: "commit" });
    for (const signal of ["Final timestamp", "Ended", "Next clip"]) {
      await play.click();
      await expect(review.locator("iframe")).toHaveAttribute("src", embed);
      await review.frameLocator("iframe").getByRole("button", { name: signal }).click();
      await expect(play).toBeVisible();
      await expect(review.locator("iframe[src]")).toHaveCount(0);
      if (signal === "Final timestamp") {
        release();
        await expect(review.locator("[data-media-boot]")).toHaveCount(0);
      }
    }
    await expect(review.locator("iframe")).toHaveCount(0);
    expect(await page.evaluate(() => window.vkNextStarted)).toBe(false);
  } finally { release(); }
});
