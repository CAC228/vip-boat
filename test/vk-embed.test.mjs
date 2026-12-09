import assert from "node:assert/strict";
import test from "node:test";
import { videoSource } from "../src/lib/media-urls.ts";

test("a VK link selects one review, keeps the embed access hash and turns on playback events", () => {
  const share = videoSource("https://vkvideo.ru/video-9_12?list=pl123");
  assert.equal(share.src, "https://vkvideo.ru/video_ext.php?oid=-9&id=12&js_api=1");
  const embed = videoSource("https://vk.com/video_ext.php?oid=-9&id=12&hash=abc&t=4&hd=2&loop=1&playlist=3&js_api=0");
  assert.equal(embed.vkId, "-9_12");
  const url = new URL(embed.src);
  assert.deepEqual(Object.fromEntries(url.searchParams), { oid: "-9", id: "12", hash: "abc", hd: "2", t: "4", js_api: "1" });
  assert.equal(videoSource(embed.src).src, embed.src);
});
