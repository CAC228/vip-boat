import { test } from "node:test";
import assert from "node:assert/strict";
import { languageDestination, languageOfPath, pagePath } from "../src/data/locale.ts";

test("language switch keeps the page when it exists in the target language", () => {
  assert.equal(languageDestination("/arenda-yachty/yalta", "ru", "en"), "/en/arenda-yachty/yalta");
  assert.equal(languageDestination("/en/prodazha-yacht", "en", "zh"), "/zh/prodazha-yacht");
  assert.equal(languageDestination("/zh/sudovladeltsam", "zh", "ru"), "/sudovladeltsam");
  assert.equal(languageDestination("/en", "en", "ru"), "/");
  assert.equal(languageDestination("/", "ru", "zh"), "/zh");
  assert.equal(languageDestination("/news", "ru", "en"), "/en");
  assert.equal(languageDestination("/privacy-policy", "ru", "zh"), "/zh");
});

test("path language and page path", () => {
  assert.equal(languageOfPath("/zh/routes"), "zh");
  assert.equal(languageOfPath("/en"), "en");
  assert.equal(languageOfPath("/english-tea"), "ru");
  assert.equal(pagePath("/en", "en"), "/");
  assert.equal(pagePath("/en/routes", "en"), "/routes");
});
