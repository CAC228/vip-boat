import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);

test("sale yacht import downloads pictures, makes responsive webp files and a migration in three languages", async () => {
  const picture = await sharp({ create: { width: 2000, height: 1200, channels: 3, background: "#2a6f7a" } }).jpeg().toBuffer();
  let requests = 0;
  const server = createServer((request, response) => {
    requests++;
    if (request.url.includes("missing")) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": "image/jpeg" }).end(picture);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), "vip-sale-"));
  try {
    const source = JSON.parse(readFileSync("scripts/data/sale-yachts.json", "utf8"));
    source.yachts = source.yachts.slice(0, 2);
    const input = join(dir, "yachts.json");
    writeFileSync(input, JSON.stringify(source).replaceAll("https://nauyachts.com", base));
    const out = join(dir, "migration.sql"), media = join(dir, "media");
    await run(process.execPath, ["scripts/import-sale-yachts.mjs", input, "--out", out, "--media", media]);
    const rows = [...readFileSync(out, "utf8").matchAll(/\('catalog-sales\/([^']+)', \$vipboat\$([\s\S]*?)\$vipboat\$::jsonb, 1\)/g)].map(m => JSON.parse(m[2]));
    assert.deepEqual(rows.map(row => row.slug), ["ahava", "100-sunreef-power"]);
    const [ahava] = rows;
    assert.equal(ahava.href, "/prodazha-yacht/ahava");
    assert.equal(ahava.photos.length, 24);
    assert.equal(ahava.interiorPhotos.length, 17);
    assert.match(ahava.image, /^\/media\/sale\/ahava\/cover-1600x960\.webp$/);
    assert.ok(existsSync(join(media, "ahava", "cover-480.webp")));
    assert.deepEqual(ahava.deckPlans.map(plan => [plan.title, plan.titleEn, plan.titleZh]), [["Флайбридж", "Flybridge", "飞桥"], ["Главная палуба", "Main deck", "主甲板"], ["Нижняя палуба", "Lower deck", "下层甲板"]]);
    assert.equal(ahava.price, "€3 900 000");
    assert.equal(ahava.en.price, "€3,900,000");
    assert.equal(ahava.en.meta, "Princess / 26.2 m / 2020 / Italy");
    assert.equal(ahava.zh.meta, "Princess / 26.2 米 / 2020 / 意大利");
    assert.ok(ahava.specifications.includes("Двигатели — 2 x MAN V12 1900 л.с."));
    assert.ok(ahava.en.specifications.includes("Engines — 2 x MAN V12 1900 hp"));
    assert.ok(ahava.zh.specifications.includes("船体类型 — 半排水型"));
    for (const language of ["en", "zh"]) {
      assert.ok(ahava[language].description.includes("**Princess Y85 AHAVA IV**"));
      assert.doesNotMatch(JSON.stringify(ahava[language]), /[а-яё]/i);
    }
    assert.equal(rows[1].price, "Цена по запросу");
    assert.ok(rows[1].specifications.includes("Статус — Строится на верфи"));
    assert.equal(rows[1].videoLink, "https://www.youtube.com/watch?v=XY9cCMr5WPo");
    const files = readdirSync(join(media, "ahava")).length;
    const before = requests;
    await run(process.execPath, ["scripts/import-sale-yachts.mjs", input, "--out", out, "--media", media]);
    assert.equal(requests, before);
    assert.equal(readdirSync(join(media, "ahava")).length, files);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
