import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import database from "../scripts/database.cjs";
import { testDatabase } from "./postgres.mjs";
import { moscowCruiseMedia } from "../src/data/showcase.ts";
import repair from "../src/data/gallery-repair-v3.json" with { type: "json" };
import library from "../src/data/catalog-library.json" with { type: "json" };
import { openStore, closeStore, record, saveRecord, saveEnquiry, claimDelivery, finishDelivery, deliveries, retryDelivery, priorEnquiry, leadPage } from "../src/lib/store.ts";
import { adminChange, chatList, claimDraft, resolveDraft, sendReviewedDrafts, visitorSend } from "../src/lib/chat-store.ts";
import { issuePromptTicket, takePromptTicket } from "../src/lib/chat-ticket.ts";
import { upload, deleteUploadedPhoto, uploadPage, listUploads } from "../src/lib/uploads.ts";

async function isolated(t) {
  const db = await testDatabase();
  const directory = await mkdtemp(join(tmpdir(), "vip-boat-store-"));
  const previous = { DATABASE_URL: process.env.DATABASE_URL, VIP_BOAT_DATA_DIR: process.env.VIP_BOAT_DATA_DIR };
  Object.assign(process.env, { DATABASE_URL: db.url, VIP_BOAT_DATA_DIR: directory });
  t.after(async () => {
    await closeStore();
    for (const [k,v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    await db.close();
    await rm(directory, { force: true, recursive: true, maxRetries: 3, retryDelay: 100 });
  });
  return { directory, db };
}

const deploy = () => promisify(execFile)(process.execPath, ["scripts/deploy-database.cjs"], { windowsHide: true });

test("SQLite batches roll back on a damaged late row, then two servers import one read-only snapshot", async t => {
  const { directory, db } = await isolated(t);
  const path = join(directory, "vip-boat.sqlite");
  const source = new DatabaseSync(path);
  const due = 9007199254740993n;
  try {
    source.exec(`PRAGMA user_version=2;
      CREATE TABLE records(key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL);
      CREATE TABLE deliveries(lead TEXT,channel TEXT,state TEXT,attempts INTEGER,due INTEGER,token TEXT);`);
    const record = source.prepare("INSERT INTO records VALUES (?,?,7)");
    const delivery = source.prepare("INSERT INTO deliveries VALUES (?, 'email', 'pending', 1, ?, NULL)");
    source.exec("BEGIN");
    for (let i = 0; i < 501; i++) {
      record.run("leads/" + i, JSON.stringify({ id: String(i), name: "Катер " + i }));
      delivery.run(String(i), due);
    }
    record.run("zz", "{");
    source.exec("COMMIT");
  } finally { source.close(); }
  await deploy();
  await assert.rejects(openStore(), SyntaxError);
  for (const table of ["vip_boat_records", "vip_boat_deliveries", "vip_boat_migrations", "vip_boat_catalog_media"]) {
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM " + table)).rows[0].n, 0);
  }
  const repair = new DatabaseSync(path);
  try { repair.exec("UPDATE records SET payload='null' WHERE key='zz'"); }
  finally { repair.close(); }
  const initial = await readFile(path);
  const start = () => promisify(execFile)(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e",
    'import { openStore, closeStore } from "./src/lib/store.ts"; await openStore(); await closeStore();'], { windowsHide: true });
  await Promise.all([start(), start()]);
  const client = await openStore();
  assert.equal(await client.leadSearch.count(), 501);
  assert.equal(await client.delivery.count(), 501);
  assert.equal((await client.delivery.findFirstOrThrow()).due, due);
  assert.deepEqual(await record("leads/500"), { value: { id: "500", name: "Катер 500" }, revision: 7 });
  assert.deepEqual(await record("zz"), { value: null, revision: 7 });
  assert.equal(await client.legacyMigration.count(), 6);
  assert.deepEqual(await readFile(path), initial);
});

test("a future or incomplete SQLite volume never falls through to stale JSON", async t => {
  const { directory } = await isolated(t);
  await writeFile(join(directory, "media.json"), '{"title":"stale"}');
  for (const [version, code] of [[3, "DB_LEGACY"], [1, "DB_LEGACY_INCOMPLETE"]]) {
    const source = new DatabaseSync(join(directory, "vip-boat.sqlite"));
    try { source.exec("PRAGMA user_version=" + version); }
    finally { source.close(); }
    await assert.rejects(openStore(), { code });
  }
});

test("a late catalog error preserves the previous index and digest, retry replaces them only once", async t => {
  const { db } = await isolated(t);
  const client = await openStore();
  const key = "index/catalog-media";
  const first = await record(key);
  assert.deepEqual(first, { value: library.digest, revision: 1 });
  await saveRecord(key, "old", first.revision);
  await client.catalogMedia.deleteMany();
  const previous = { ...library.assets[0], url: "/previous.webp" };
  await client.catalogMedia.create({ data: previous });
  await closeStore();
  const last = library.assets.at(-1);
  await db.pool.query(`CREATE FUNCTION refuse_last_asset() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.url=TG_ARGV[0] THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_asset BEFORE INSERT ON vip_boat_catalog_media
    FOR EACH ROW EXECUTE FUNCTION refuse_last_asset('${last.url.replaceAll("'", "''")}')`);
  await assert.rejects(openStore(), /fixture failure/);
  assert.deepEqual((await db.pool.query("SELECT * FROM vip_boat_catalog_media")).rows, [previous]);
  assert.deepEqual((await db.pool.query("SELECT payload,revision FROM vip_boat_records WHERE key=$1", [key])).rows, [{ payload: "old", revision: 2 }]);
  await db.pool.query("DROP TRIGGER reject_asset ON vip_boat_catalog_media");
  const repaired = await openStore();
  assert.equal(await repaired.catalogMedia.count(), library.assets.length);
  assert.deepEqual(await repaired.catalogMedia.findUnique({ where: { url: last.url } }), last);
  assert.deepEqual(await record(key), { value: library.digest, revision: 3 });
  await closeStore();
  assert.deepEqual(await record(key), { value: library.digest, revision: 3 });
});

test("the admin views upgrade a Prisma installation without changing existing leads", async t => {
  const { db } = await isolated(t);
  await deploy();
  await saveEnquiry({ id: "original", name: "Алёна", contact: "100%_A" });
  await closeStore();
  await db.pool.query(`DROP VIEW vip_boat_media_library, vip_boat_media_sources, vip_boat_lead_search;
    DROP TABLE vip_boat_upload_guards;
    DELETE FROM _prisma_migrations WHERE migration_name='0003_admin_queries'`);
  await assert.rejects(openStore(), { code: "DB_PENDING" });
  await deploy();
  await saveEnquiry({ id: "second", name: "Алёна", contact: "100X_A", status: "done" });
  assert.equal((await leadPage("АлЁНа 100%_", "new", 1, 10)).total, 1);
  assert.equal((await leadPage("%_", "", 1, 10)).total, 1);
  assert.equal((await leadPage("100", "", 2, 1)).items[0].id, "original");
  assert.equal((await leadPage("100", "", 3, 1)).total, 2);
  assert.equal((await leadPage("100", "", 3, 1)).items.length, 0);
  assert.equal((await record("leads/original")).revision, 1);
});

test("parallel notification workers claim distinct jobs and cannot reuse a lease", async t => {
  await isolated(t);
  for (let i = 0; i < 8; i++) await saveEnquiry({ id: "job" + i }, null, "", ["email"]);
  const jobs = await Promise.all(Array.from({ length: 10 }, () => claimDelivery(["email"], 1000)));
  const claimed = jobs.filter(Boolean);
  assert.equal(claimed.length, 8);
  assert.equal(new Set(claimed.map(job => job.lead)).size, 8);
  assert.equal(new Set(claimed.map(job => job.token)).size, 8);
  assert.ok(claimed.every(job => job.attempts === 1));
});

test("a prompt ticket belongs to its origin, expires and can only be consumed once", async t => {
  await isolated(t);
  const request = new Request("https://vip.example/admin");
  const { ticket } = await issuePromptTicket(request, 5);
  assert.equal(await takePromptTicket(new Request("https://other.example/admin"), ticket), undefined);
  const used = await Promise.all(Array.from({ length: 6 }, () => takePromptTicket(request, ticket)));
  assert.deepEqual(used.filter(Boolean), [5]);
  const expired = await issuePromptTicket(request, 7);
  const db = await openStore();
  const row = await db.boatRecord.findFirstOrThrow({ where: { key: { startsWith: "private/chat-grant/" } } });
  await db.boatRecord.update({ where: { key: row.key }, data: { payload: { ...row.payload, expires: 1 } } });
  assert.equal(await takePromptTicket(request, expired.ticket), undefined);
  await issuePromptTicket(request, 8);
  assert.equal(await db.boatRecord.findUnique({ where: { key: row.key } }), null);
});

test("concurrent visitor sends keep the quota, message order, inbox and idempotency", async t => {
  await isolated(t);
  const db = await openStore();
  const hash = randomUUID();
  const send = (id, body) => visitorSend(hash, "/boats", id, body, true);
  const id = randomUUID();
  await Promise.all(Array.from({ length: 4 }, () => send(id, "Один вопрос")));
  await Promise.all(Array.from({ length: 6 }, (_, index) => send(randomUUID(), String(index))));
  const last = "🛥".repeat(165);
  await send(randomUUID(), last);
  await assert.rejects(send(randomUUID(), "Лишнее сообщение"), { status: 429 });
  const chat = await db.chat.findUniqueOrThrow({ where: { visitorHash: hash } });
  assert.equal(await db.chatMessage.count({ where: { chat: chat.id } }), 8);
  assert.equal(chat.revision, 9);
  assert.equal((await chatList(0)).chats[0].summary, "🛥".repeat(160));
});

test("only one worker posts a reviewed draft and manager takeover invalidates late replies", async t => {
  await isolated(t);
  const db = await openStore();
  const id = randomUUID();
  const where = { id };
  await db.chat.create({ data: {
    id, visitorHash: randomUUID(), mode: "ai", updated: 1, source: "/", lastVisitorPage: "/boats",
    draft: { id: randomUUID(), stage: "queued" },
  } });
  const jobs = (await Promise.all([claimDraft(), claimDraft(), claimDraft()])).filter(Boolean);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].page, "/boats");
  await resolveDraft(id, jobs[0].draft, "Только один ответ");
  await sendReviewedDrafts();
  assert.equal(await db.chatMessage.count(), 0);
  await db.chat.update({ where, data: { due: 0 } });
  await Promise.all([sendReviewedDrafts(), sendReviewedDrafts(), sendReviewedDrafts()]);
  assert.equal(await db.chatMessage.count(), 1);
  await db.chat.update({ where, data: { draft: { id: randomUUID(), stage: "queued" } } });
  const next = await claimDraft();
  await Promise.all([adminChange(id, { mode: "manager" }), resolveDraft(id, next.draft, "Поздний ответ")]);
  const after = await db.chat.findUniqueOrThrow({ where });
  assert.equal(after.mode, "manager");
  assert.equal(after.draft, null);
  assert.equal(await db.chatMessage.count(), 1);
});

test("the library paginates across name and title matches and hides imported duplicates", async t => {
  await isolated(t);
  const db = await openStore();
  const needle = "КАТЕР%_31";
  const filename = i => "0".repeat(60) + String(i).padStart(4, "0") + ".png";
  for (let i = 0; i < 12; i++) {
    await saveRecord("assets/" + filename(i), {
      name: needle + i, url: "/uploads/" + filename(i), createdAt: new Date(i * 1000).toISOString(), type: "image/png", bytes: 42,
    }, 0);
  }
  await db.catalogMedia.createMany({ data: [0, 1, 2].map(i => ({
    url: "/library-" + i, name: "photo" + i, titles: needle, type: "image/png", bytes: 42,
    hashes: i ? [] : [filename(0).slice(0, 64)],
  })) });
  const first = await uploadPage("1", needle.toLowerCase());
  const last = await uploadPage("99999", needle);
  assert.equal(first.total, 14);
  assert.equal(first.pages, 2);
  assert.equal(first.items[0].url, "/uploads/" + filename(11));
  assert.equal(first.items[11].url, "/library-0");
  assert.equal(last.page, 2);
  assert.deepEqual(last.items.map(item => item.url), ["/library-1", "/library-2"]);
  assert.deepEqual([...first.items, ...last.items], await listUploads(needle));
  assert.deepEqual(await uploadPage("3", "no%_match"), { total: 0, page: 1, pages: 1, limit: 12, items: [] });
});

test("a photo cannot disappear while being saved, deleted or uploaded again", async t => {
  const { directory } = await isolated(t);
  const db = await openStore();
  const bytes = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from(randomUUID())]);
  const send = () => upload(new Request("http://localhost", { method: "POST", body: bytes }));
  const copies = await Promise.all([send(), send(), send()]);
  assert.equal(copies.filter(file => file.duplicate).length, 2);
  const { url } = copies[0];
  const path = join(directory, url);
  const key = "catalog-vessels/test";
  const outcomes = await Promise.allSettled([saveRecord(key, { images: [url] }, 0), deleteUploadedPhoto(url)]);
  assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
  if (await record(key)) {
    assert.deepEqual(await readFile(path), bytes);
    await assert.rejects(deleteUploadedPhoto(url), { status: 409 });
    await saveRecord(key, { images: [] }, 1);
  } else {
    await assert.rejects(saveRecord(key, { images: [url] }, 0), /Фотография удалена/);
  }
  await Promise.all([deleteUploadedPhoto(url), send()]);
  await send();
  assert.deepEqual(await readFile(path), bytes);
  assert.equal(await db.uploadGuard.count(), 0);
});

test("Prisma deploy upgrades a v3 installation, keeps its data and stays readable by v6", async t => {
  const { db } = await isolated(t);
  await saveEnquiry({ id: "original" }, "receipt", "saved", ["email"]);
  await closeStore();
  await db.pool.query(`DROP TABLE vip_boat_chat_messages, vip_boat_chats;
    DROP FUNCTION vip_boat_notify_chat();
    DELETE FROM vip_boat_migrations WHERE version > 3`);
  const { stdout } = await deploy();
  assert.match(stdout, /"vipBoatSchema":3/);
  assert.equal(await priorEnquiry("receipt", "saved"), "original");
  assert.equal((await deliveries("original"))[0].state, "pending");
  const id = randomUUID();
  await (await openStore()).chat.create({ data: {
    id, visitorHash: "old", source: "/", mode: "manager", updated: 1,
    messages: { create: { id, role: "visitor", body: "Текст переписки", at: 1 } },
  } });
  await closeStore();
  await deploy();
  const history = await db.pool.query("SELECT version FROM vip_boat_migrations ORDER BY version");
  assert.deepEqual(history.rows.map(row => row.version), [1, 2, 3, 4, 5, 6]);
  const messages = await db.pool.query("SELECT body FROM vip_boat_chat_messages WHERE chat=$1", [id]);
  assert.deepEqual(messages.rows, [{ body: "Текст переписки" }]);
  assert.equal((await record("leads/original")).revision, 1);
});

test("a fresh Prisma deploy imports legacy data once, including after concurrent startup", async t => {
  const { directory, db } = await isolated(t);
  await writeFile(join(directory, "media.json"), '{"title":"original"}');
  await Promise.all([deploy(), deploy()]);
  assert.equal((await record("media")).value.title, "original");
  await closeStore();
  await writeFile(join(directory, "media.json"), '{"title":"changed"}');
  assert.equal((await record("media")).value.title, "original");
  const migrations = await db.pool.query("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL");
  assert.deepEqual(migrations.rows.map(row => row.migration_name).sort(), ["0001_core", "0002_catalog_chat", "0003_admin_queries"]);
});

test("Prisma baselines v6 in place without rewriting the chat, pending notifications or trigger", async t => {
  const { db } = await isolated(t);
  const id = randomUUID();
  const client = await openStore();
  await client.chat.create({ data: {
    id, visitorHash: "existing", source: "/", lastVisitorPage: "/contacts", updated: 1, mode: "manager",
    messages: { create: { id, role: "visitor", body: "До обновления", at: 1 } },
  } });
  await client.delivery.create({ data: { lead: "chat/" + id, channel: "email" } });
  await closeStore();
  const snapshot = async () => (await db.pool.query(`
    SELECT t.oid, c.last_visitor_page, c.revision, m.body, d.state, d.attempts
    FROM vip_boat_chats c JOIN vip_boat_chat_messages m ON m.chat=c.id
    JOIN vip_boat_deliveries d ON d.lead='chat/' || c.id
    CROSS JOIN pg_trigger t WHERE t.tgrelid='vip_boat_chats'::regclass
      AND t.tgname='vip_boat_chat_changed' AND c.id=$1`, [id])).rows;
  const prior = await snapshot();
  assert.equal(prior.length, 1);
  // В сборке до Prisma эти представления и таблица блокировок ещё отсутствуют.
  await db.pool.query(`DROP VIEW vip_boat_media_library, vip_boat_media_sources, vip_boat_lead_search;
    DROP TABLE vip_boat_upload_guards`);
  const { stdout } = await deploy();
  assert.match(stdout, /"migration":"0002_catalog_chat"/);
  assert.deepEqual(await snapshot(), prior);
  assert.equal((await uploadPage("1")).page, 1);
  assert.equal((await (await openStore()).legacyMigration.aggregate({ _max: { version: true } }))._max.version, 6);
});

test("failed Prisma migrations are identified without printing the raw migration logs", async t => {
  const { db } = await isolated(t);
  await deploy();
  await db.pool.query(`UPDATE _prisma_migrations SET finished_at=NULL,logs='private failure details'
    WHERE migration_name='0002_catalog_chat'`);
  await assert.rejects(deploy(), error => {
    assert.match(error.stderr, /"migration":"0002_catalog_chat"/);
    assert.match(error.stderr, /"code":"DB_PRISMA"/);
    assert.doesNotMatch(error.stderr, /private failure details/);
    return true;
  });
  await assert.rejects(record("media"), { code: "DB_PRISMA" });
});

test("unsupported app history is reported separately from the server version, without leaking data", async t => {
  const { db } = await isolated(t);
  await record("media");
  await closeStore();
  await db.pool.query("INSERT INTO vip_boat_migrations VALUES(7)");
  await assert.rejects(deploy(), error => {
    assert.match(error.stderr, /"code":"DB_NEWER"/);
    assert.match(error.stderr, /"postgresServer":"\d+\./);
    assert.match(error.stderr, /"vipBoatSchema":7,"supportedVipBoatSchema":6/);
    assert.doesNotMatch(error.stderr, /postgres(ql)?:\/\//i);
    return true;
  });
  await assert.rejects(record("media"), { code: "DB_NEWER" });
  assert.equal((await db.pool.query("SELECT max(version) AS n FROM vip_boat_migrations")).rows[0].n, 7);
  const info = database.diagnostic({ stage: "connect", started: Date.now() },
    Object.assign(Error("postgres://login:password@host"), { code: "28P01", detail: "private message" }));
  assert.equal(info.code, "28P01");
  assert.doesNotMatch(JSON.stringify(info), /login|private message|postgres:\/\//);
});

test("a broken schema is refused even when the version marker is current", async t => {
  const { db } = await isolated(t);
  await record("media");
  await closeStore();
  await db.pool.query("ALTER TABLE vip_boat_chats DROP COLUMN last_visitor_page");
  await assert.rejects(deploy(), error => {
    assert.match(error.stderr, /vip_boat_chats.last_visitor_page/);
    assert.match(error.stderr, /DB_INCOMPLETE/);
    return true;
  });
});

test("an invalid legacy volume cannot be marked as migrated", async t => {
  const { directory, db } = await isolated(t);
  const file = join(directory, "old-data");
  await writeFile(file, "old volume");
  process.env.VIP_BOAT_DATA_DIR = file;
  await assert.rejects(record("media"), error => ["EEXIST", "ENOTDIR"].includes(error.code));
  const result = await db.pool.query("SELECT to_regclass('vip_boat_migrations') AS relation");
  assert.equal(result.rows[0].relation, null);
});

test("the upgrade supplies missing cruise materials once and preserves the editor's replacements", async t => {
  const { db } = await isolated(t);
  const key = "catalog-cruises/sankt-peterburg-moskva";
  await record(key);
  await closeStore();
  // Restore the preceding schema with a real editorial record already present.
  await db.pool.query("DROP VIEW vip_boat_media_library; DROP TABLE vip_boat_catalog_media");
  await db.pool.query("DELETE FROM vip_boat_migrations WHERE version>=2");
  await db.pool.query("DELETE FROM vip_boat_records WHERE key='index/catalog-media'");
  const saved = { slug: "sankt-peterburg-moskva", mediaMode: "shared", cabinPhoto: "/uploads/manager.webp", pier: { name: "Причал заказчика" } };
  await db.pool.query("INSERT INTO vip_boat_records VALUES($1,$2,7)", [key, saved]);
  const migrated = await record(key);
  assert.equal(migrated.revision, 8);
  assert.equal(migrated.value.cabinPhoto, saved.cabinPhoto);
  assert.deepEqual(migrated.value.pier, saved.pier);
  assert.equal(migrated.value.cabinTour, moscowCruiseMedia.cabinTour);
  assert.equal(migrated.value.deckPlan, moscowCruiseMedia.deckPlan);
  assert.equal(migrated.value.video, undefined);
  await db.pool.query("UPDATE vip_boat_records SET payload = payload - 'cabinTour' WHERE key=$1", [key]);
  await closeStore();
  assert.equal((await record(key)).value.cabinTour, undefined);
});

test("v3 restores the two shortened galleries once and retires only the Meridian demo tour", async t => {
  const { db } = await isolated(t);
  const california = "catalog-vessels/kalifornia-62", legacy = "vessels/montferrand";
  const custom = "catalog-vessels/montferrand", meridian = "catalog-vessels/meridian-381";
  const managerPhoto = "/uploads/manager.webp", managerTour = "https://example.org/meridian";
  await record(california);
  await closeStore();
  await db.pool.query("DELETE FROM vip_boat_migrations WHERE version>=3");
  for (const [key, payload] of [
    [california, { images: ["kalifornia-62", "kalifornia-62-salon"], interiorImages: ["kalifornia-62-salon"], price: 78900 }],
    [legacy, { replacePhotos: true, photos: ["montferrand"], interiorPhotos: ["montferrand-salon"], video: "https://vkvideo.ru/video-232653947_456239024?list=old" }],
    [custom, { images: [managerPhoto, "montferrand-salon", "montferrand"], interiorImages: [managerPhoto], video: "/uploads/manager.mp4", published: false }],
    [meridian, { tourUrl: "https://3dmytour.ru/3d/azimut62s", video: "/uploads/own.mp4" }],
    ["vessels/meridian-381", { tourUrl: managerTour }],
  ]) await db.pool.query("INSERT INTO vip_boat_records VALUES($1,$2,7)", [key, payload]);
  const restored = await record(california);
  assert.deepEqual(restored.value.images, repair["kalifornia-62"].images);
  assert.equal(restored.value.price, 78900);
  assert.equal(restored.revision, 8);
  assert.deepEqual((await record(legacy)).value.photos, repair.montferrand.images);
  assert.match((await record(legacy)).value.video, /Монферран vip-boat\.mp4$/);
  const editor = (await record(custom)).value;
  assert.deepEqual(editor.images.slice(0, 3), [managerPhoto, "montferrand-salon", "montferrand"]);
  assert.equal(new Set(editor.images).size, 19);
  assert.deepEqual(editor.interiorImages, [managerPhoto]);
  assert.equal(editor.published, false);
  assert.equal(editor.video, "/uploads/manager.mp4");
  assert.deepEqual((await record(meridian)).value, { video: "/uploads/own.mp4" });
  assert.equal((await record("vessels/meridian-381")).value.tourUrl, managerTour);
  await db.pool.query("UPDATE vip_boat_records SET payload=jsonb_set(payload,'{images}',$2) WHERE key=$1",
    [california, JSON.stringify([managerPhoto])]);
  await closeStore();
  assert.deepEqual((await record(california)).value.images, [managerPhoto]);
});

test("v6 adds the current chat page and keeps existing conversations", async t => {
  const { db } = await isolated(t);
  await record("media");
  await closeStore();
  await db.pool.query("ALTER TABLE vip_boat_chats DROP COLUMN last_visitor_page");
  await db.pool.query("DELETE FROM vip_boat_migrations WHERE version=6");
  const id = "b43132e3-4228-4c3a-a65f-2ac0cf102d46";
  const source = "/arenda-yachty/meridian-381";
  const body = "Что есть на борту?";
  await db.pool.query(
    "INSERT INTO vip_boat_chats (id,visitor_hash,source,mode,updated) VALUES ($1,'previous-visitor',$2,'manager',1)", [id, source]);
  await db.pool.query(
    "INSERT INTO vip_boat_chat_messages (chat,id,at,role,body) VALUES ($1,$1,1,'visitor',$2)", [id, body]);
  await record("media");
  const chats = await db.pool.query("SELECT source, last_visitor_page, mode FROM vip_boat_chats WHERE id=$1", [id]);
  assert.deepEqual(chats.rows, [{ source, last_visitor_page: null, mode: "manager" }]);
  const messages = await db.pool.query("SELECT body FROM vip_boat_chat_messages WHERE chat=$1", [id]);
  assert.deepEqual(messages.rows, [{ body }]);
});

test("legacy import rolls back, concurrent enquiries share one receipt and workers keep their leases", async t => {
  const { directory, db } = await isolated(t);
  await mkdir(join(directory, "leads"));
  await writeFile(join(directory, "leads/a.json"), '{"id":"a","name":"Алёна"}');
  await writeFile(join(directory, "leads/b.json"), "{");
  await assert.rejects(record("leads/a"), SyntaxError);
  const failed = await db.pool.query("SELECT to_regclass('vip_boat_records') AS relation");
  assert.equal(failed.rows[0].relation, null);
  await writeFile(join(directory, "leads/b.json"), '{"id":"b"}');
  assert.equal((await record("leads/a")).value.id, "a");
  assert.deepEqual((await leadPage("АЛЁНА", "new", 1, 10)).items.map(lead=>lead.id), ["a"]);
  const results = await Promise.all(["c","d","e"].map(id => saveEnquiry({ id }, "same-attempt", "digest", ["email","max"])));
  const lead = results[0];
  assert.deepEqual(results, [lead,lead,lead]);
  for (const id of ["c","d","e"].filter(id => id !== lead)) assert.equal(await record("leads/" + id), undefined);
  await assert.rejects(priorEnquiry("same-attempt", "different"), /Ключ/);
  const claims = (await Promise.all([claimDelivery(["email"], 1000), claimDelivery(["email"], 1000)])).filter(Boolean);
  assert.equal(claims.length, 1);
  const [first] = claims;
  const takeover = await claimDelivery(["email"], 130000);
  await finishDelivery(first.token, true, first.attempts);
  assert.equal((await deliveries(lead)).find(d => d.channel === "email").state, "sending");
  await finishDelivery(takeover.token, true, takeover.attempts);
  const failing = await claimDelivery(["max"], 0);
  await finishDelivery(failing.token, false, 8);
  assert.equal(await retryDelivery(lead), 1);
  assert.equal((await claimDelivery(["max"])).attempts, 1);
});

test("SQLite migration preserves revisions, receipts and delivery state and runs once", async t => {
  const { directory } = await isolated(t);
  const old = "Пример парусной прогулки на Beason 31. В кокпите удобно смотреть на залив, а в каюте есть стол и камбуз.";
  const custom = "Маршрут по Финскому заливу с остановкой у форта.";
  const db = new DatabaseSync(join(directory, "vip-boat.sqlite"));
  try {
    db.exec("CREATE TABLE records (key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL); PRAGMA user_version=1");
    db.exec("CREATE TABLE deliveries (lead TEXT,channel TEXT,state TEXT,attempts INTEGER,due INTEGER,token TEXT)");
    const insert = db.prepare("INSERT INTO records VALUES (?,?,7)");
    insert.run("catalog-vessels/pauline", JSON.stringify({ description: old, price: 6000 }));
    insert.run("sailing/pauline", JSON.stringify({ description: custom }));
    insert.run("catalog-vessels/another", JSON.stringify({ description: old }));
    insert.run("receipts/previous", JSON.stringify({ id: "original", fingerprint: "digest" }));
    db.prepare("INSERT INTO deliveries VALUES (?,?,?,?,?,?)").run("original","email","sent",2,123,null);
    db.prepare("INSERT INTO deliveries VALUES (?,?,?,?,?,?)").run("original","max","sending",3,2000,"old-lease");
  } finally { db.close(); }
  const updated = await record("catalog-vessels/pauline");
  assert.match(updated.value.description, /^Pauline — парусная яхта Beason 31\./);
  assert.equal(updated.value.price, 6000);
  assert.equal(updated.revision, 8);
  assert.deepEqual(await record("sailing/pauline"), { value: { description: custom }, revision: 7 });
  assert.deepEqual(await record("catalog-vessels/another"), { value: { description: old }, revision: 7 });
  assert.equal(await priorEnquiry("previous","digest"), "original");
  assert.equal(await claimDelivery(["email","max"], 1000), undefined);
  assert.equal((await claimDelivery(["max"], 2000)).attempts, 4);
  await closeStore();
  assert.deepEqual(await record("catalog-vessels/pauline"), updated);
  assert.equal((await deliveries("original")).find(d=>d.channel==="email").state, "sent");
});
