import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { testDatabase } from "./database.mjs";
import { openStore, closeStore, record, saveRecord, saveEnquiry, claimDelivery, finishDelivery, deliveries, retryDelivery, priorEnquiry, leadPage } from "../src/lib/store.ts";
import { adminChange, chatList, claimDraft, resolveDraft, sendReviewedDrafts, visitorSend } from "../src/lib/chat-store.ts";
import { subscribeChatChanges } from "../src/lib/chat-events.ts";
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
test("the library paginates uploads and searches literal names", async t => {
  await isolated(t);
  const needle = "КАТЕР%_31";
  const filename = i => "0".repeat(60) + String(i).padStart(4, "0") + ".png";
  for (let i = 0; i < 12; i++) {
    await saveRecord("assets/" + filename(i), {
      name: needle + i, url: "/uploads/" + filename(i), createdAt: new Date(i * 1000).toISOString(), type: "image/png", bytes: 42,
    }, 0);
  }
  const first = await uploadPage("1", needle.toLowerCase());
  const last = await uploadPage("99999", needle);
  assert.equal(first.total, 12);
  assert.equal(first.pages, 1);
  assert.equal(first.items[0].url, "/uploads/" + filename(11));
  assert.equal(first.items[11].url, "/uploads/" + filename(0));
  assert.equal(last.page, 1);
  assert.deepEqual(first.items, await listUploads(needle));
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
test("concurrent enquiries share one receipt and workers keep their leases", async t => {
  await isolated(t);
  await saveEnquiry({ id: "a", name: "Алёна" }, null, "");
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
test("chat changes are published to subscribers after commit", async t => {
  await isolated(t);
  const db = await openStore();
  const hash = randomUUID();
  const seen = [];
  const stop = subscribeChatChanges(change => seen.push(change));
  t.after(stop);
  await visitorSend(hash, "/boats", randomUUID(), "Здравствуйте", true);
  const chat = await db.chat.findUniqueOrThrow({ where: { visitorHash: hash } });
  assert.deepEqual(seen, [{ id: chat.id, visitor: hash }]);
  await adminChange(chat.id, { id: randomUUID(), body: "Ответ менеджера" });
  assert.equal(seen.length, 2);
});
