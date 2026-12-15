import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

export async function verifySeoCatalog({ base, password, call, json, version }) {
  const source = { ...await json("/api/v1/vessels/alta"), section: "arenda-teplohoda", slug: "alta" };
  const siteMap = async () => (await call("/sitemap.xml")).text();
  const loc = path => "<loc>" + base + path + "</loc>";
  const path = "/" + source.section + "/" + source.slug;
  const endpoint = "/api/admin/seo?path=" + encodeURIComponent(path);
  const config = await json(endpoint);
  assert.equal((await fetch(base + endpoint)).status, 401);
  assert.equal((await call("/api/v1/seo")).status, 404);
  assert.equal((await call("/api/admin/seo?path=/absent")).status, 404);
  assert.equal((await call(endpoint, "PATCH", { title: "Заголовок" })).status, 428);
  assert.ok((await siteMap()).includes(loc(path)));

  const browser = await chromium.launch();
  try {
    const admin = await browser.newPage({ httpCredentials: { username: "admin", password }, viewport: { width: 390, height: 844 } });
    const visitor = await browser.newPage({ javaScriptEnabled: false, locale: "ru-RU" });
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
    assert.equal(before.heading, source.name);
    const rental = before.schema["@graph"].find(node => [node["@type"]].flat().includes("Service"));
    assert.deepEqual(rental["@type"], ["Product", "Service"]);
    assert.equal(rental.offers.price, source.price);
    assert.equal(rental.url, base + path);
    const en = await read("/en" + path);
    const zh = await read("/zh" + path);
    for (const [prefix, localized] of [["/en", en], ["/zh", zh]]) {
      assert.ok(localized.heading && localized.title);
      assert.equal(localized.description, source[prefix.slice(1)].description);
      const peer = await read(prefix + "/arenda-teplohoda/ameli");
      assert.notEqual(peer.description, localized.description);
      const partner = await read(prefix + "/catering/partners/vi-group");
      assert.equal(await visitor.locator("main article").getByText(partner.description, { exact: true }).count(), 1);
    }
    await admin.goto(base + "/admin?section=seo");
    await admin.getByLabel("Название или адрес").fill(source.slug);
    await admin.getByLabel("Язык").selectOption("ru");
    await admin.getByRole("button", { name: "Найти" }).click();
    await admin.locator(".seo-list a").filter({ hasText: path }).click();
    const custom = { "@type": "Service", name: source.name, description: "Группа < 12 гостей" };
    const customTitle = "Альта в Петербурге";
    const customDescription = "Аренда теплохода Альта с капитаном";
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
    const resetTitle = await json(endpoint, "PATCH", { title: "", canonical: "/arenda-teplohoda", indexing: "index", following: "follow" }, version(current.revision));
    const partial = await read(path);
    assert.equal(partial.title, source.name);
    assert.equal(partial.description, customDescription);
    assert.equal(partial.canonical, base + "/arenda-teplohoda");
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
    const updated = await json(vesselApi, "PATCH", { name: "Теплоход Альта", description: "Прогулка по Неве на яхте с капитаном.", price: vessel.price - 100, capacity: 9 }, version(vessel.revision));
    const renamed = await read(path);
    assert.equal(renamed.title, updated.name);
    assert.equal(renamed.description, updated.description);
    const updatedSchema = renamed.schema["@graph"].find(node => [node["@type"]].flat().includes("Service"));
    assert.equal(updatedSchema.offers.price, updated.price);
    const archived = await json(vesselApi, "PATCH", { name: vessel.name, description: vessel.description, published: false }, version(updated.revision));
    assert.equal((await call(path)).status, 404);
    assert.ok(!(await siteMap()).includes(loc(path)));
    const draft = await json(endpoint);
    await json(endpoint, "PATCH", { title: customTitle }, version(draft.revision));
    const candidates = await json("/api/admin/seo?q=" + source.slug + "&lang=ru");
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
  console.log("OK · editable page SEO, SSR fallbacks without JavaScript, language isolation, robots and sitemap");
}
