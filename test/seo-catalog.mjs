import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const catalog = JSON.parse(await readFile(new URL("../src/data/imported-catalog.json", import.meta.url), "utf8"));
const paths = new Set(catalog.map(card => "/" + card.section + "/" + card.slug));

export async function verifySeoCatalog({ base, password, call, json, version }) {
  assert.equal(paths.size, catalog.length);
  const resources = new Set(catalog.map(card => card.section.startsWith("arenda-") ? "vessels" : card.section));
  const images = JSON.parse(await readFile(new URL("../src/data/imported-images.json", import.meta.url), "utf8"));
  const menus = JSON.parse(await readFile(new URL("../src/data/imported-documents.json", import.meta.url), "utf8"));
  const fleetOrder = JSON.parse(await readFile(new URL("../src/data/fleet-order.json", import.meta.url), "utf8"));
  for (const resource of resources) {
    const { items } = await json("/api/v1/" + resource + "?limit=200");
    const managed = await json("/api/admin/" + resource + "?limit=200");
    const untouched = new Set(managed.items.filter(row => row.revision === 0).map(row => row.slug));
    const rows = new Map(items.map(item => [item.slug, item]));
    if (resource === "vessels") {
      for (const [section, slugs] of Object.entries(fleetOrder)) {
        const found = items.filter(row => row.section === section && slugs.includes(row.slug)).map(row => row.slug);
        assert.deepEqual(found, slugs, section + " public catalog order");
      }
    }
    for (const card of catalog.filter(c => resource === "vessels" ? c.section.startsWith("arenda-") : c.section === resource)) {
      const row = rows.get(card.slug);
      assert.ok(row, card.sourcePath);
      const available = card.images.filter(url => images[url]);
      assert.ok(available.length && card.images.every(url => Object.hasOwn(images, url)), card.sourcePath);
      if (untouched.has(row.slug)) {
        const photos = row.images ?? row.placePhotos ?? row.photos ?? [];
        assert.equal(photos[0], images[available[0]], card.sourcePath + " cover");
        if (resource === "vessels") {
          for (const photo of new Set(available.map(url => images[url]))) assert.ok(photos.includes(photo), card.sourcePath + " missing photo " + photo);
          assert.equal(new Set(photos).size, photos.length, card.sourcePath + " duplicate photo");
        }
        if (resource !== "vessels") {
          assert.equal(row.capacity, card.capacity);
          assert.equal(row.priceOld, card.priceOld);
        } else assert.equal(row.catalogRating ?? null, card.catalogRating ?? null);
        assert.deepEqual(row.guestReviews ?? [], card.guestReviews ?? []);
        for (const material of card.materials ?? []) {
          const href = menus[material.href] || material.href || undefined;
          assert.ok(row.materials.some(m => m.title === material.title && m.href === href), card.sourcePath + " material");
        }
      }
      // A manager may have replaced the photographs or commercial terms of an existing card.
      if (row.slug === "princess-58") {
        assert.equal(row.price, card.price);
        assert.equal(row.capacity, card.capacity);
        assert.equal(row.bodyRu, card.body);
        assert.equal(row.faqRu, card.faqRu);
        assert.deepEqual(row.pier, card.pier);
        assert.deepEqual(row.specifications, card.attributes);
        for (const url of available) assert.ok(row.images.includes(images[url]));
      }
    }
  }

  const siteMap = async () => (await call("/sitemap.xml")).text();
  const loc = path => "<loc>" + base + path + "</loc>";
  const source = catalog.find(c => c.slug === "princess-58");
  const path = "/" + source.section + "/" + source.slug;
  const endpoint = "/api/admin/seo?path=" + encodeURIComponent(path);
  const config = await json(endpoint);
  assert.equal(config.title, source.seo.title);
  assert.equal((await fetch(base + endpoint)).status, 401);
  assert.equal((await call("/api/v1/seo")).status, 404);
  assert.equal((await call("/api/admin/seo?path=/absent")).status, 404);
  assert.equal((await call(endpoint, "PATCH", { title: "Заголовок" })).status, 428);
  // Editorial updates in the other integration cases can unpublish content. Use a fresh yacht as the probe.
  assert.ok((await siteMap()).includes(loc(path)));

  const browser = await chromium.launch();
  try {
    const admin = await browser.newPage({ httpCredentials: { username: "admin", password }, viewport: { width: 390, height: 844 } });
    const visitor = await browser.newPage({ javaScriptEnabled: false });
    async function read(address) {
      const response = await visitor.goto(base + address);
      assert.equal(response.status(), 200, address);
      return visitor.evaluate(() => ({
        title: document.title, heading: document.querySelector("h1")?.textContent,
        description: document.head.querySelector('meta[name="description"]')?.content,
        robots: document.head.querySelector('meta[name="robots"]')?.content,
        og: document.head.querySelector('meta[property="og:title"]')?.content,
        canonical: document.head.querySelector('link[rel="canonical"]')?.href,
        ruAlternate: document.head.querySelector('link[hreflang="ru"]')?.href,
        schema: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent),
      }));
    }
    const before = await read(path);
    assert.equal(before.title, source.seo.title);
    assert.equal(before.heading, source.name);
    const rental = before.schema["@graph"].find(node => Array.isArray(node["@type"]) && node["@type"].includes("Service"));
    assert.equal(rental.brand.name, "Princess");
    assert.equal(rental.offers.price, source.price);
    assert.equal(rental.url, base + path);
    const en = await read("/en" + path);
    const zh = await read("/zh" + path);
    for (const [prefix, localized, expectedName] of [["/en", en, "Princess 58 yacht"], ["/zh", zh, "Princess 58 游艇"]]) {
      assert.equal(localized.heading, expectedName);
      assert.equal(localized.title, expectedName);
      assert.ok(localized.description.includes("Princess 58") && localized.description.includes(String(source.capacity)));
      const peer = await read(prefix + "/arenda-yachty/azimut-62");
      assert.notEqual(peer.description, localized.description);
      const partner = await read(prefix + "/catering/partners/vi-group");
      assert.equal(await visitor.locator("main article").getByText(partner.description, { exact: true }).count(), 1);
    }
    const category = "/" + source.section;
    const second = category + "?page=2";
    const secondApi = "/api/admin/seo?path=" + encodeURIComponent(second);
    const numbered = await read(second);
    assert.equal(numbered.heading, (await read(category)).heading + " · Страница 2");
    assert.equal(numbered.title, numbered.heading);
    assert.equal(numbered.canonical, base + second);
    assert.equal(numbered.schema["@graph"][0].url, base + second);
    const secondEn = await read("/en" + second);
    assert.equal(secondEn.ruAlternate, base + second);
    assert.match(secondEn.heading, /Page 2$/);
    assert.equal((await read(second + "&utm_source=ref&columns=4")).canonical, base + second);
    assert.equal((await read(second + "&sort=price-asc")).canonical, base + category);
    assert.equal((await read(second + "&guests=10")).canonical, base + category);
    const numberedConfig = await json(secondApi);
    assert.equal((await call("/api/admin/seo?path=" + encodeURIComponent(category + "?page=999"))).status, 404);
    await json(secondApi, "PATCH", { title: "Яхты · вторая страница", indexing: "noindex" }, version(numberedConfig.revision));
    const hiddenPage = await read(second);
    assert.equal(hiddenPage.title, "Яхты · вторая страница");
    assert.equal(hiddenPage.heading, numbered.heading);
    assert.match(hiddenPage.robots, /noindex/);
    assert.equal((await read("/en" + second)).title, secondEn.title);
    const limitedMap = await siteMap();
    assert.ok(!limitedMap.includes(loc(second)));
    for (const address of [category, category + "?page=3", "/en" + second]) assert.ok(limitedMap.includes(loc(address)));
    await json(secondApi, "PATCH", { title: "", indexing: "default" }, version((await json(secondApi)).revision));
    assert.ok((await siteMap()).includes(loc(second)));
    await admin.goto(base + "/admin?section=seo");
    await admin.getByLabel("Название или адрес").fill(source.slug);
    await admin.getByLabel("Язык").selectOption("ru");
    await admin.getByRole("button", { name: "Найти" }).click();
    await admin.locator(".seo-list a").click();
    const custom = { "@type": "Service", name: source.name, description: "Группа < 12 гостей" };
    const customTitle = "Princess 58 в Петербурге";
    const customDescription = "Аренда Princess 58 с капитаном";
    await admin.getByLabel("SEO-заголовок (title)").fill(customTitle);
    await admin.getByLabel("SEO-описание (description)").fill(customDescription);
    await admin.getByLabel("Индексация страницы").selectOption("noindex");
    await admin.getByLabel("Переход по ссылкам").selectOption("nofollow");
    await admin.getByLabel("JSON-LD", { exact: true }).fill("{");
    await admin.getByRole("button", { name: "Сохранить", exact: true }).click();
    assert.match(await admin.getByRole("alert").textContent(), /синтаксис JSON-LD/);
    assert.equal((await json(endpoint)).revision, config.revision);
    await admin.getByLabel("JSON-LD", { exact: true }).fill(JSON.stringify(custom));
    await admin.getByRole("button", { name: "Сохранить", exact: true }).click();
    assert.match(await admin.getByRole("status").textContent(), /сохранены/);
    const edited = await read(path);
    assert.equal(edited.title, customTitle);
    assert.equal(edited.og, customTitle);
    assert.equal(edited.description, customDescription);
    assert.equal(edited.heading, source.name);
    assert.match(edited.robots, /noindex/);
    assert.match(edited.robots, /nofollow/);
    assert.equal(edited.schema.description, custom.description);
    assert.ok(!(await siteMap()).includes(loc(path)));
    const english = await read("/en" + path);
    assert.equal(english.title, en.title);
    assert.equal(english.description, en.description);
    assert.equal(english.ruAlternate, undefined);
    const current = await json(endpoint);
    assert.equal((await call(endpoint, "PATCH", { title: "Конфликт" }, version(config.revision))).status, 409);
    assert.equal((await call(endpoint, "PATCH", { schema: {} }, version(current.revision))).status, 422);
    assert.equal((await call(endpoint, "PATCH", { canonical: "//" }, version(current.revision))).status, 422);
    const resetTitle = await json(endpoint, "PATCH", { title: "", canonical: "/arenda-yachty", indexing: "index", following: "follow" }, version(current.revision));
    const partial = await read(path);
    assert.equal(partial.title, source.name);
    assert.equal(partial.description, customDescription);
    assert.equal(partial.canonical, base + "/arenda-yachty");
    assert.ok(!(await siteMap()).includes(loc(path)));
    await json(endpoint, "PATCH", { description: "", schema: null, canonical: "" }, version(resetTitle.revision));
    const reset = await read(path);
    assert.equal(reset.description, source.description);
    assert.equal(reset.title, source.name);
    assert.ok(reset.schema["@graph"].some(node => node["@type"]?.includes("Service")));
    assert.ok((await siteMap()).includes(loc(path)));
    assert.equal((await read("/en" + path)).ruAlternate, base + path);
    const vesselApi = "/api/admin/vessels/" + source.slug;
    const vessel = await json(vesselApi);
    const updated = await json(vesselApi, "PATCH", { name: "Princess 58", description: "Прогулка по Неве на яхте с капитаном.", price: vessel.price - 100, capacity: 9 }, version(vessel.revision));
    const renamed = await read(path);
    assert.equal(renamed.title, updated.name);
    assert.equal(renamed.description, updated.description);
    const updatedSchema = renamed.schema["@graph"].find(node => node["@type"]?.includes("Product"));
    assert.equal(updatedSchema.offers.price, updated.price);
    assert.equal(updatedSchema.additionalProperty.find(p => p.name === "Вместимость").value, String(updated.capacity));
    const archived = await json(vesselApi, "PATCH", { name: vessel.name, description: vessel.description, published: false }, version(updated.revision));
    assert.equal((await call(path)).status, 404);
    assert.ok(!(await siteMap()).includes(loc(path)));
    const draft = await json(endpoint);
    await json(endpoint, "PATCH", { title: customTitle }, version(draft.revision));
    const candidates = await json("/api/admin/seo?q=princess-58&lang=ru");
    assert.equal(candidates.items.find(item => item.address === path)?.draft, true);
    await admin.goto(base + "/admin?section=seo&path=" + encodeURIComponent(path));
    assert.ok((await admin.locator("main").textContent()).includes("Черновик"));
    await json(vesselApi, "PATCH", { published: true }, version(archived.revision));
    assert.equal((await read(path)).title, customTitle);
    assert.ok((await siteMap()).includes(loc(path)));
    for (const address of ["/", "/contacts", "/en", "/zh", "/cruises", "/sudovladeltsam"]) {
      const page = await read(address);
      assert.ok(page.title && page.heading && page.description, address);
      assert.equal(page.canonical, base + address);
    }
  } finally { await browser.close(); }

  const robotPath = "/api/admin/seo/robots";
  const robots = await json(robotPath);
  const rules = "User-agent: *\nDisallow: /admin\nDisallow: /archives/\nSitemap: " + base + "/sitemap.xml";
  const updated = await json(robotPath, "PATCH", { rules }, version(robots.revision));
  assert.equal((await (await call("/robots.txt")).text()).trim(), rules);
  assert.equal((await call(robotPath, "PATCH", {rules:"bad line"}, version(updated.revision))).status, 422);
  await json(robotPath, "PATCH", {rules:""}, version(updated.revision));
  const restored = await (await call("/robots.txt")).text();
  assert.ok(restored.includes("Disallow: /admin") && restored.includes("Disallow: /api/"));
  assert.equal(restored.match(/Sitemap:/g).length, 1);
  console.log("OK · imported catalog, editable page SEO, SSR fallbacks without JavaScript, language isolation, robots and sitemap");
}
