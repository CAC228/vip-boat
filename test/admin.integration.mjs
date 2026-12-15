import { rentalYear } from "./fixtures/rental-dates.mjs";
import assert from "node:assert/strict";
import { verifyCalculatorProfiles } from "./calculator-profiles.mjs";
import { verifySeoCatalog } from "./seo-catalog.mjs";
import { verifyHeroMedia } from "./hero-media.mjs";
import { verifyVesselRates } from "./vessel-rates.mjs";
import { testDatabase } from "./database.mjs";
import { verifyInitialPassword, verifyPasswordRotation } from "./admin-password.mjs";
import { verifyChat } from "./chat.mjs";
import { mockGigaChat } from "./fixtures/mock-gigachat.mjs";
import { verifyFleetAndPhotoControls } from "./fleet-admin.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium, expect, webkit } from "@playwright/test";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "vip-boat-admin-test-"));
const data = join(dir, "private-data");
const database = await testDatabase();
const password = randomUUID();
let initialPassword = "";
const auth = { Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") };
const smtpMessages = [];
const smtp = createServer((socket) => {
  socket.on("error", error => {
    if (error.code !== "ECONNRESET" && error.code !== "EPIPE") throw error;
  });
  socket.setEncoding("utf8");
  socket.write("220 localhost ESMTP\r\n");
  let buffer = "",
    message = null;
  socket.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 2);
      if (message !== null) {
        if (line === ".") {
          smtpMessages.push(message);
          message = null;
          socket.write("250 OK\r\n");
        } else message += line + "\n";
      } else if (line.startsWith("DATA")) {
        message = "";
        socket.write("354 Send\r\n");
      } else if (line.startsWith("QUIT")) socket.end("221 Bye\r\n");
      else socket.write("250 localhost\r\n");
    }
  });
});
smtp.listen(0, "127.0.0.1");
await once(smtp, "listening");
const portFinder = createServer();
portFinder.listen(0, "127.0.0.1");
await once(portFinder, "listening");
const port = portFinder.address().port;
await new Promise((resolve) => portFinder.close(resolve));
const base = "http://127.0.0.1:" + port;
const log = join(dir, "messenger-test.jsonl");
let child,
  errors = "";
let chatProvider;
async function start(channels = "email,telegram,max") {
  child = spawn(process.execPath, ["--require", join(root, "test/fixtures/mock-messengers.cjs"), "server.js"], {
    cwd: dir,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
    env: {
      ...process.env,
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      VIP_BOAT_ADMIN_PASSWORD: initialPassword,
      DATABASE_URL: database.url,
      VIP_BOAT_DATA_DIR: data,
      VIP_BOAT_SITE_URL: base,
      TEST_DELIVERIES: log,
      VIP_BOAT_NOTIFY_CHANNELS: channels,
      VIP_BOAT_SMTP_URL: "smtp://127.0.0.1:" + smtp.address().port,
      VIP_BOAT_MAIL_FROM: "test@example.invalid",
      VIP_BOAT_MAIL_TO: "test@example.invalid",
      VIP_BOAT_TELEGRAM_TOKEN: "local-test",
      VIP_BOAT_TELEGRAM_CHAT_ID: "-101",
      VIP_BOAT_MAX_TOKEN: "local-test",
      VIP_BOAT_MAX_CHAT_ID: "-201",
      VIP_BOAT_CHAT_AI_ENABLED: "",
      GIGACHAT_AUTH_KEY: "",
      ...chatProvider?.env,
    },
  });
  child.stderr.on("data", (b) => (errors = (errors + b).slice(-6000)));
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) break;
    if (
      await fetch(base + "/robots.txt")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await delay(150);
  }
  throw Error("Local server failed to start: " + errors);
}
async function stop() {
  if (child && child.exitCode === null) {
    const closed = once(child, "exit");
    child.kill();
    await closed;
  }
}
const call = (path, method = "GET", body, headers = {}) =>
  fetch(base + path, {
    method,
    headers: {
      ...(path.startsWith("/api/admin/") ? auth : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function json(path, method, body, headers, expected = 200) {
  const r = await call(path, method, body, headers);
  const payload = await r.json();
  assert.equal(r.status, expected, JSON.stringify(payload));
  return payload;
}
async function verifyFleetLookups() {
  const api = "/api/v1/vessels";
  const { items, total } = await json(api + "?limit=200");
  assert.equal(items.length, total);
  assert.equal(new Set(items.map(item => item.slug)).size, total);
  const category = async section => (await json(api + "?limit=200&section=" + section)).items;
  for (const section of new Set(items.map(item => item.section))) {
    assert.deepEqual(await category(section), items.filter(item => item.section === section));
  }
  for (const { seo, ...listed } of items) {
    const single = await json(api + "/" + listed.slug);
    assert.deepEqual(single, listed, listed.slug);
  }
  const key = "/api/admin/vessels/jocore-a";
  const original = await json(key);
  const section = "arenda-catera";
  const moved = await json(key, "PATCH", { section, tags: [] }, version(original.revision));
  const card = await json(api + "/" + original.slug);
  assert.equal(card.href, "/" + section + "/" + original.slug);
  assert.deepEqual(card.images, original.images);
  assert.deepEqual(card.en, original.en);
  assert.deepEqual(card.zh, original.zh);
  assert.ok(!(await category(original.section)).some(item => item.slug === original.slug));
  assert.equal((await category(section)).filter(item => item.slug === original.slug).length, 1);
  assert.equal((await call(original.href)).status, 404);
  assert.equal((await call(card.href)).status, 200);
  await json(key, "PATCH", { section: original.section, tags: original.tags }, version(moved.revision));
  console.log("OK ·", total, "vessel lookups, category order, images and translations after moving a vessel");
}

async function verifyPanelScripts() {
  const hooks = ["data-photo-order", "data-admin-chat", "data-fleet-order", "data-upload", "extra.unit", "rateMode"];
  for (const [section, expected] of [
    ["password", []], ["vessels", []], ["enquiries", []],
    ["chat", ["data-admin-chat"]], ["fleet-order", ["data-fleet-order"]],
    ["media", ["data-upload"]], ["pricing", ["extra.unit", "rateMode"]],
    ["vessels&id=meridian-381", ["data-photo-order", "data-upload", "rateMode"]],
  ]) {
    const response = await call("/admin?section=" + section, "GET", undefined, auth);
    assert.equal(response.status, 200, section);
    const html = await response.text();
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
    assert.deepEqual(hooks.filter(hook => script.includes(hook)), expected, section);
    if (!expected.length) assert.equal(script, "", section);
    const allow = script ? "'sha256-" + createHash("sha256").update(script).digest("base64") + "'" : "'none'";
    assert.ok(response.headers.get("content-security-policy").includes("script-src " + allow + ";"), section);
  }
}

const version = (n) => ({ "If-Match": '"' + n + '"' });
const legacy = {
  slug: "meridian-381",
  tags: ["river"],
  photos: [],
  seo: { title: "Прежнее название для поиска", description: "Сохранённое описание" },
};
const leadId = "1780000000000-legacy";
const serviceLabel = "Видеосъёмка\u00a0с\u00a0квадрокоптера";
const legacyLead = {
  id: leadId,
  createdAt: "2026-06-01T10:00:00Z",
  name: "Тестовый судовладелец",
  contact: "Демо",
  message: "Тестовая запись",
  estimate: JSON.stringify({ extras: [{ label: serviceLabel, price: 8000 }], total: 8000 }),
  consent: ["privacy", "terms", "data"],
};
const privateLead = "/api/admin/enquiries/";
let testId;
try {
  await cp(join(root, ".next/standalone"), dir, { recursive: true });
  await Promise.all([
    cp(join(root, ".next/static"), join(dir, ".next/static"), { recursive: true }),
    cp(join(root, "certs"), join(dir, "certs"), { recursive: true }),
    cp(join(root, "public"), join(dir, "public"), { recursive: true }),
    mkdir(join(data, "vessels"), { recursive: true }),
    mkdir(join(data, "leads"), { recursive: true }),
  ]);
  await database.db.boatRecord.createMany({ data: [
    { key: "vessels/meridian-381", payload: legacy, revision: 1 },
    { key: "leads/" + leadId, payload: legacyLead, revision: 1 },
  ] });
  await start();
  await verifyInitialPassword({base, data, password, database});
  await verifyPanelScripts();
  await verifyFleetLookups();
  for (const path of ["/admin", "/api/admin/vessels", "/api/admin/enquiries", "/api/admin/uploads"]) {
    assert.equal((await fetch(base + path)).status, 401, path);
  }
  assert.equal((await call("/api/v1/enquiries/" + leadId)).status, 404);
  assert.equal(
    (
      await call(
        "/api/admin/site",
        "PATCH",
        { phone: "+7 000 111-11-11" },
        { ...version(0), Origin: "https://other.invalid" },
      )
    ).status,
    403,
  );
  const old = await json(privateLead + leadId);
  assert.equal(old.name, legacyLead.name);
  assert.ok(
    (await (await call("/arenda-yachty/meridian-381")).text()).includes(legacy.seo.title),
    "Cold SSR must read old SEO",
  );
  const meridian = "/api/admin/vessels/meridian-381";
  const first = await json(meridian);
  assert.equal(first.seo, undefined);
  assert.equal((await call(meridian, "PATCH", { seo: { title: "X" } }, version(first.revision))).status, 422);
  assert.equal((await call(meridian, "PATCH", { price: 12000 })).status, 428);
  const contenders = await Promise.all([
    call(meridian, "PATCH", { price: 14500 }, version(first.revision)),
    call(meridian, "PATCH", { price: 14600 }, version(first.revision)),
  ]);
  assert.deepEqual(contenders.map((r) => r.status).sort(), [200, 409]);
  const pub = await json("/api/v1/vessels/meridian-381");
  assert.ok([14500, 14600].includes(pub.price));
  assert.ok(!("revision" in pub) && !("seo" in pub));
  const fields = {
    slug: "demo-boat",
    section: "arenda-catera",
    name: "Тестовый катер",
    capacity: 6,
    price: 7000,
    images: ["hero"],
    published: false,
  };
  const fleet = "/api/admin/vessels";
  let boat = await json(fleet, "POST", fields, {}, 201);
  assert.equal((await call(fleet, "POST", fields)).status, 409);
  assert.equal((await call("/api/v1/vessels/demo-boat")).status, 404);
  boat = await json(fleet + "/demo-boat", "PATCH", { published: true }, version(boat.revision));
  assert.ok((await (await call("/arenda-catera/demo-boat")).text()).includes(fields.name));
  assert.ok((await (await call("/sitemap.xml")).text()).includes("/arenda-catera/demo-boat"));
  await database.db.boatRecord.create({ data: { key: "settings/pricing", payload: { peak: 1.75, decor: 9123 }, revision: 1 } });
  const v = await json("/api/admin/pricing");
  assert.equal(v.peak,1.75);
  assert.equal(v.extras.find(s=>s.id==="decor").price,9123);
  assert.equal((await json("/api/admin/pricing/arenda-catera")).decor,9123);
  await json("/api/admin/pricing", "PATCH", { decor: 12345 }, version(v.revision));
  const selection = { date: `${rentalYear}-01-11`, hour: 12, hours: 2, guests: 4, catering: "none", extras: ["decor"] };
  const quote = { slug: fields.slug, selection };
  const total = await json("/api/v1/estimate", "POST", quote);
  assert.equal(total.total, 26345);
  assert.equal(
    (await call("/api/v1/estimate", "POST", { ...quote, selection: { ...selection, guests: 7 } })).status,
    422,
  );
  const input = {
    name: "Демо гость",
    contact: "demo@example.invalid",
    privacy: true,
    data: true,
    terms: true,
    estimate: { ...quote, total: 1 },
    utm_source: "local",
  };
  const retryHeaders = { "Idempotency-Key": randomUUID() };
  const past = { ...quote, selection: { ...selection, date: "2001-01-01" } };
  const countLeads = () => database.db.boatRecord.count({ where: { key: { startsWith: "leads/" } } });
  const countBefore = await countLeads();
  assert.equal((await call("/api/v1/estimate", "POST", past)).status, 422);
  const invalid = await call("/api/v1/enquiries", "POST", { ...input, estimate: past });
  assert.equal(invalid.status, 422);
  const invalidForm = await fetch(base + "/api/enquiries", { method: "POST", headers: { Accept: "application/json" },
    body: new URLSearchParams({ name: input.name, contact: input.contact, privacy: "1", terms: "1", data: "1", estimate: JSON.stringify(past) }) });
  assert.equal(invalidForm.status, 422);
  assert.equal((await invalidForm.json()).code, "past_date");
  assert.equal(await countLeads(), countBefore);
  testId = (await json("/api/v1/enquiries", "POST", input, retryHeaders, 201)).id;
  assert.equal(
    (await json("/api/v1/enquiries", "POST", input, retryHeaders, 201)).id,
    testId,
  );
  assert.equal(
    (
      await call(
        "/api/v1/enquiries",
        "POST",
        { ...input, name: "Изменено" },
        retryHeaders,
      )
    ).status,
    409,
  );
  assert.equal((await call("/api/v1/enquiries", "POST", { ...input, terms: false })).status, 422);
  let newLead = await json(privateLead + testId);
  assert.equal(JSON.parse(newLead.estimate).total, total.total);
  assert.equal(newLead.campaign.utm_source, "local");
  assert.equal((await json("/api/admin/enquiries?q=" + encodeURIComponent("ДЕМО ГОСТЬ"))).total, 1);
  assert.equal((await json("/api/admin/enquiries?page=1&limit=1")).items.length, 1);
  await json(
    privateLead + testId,
    "PATCH",
    { status: "in_progress", note: "Уточнить время" },
    version(newLead.revision),
  );
  assert.equal((await json("/api/admin/enquiries?status=in_progress")).total, 1);
  console.log(
    "OK · migration, authentication, drafts, conflict protection, server quote and enquiry deduplication",
  );
  for (const group of ["routes", "events", "catering", "cruises", "partners", "sales"]) {
    const name = { ru: "Программа", en: "Programme", zh: "活动" };
    const row =
      group === "partners"
        ? { slug: "new", name: "Демо партнёр", description: "Кейтеринг", photos: ["hero"] }
        : group === "sales"
          ? { slug: "new", name: "Демо продажа", meta: "12 м", price: "100 ₽", image: "hero", href: "/contacts" }
          : { slug: "new", name, description: name, image: "hero" };
    const a = await json("/api/admin/" + group, "POST", row, {}, 201);
    const path =
      group === "partners"
        ? "/catering/partners/new"
        : group === "sales"
          ? "/prodazha-yacht"
          : "/en/" + group + "/new";
    const text = await (await call(path)).text();
    assert.ok(text.includes(typeof row.name === "string" ? row.name : row.name.en), path);
    await json("/api/admin/" + group + "/new", "DELETE", undefined, version(a.revision));
    assert.equal((await call("/api/v1/" + group + "/new")).status, 404);
  }
  const sample = await readFile(join(root, "public/media/showcase/meridian-preview.mp4"));
  const cameraVideo = Buffer.from(sample);
  assert.equal(cameraVideo.toString("latin1", 4, 8), "ftyp");
  cameraVideo.write("MSNV", 8, 4, "latin1");
  const videoFilename = "Видеообзор_яхты_Meridian_381_палуба_и_рубка_вид_со_стороны_трапа.mp4";
  const upload = await fetch(base + "/api/admin/uploads", {
    method: "POST",
    headers: { ...auth, "X-File-Name": encodeURIComponent(videoFilename) },
    body: sample,
  });
  assert.equal(upload.status, 201);
  const file = await upload.json();
  const chunk = await fetch(base + file.url, { headers: { Range: "bytes=0-31" } });
  assert.equal(chunk.status, 206);
  assert.ok(Buffer.from(await chunk.arrayBuffer()).equals(sample.subarray(0, 32)));
  assert.equal(
    (await fetch(base + file.url, { method: "HEAD" })).headers.get("content-length"),
    String(sample.length),
  );
  assert.equal(
    (await fetch(base + "/api/admin/uploads", { method: "POST", headers: auth, body: "not a media file" })).status,
    415,
  );
  const incompleteVideo = await fetch(base + "/api/admin/uploads", {
    method: "POST", headers: { ...auth, "X-File-Name": "camera.mp4" },
    body: sample.subarray(0, sample.readUInt32BE(0)),
  });
  assert.equal(incompleteVideo.status, 415);
  assert.match((await incompleteVideo.json()).error, /видеодорожку MP4/);
  const emptyFile = await fetch(base + "/api/admin/uploads", {
    method: "POST", headers: auth, body: Buffer.alloc(0),
  });
  assert.equal(emptyFile.status, 400);
  const picture = await fetch(base + "/api/admin/uploads", {
    method: "POST", headers: auth, body: await readFile(join(root,"public/media/showcase/pauline.webp")),
  });
  assert.equal(picture.status, 201);
  const cover = (await picture.json()).url;
  boat = await json(fleet + "/demo-boat", "PATCH", {images:[cover]}, version(boat.revision));
  const pdf = await call("/api/vessels/arenda-catera/demo-boat/pdf");
  assert.equal(pdf.status, 200);
  assert.ok(Buffer.from(await pdf.arrayBuffer()).toString("latin1").includes("/Subtype /Image"));
  const contactSettings = await json("/api/admin/site");
  await json("/api/admin/site","PATCH",{heroText:"Тестовый текст на первом экране",phone:"+7 000 111-22-33"},version(contactSettings.revision));
  const home = await (await call("/")).text();
  assert.ok(home.includes("Тестовый текст на первом экране") && home.includes("tel:+70001112233"));
  const landing = await json("/api/admin/landing");
  await json("/api/admin/landing","PATCH",{introText:"Новый текст о флоте"},version(landing.revision));
  assert.ok((await (await call("/")).text()).includes("Новый текст о флоте"));
  console.log("OK · editorial, partners, sales, uploads, PDF cover, video ranges and landing SSR");
  for (const [engine, width] of [
    [chromium, 1440],
    [webkit, 360],
  ]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        httpCredentials: { username: "admin", password },
        viewport: { width, height: 900 },
      });
      const page = await context.newPage();
      await page.goto(base + "/admin?section=site");
      const uploads = page.locator("details.assets");
      await uploads.locator("summary").click();
      await uploads.locator('input[type="file"]').setInputFiles({
        name: "atlantis oblozhka.mp4", mimeType: "video/mp4", buffer: cameraVideo,
      });
      await uploads.getByRole("button", { name: "Загрузить файл" }).click();
      const address = uploads.getByLabel("Ссылка на файл", { exact: true });
      await address.waitFor({ state: "visible" });
      const uploadedVideo = await address.inputValue();
      const publicVideo = await fetch(base + uploadedVideo);
      assert.equal(publicVideo.headers.get("content-type"), "video/mp4");
      assert.ok(Buffer.from(await publicVideo.arrayBuffer()).equals(cameraVideo));
      await verifyHeroMedia({ page, base, uploadedVideo, engine: engine.name(), json, version, database });
      await page.goto(base + "/admin?section=vessels&q=absent-vessel");
      assert.ok(await page.getByRole("heading", { name: "Совпадений нет" }).isVisible());
      await page.getByRole("link", { name: "Очистить поиск" }).click();
      assert.ok(await page.getByRole("link", { name: "Яхта Meridian 381" }).isVisible());
      await page.goto(base + "/admin?boat=meridian-381");
      assert.ok(await page.getByRole("heading", { name: "Яхта Meridian 381", exact: true }).isVisible());
      assert.equal(await page.locator('[name="seoTitle"],[name="seoDescription"]').count(), 0);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "No horizontal overflow " + width,
      );
      const filePanel = page.locator("details.assets");
      await filePanel.locator("summary").click();
      assert.equal(await filePanel.getByLabel(videoFilename, { exact: true }).inputValue(), file.url);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        "A long filename must fit the open upload panel");
      await filePanel.locator("summary").click();
      const galleryBefore = await json("/api/v1/vessels/meridian-381");
      const nextTour = "https://example.invalid/tour-" + width;
      await page.locator('[name="tour"]').fill(nextTour);
      await page.locator('[name="video"]').fill(uploadedVideo);
      const dialog = page.waitForEvent("dialog").then(async (prompt) => {
        assert.equal(prompt.type(), "beforeunload");
        await prompt.dismiss();
      });
      await Promise.all([dialog, page.locator("main .back").click({ noWaitAfter: true })]);
      assert.equal(await page.locator('[name="tour"]').inputValue(), nextTour);
      await page.getByRole("button", { name: "Сохранить изменения", exact: true }).click();
      await page.locator(".saved").waitFor();
      const saved = await json("/api/v1/vessels/meridian-381");
      assert.equal(saved.tourUrl, nextTour);
      assert.equal(saved.video, uploadedVideo);
      assert.deepEqual(saved.images, galleryBefore.images, "Editing a video must retain the full gallery order");
      assert.deepEqual(saved.interiorImages, galleryBefore.interiorImages);
      if (engine === chromium) {
        await page.locator('[data-photo-order="exterior"] summary').click();
        const photos = page.locator('[name="photos"]');
        const [first, second, ...rest] = (await photos.inputValue()).split(/\r?\n/);
        assert.ok(first && second);
        await photos.fill([second, first, ...rest].join("\n"));
        await expect(page.getByRole("list", { name: "Фотографии экстерьера" }).locator("li").first()).toHaveAttribute("data-photo", second);
        await page.locator('[data-photo-order="interior"] summary').click();
        const interior = page.locator('[name="interiorPhotos"]');
        await interior.fill([await interior.inputValue(), cover].join("\n"));
        await page.getByRole("button", { name: "Сохранить", exact: true }).click();
        await page.locator(".saved").waitFor();
        const edited = await json("/api/v1/vessels/meridian-381");
        assert.deepEqual(edited.interiorImages, [...saved.interiorImages, cover]);
        assert.deepEqual(
          edited.images.filter((photo) => photo !== cover),
          saved.images.map((photo) => photo === first ? second : photo === second ? first : photo),
        );
        assert.equal(edited.images.filter((photo) => photo === cover).length, 1);
      }
      const actual = await (await call("/arenda-yachty/meridian-381")).text();
      assert.ok(actual.includes(nextTour) && actual.includes(uploadedVideo));
      assert.ok(actual.includes(legacy.seo.title));
      const visitor = await browser.newPage({ locale: "ru-RU", viewport: { width, height: 900 }, reducedMotion: "reduce" });
      try {
        await visitor.goto(base + "/arenda-yachty/meridian-381");
        const overview = visitor.locator(".vessel-video__player");
        await overview.getByRole("button", { name: "Смотреть видео" }).click();
        await visitor.waitForFunction(() => {
          const video = document.querySelector(".vessel-video__player video");
          return video && video.videoWidth > 0 && video.currentTime > 0.1;
        });
        assert.equal(await overview.locator("video").getAttribute("src"), uploadedVideo);
      } finally {
        await visitor.close();
      }
      await page.goto(base + "/admin?section=enquiries&id=" + leadId);
      await page.locator(".quote-breakdown > summary").click();
      const term = page.locator("dt").filter({ hasText: serviceLabel });
      assert.equal(await term.textContent(), serviceLabel);
      assert.ok(await term.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const priceLeft = el.nextElementSibling.getBoundingClientRect().left;
        return Array.from(range.getClientRects()).every(rect => rect.right <= priceLeft + 1);
      }), "An extra service name must wrap inside its column");
      await page.goto(base + "/admin?section=enquiries&id=" + testId);
      assert.ok(await page.getByText("Смета аренды", { exact: true }).isVisible());
      assert.equal(await page.locator('[name="note"]').inputValue(), "Уточнить время");
      await page.selectOption('[name="status"]', "done");
      await page.getByRole("button", { name: "Сохранить", exact: true }).click();
      await page.locator(".saved").waitFor();
      for (const group of ["media", "site", "pricing", "landing"]) {
        await page.goto(base + "/admin?section=" + group);
        if (group === "pricing") {
          await page.getByRole("button", { name: "Добавить услугу" }).click();
          const service = page.locator(".calc-service").last();
          await service.locator(":scope > summary").click();
          await page.getByRole("button", { name: "Сохранить изменения" }).click();
          await page.waitForFunction(() => document.activeElement?.getAttribute("name") === "extra.label");
          assert.ok(await service.getByLabel("Название услуги").isVisible());
          await service.getByRole("button", { name: "Удалить услугу" }).click();
        }
        await page.getByRole("button", { name: "Сохранить", exact: true }).click();
        await page
          .locator(".saved")
          .waitFor({ timeout: 8000 })
          .catch(async (e) => {
            throw new Error(
              group +
                ": " +
                (await page
                  .locator("main")
                  .innerText()
                  .then((s) => s.slice(0, 700))),
              { cause: e },
            );
          });
      }
      console.log("OK · browser manager workflow, SSR media and settings · " + engine.name() + " " + width);
    } finally {
      await browser.close();
    }
  }
  for (let i = 0; i < 35; i++) {
    newLead = await json(privateLead + testId);
    if (newLead.deliveries.every((d) => d.state === "sent")) break;
    await delay(500);
  }
  assert.equal(smtpMessages.length, 1);
  assert.deepEqual(
    newLead.deliveries.map((d) => d.state),
    ["sent", "sent", "sent"],
  );
  const messages = (await readFile(log, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(messages.map((m) => m.chat).sort(), ["-101", "-201"]);
  await stop();
  await start();
  assert.equal((await json(privateLead + testId)).status, "done");
  assert.ok(await json("/api/v1/vessels/demo-boat"));
  boat = await json(fleet + "/demo-boat", "DELETE", undefined, version(boat.revision));
  assert.equal((await call("/arenda-catera/demo-boat")).status, 404);
  assert.ok(!(await (await call("/sitemap.xml")).text()).includes("/arenda-catera/demo-boat"));
  await json(fleet + "/demo-boat", "PATCH", { published: true }, version(boat.revision));
  assert.equal((await call("/arenda-catera/demo-boat")).status, 200);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "ru-RU" });
    await page.goto(base + "/arenda-catera/demo-boat?utm_source=browser#estimate");
    await page.locator("#estimate-drawer").getByRole("button", { name: "Продолжить к заявке" }).click();
    const modal = page.locator("dialog.enquire-dialog form");
    await modal.locator("[name=name]").fill("Тест с калькулятора");
    await modal.locator("[name=contact]").fill("browser@example.invalid");
    for (const k of ["privacy", "terms", "data"]) await modal.locator("[name=" + k + "]").check();
    await Promise.all([page.waitForURL(/spasibo/), modal.locator("button[type=submit]").click()]);
    const fromBrowser = (await json("/api/admin/enquiries?q=browser%40example.invalid")).items[0];
    assert.equal(JSON.parse(fromBrowser.estimate).slug, "demo-boat");
    assert.equal(fromBrowser.campaign.utm_source, "browser");
    await page.close();
    const ownerPage = await browser.newPage({ javaScriptEnabled: false });
    await ownerPage.goto(base + "/sudovladeltsam");
    const owner = ownerPage.locator("form").filter({ has: ownerPage.locator("[name=kind][value=owner]") });
    for (const [k, v] of Object.entries({
      name: "Судовладелец",
      contact: "owner@example.invalid",
      boat: "Катер",
      type: "Катер",
      capacity: "5",
      pier: "Причал",
    })) {
      const control = owner.locator("[name=" + k + "]");
      if (k === "type") await control.selectOption({ label: v });
      else await control.fill(v);
    }
    for (const k of ["privacy", "terms", "data"]) {
      const checkbox = owner.locator("[name=" + k + "]");
      await checkbox.focus();
      await checkbox.press("Space");
      assert.ok(await checkbox.isChecked());
    }
    await Promise.all([ownerPage.waitForURL(/spasibo/), owner.locator("button[type=submit]").press("Enter")]);
    const ownerLead = (await json("/api/admin/enquiries?q=owner%40example.invalid")).items[0];
    assert.equal(ownerLead.boat.pier, "Причал");
  } finally {
    await browser.close();
  }
  const restart = async () => { await stop(); await start(); };
  await verifySeoCatalog({base,password,call,json,version});
  await verifyCalculatorProfiles({base,password,call,json,version,restart});
  await verifyVesselRates({base,password,call,json,version,restart});
  await verifyFleetAndPhotoControls({base,password,json,call,version});
  console.log("OK · category order, independent peer category, mobile photo sorting, deletion confirmation and active reference protection");
  chatProvider = await mockGigaChat();
  await restart();
  await verifyChat({base,password,provider:chatProvider,smtpMessages,restart});
  console.log("OK · editable chat prompt, private visitor sessions, delayed drafts, takeover, SMTP and restart");
  initialPassword = randomUUID();
  await verifyPasswordRotation({base,password,restart});
  console.log(
    "OK · durable changes, archive/restore, three isolated transports, public calculator form and native owner form",
  );
} catch (error) {
  console.error(errors);
  throw error;
} finally {
  await stop();
  await chatProvider?.close();
  await database.close();
  await new Promise((resolve) => smtp.close(resolve));
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
