import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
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
import { openStore, closeStore, record, saveEnquiry, claimDelivery, finishDelivery, deliveries, retryDelivery, priorEnquiry, leadPage } from "../src/lib/store.ts";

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
  assert.deepEqual(migrations.rows.map(row => row.migration_name).sort(), ["0001_core", "0002_catalog_chat"]);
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
  const { stdout } = await deploy();
  assert.match(stdout, /"migration":"0002_catalog_chat"/);
  assert.deepEqual(await snapshot(), prior);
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
  await db.pool.query("DROP TABLE vip_boat_catalog_media");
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
