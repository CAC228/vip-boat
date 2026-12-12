import test from "node:test";
import assert from "node:assert/strict";
import { descriptionTeaser, isLongDescription } from "../src/lib/editorial-copy.ts";
import { ladogaIntro, ladogaStory } from "./layout/cruise-copy.mjs";

test("a program teaser prefers complete sentences and preserves short descriptions", () => {
  assert.equal(descriptionTeaser(ladogaStory, "ru"), ladogaIntro);
  assert.equal(descriptionTeaser("  Lake Ladoga\n\nby boat  ", "en"), "Lake Ladoga by boat");
  assert.equal(descriptionTeaser("船上有三间客舱。", "zh"), "船上有三间客舱。");
  assert.equal(descriptionTeaser("а".repeat(160), "ru"), "а".repeat(160));
  assert.equal(descriptionTeaser("а".repeat(161), "ru"), "а".repeat(159) + "…");
  assert.equal(descriptionTeaser("湖".repeat(80), "zh"), "湖".repeat(80));
});

test("full pages let long descriptions flow around the media", () => {
  assert.equal(isLongDescription("я".repeat(320), "ru"), false);
  assert.equal(isLongDescription("я".repeat(321), "ru"), true);
  assert.equal(isLongDescription("湖".repeat(161), "zh"), true);
});

test("long descriptions cut at a word or grapheme, with room for an ellipsis", () => {
  assert.equal(descriptionTeaser("sailing ".repeat(30), "en"), "sailing ".repeat(20).trimEnd() + "…");
  assert.equal(descriptionTeaser("я".repeat(158) + "⛵️".repeat(8), "ru"), "я".repeat(158) + "…");
  const zh = descriptionTeaser("游览拉多加湖的宁静海湾".repeat(15), "zh");
  assert.ok(zh.endsWith("…") && zh.length <= 80);
});
