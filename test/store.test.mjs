import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  closeStore,
  record,
  saveEnquiry,
  claimDelivery,
  finishDelivery,
  deliveries,
  retryDelivery,
  priorEnquiry,
} from "../src/lib/store.ts";

test("legacy import rolls back on invalid input and a retried delivery keeps its lease", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vip-boat-store-"));
  const previous = process.env.VIP_BOAT_DATA_DIR;
  process.env.VIP_BOAT_DATA_DIR = directory;
  try {
    await mkdir(join(directory, "leads"));
    await writeFile(join(directory, "leads/a.json"), '{"id":"a"}');
    await writeFile(join(directory, "leads/b.json"), "{");
    assert.throws(() => record("leads/a"), SyntaxError);
    await writeFile(join(directory, "leads/b.json"), '{"id":"b"}');
    assert.equal(record("leads/a").value.id, "a");
    assert.equal(saveEnquiry({ id: "c" }, "same-attempt", "digest", ["email", "max"]), "c");
    assert.equal(saveEnquiry({ id: "d" }, "same-attempt", "digest", ["email", "max"]), "c");
    assert.equal(record("leads/d"), undefined);
    assert.throws(() => priorEnquiry("same-attempt", "different"), /Ключ/);
    const first = claimDelivery(["email"], 1000);
    assert.equal(first.channel, "email");
    assert.equal(claimDelivery(["email"], 1100), undefined);
    const takeover = claimDelivery(["email"], 130000);
    finishDelivery(first.token, true, first.attempts);
    assert.equal(deliveries("c").find((d) => d.channel === "email").state, "sending");
    finishDelivery(takeover.token, true, takeover.attempts);
    const failing = claimDelivery(["max"], 0);
    finishDelivery(failing.token, false, 8);
    assert.equal(deliveries("c").find((d) => d.channel === "max").state, "failed");
    assert.equal(retryDelivery("c"), 1);
    assert.equal(claimDelivery(["max"]).attempts, 1);
  } finally {
    closeStore();
    if (previous === undefined) delete process.env.VIP_BOAT_DATA_DIR;
    else process.env.VIP_BOAT_DATA_DIR = previous;
    await rm(directory, { force: true, recursive: true, maxRetries: 3, retryDelay: 100 });
  }
});

test("upgrading a saved Pauline listing only updates the original description", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vip-boat-listing-"));
  const previous = process.env.VIP_BOAT_DATA_DIR;
  process.env.VIP_BOAT_DATA_DIR = directory;
  try {
    const old = "Пример парусной прогулки на Beason 31. В кокпите удобно смотреть на залив, а в каюте есть стол и камбуз.";
    const custom = "Маршрут по Финскому заливу с остановкой у форта.";
    const db = new DatabaseSync(join(directory, "vip-boat.sqlite"));
    try {
      db.exec("CREATE TABLE records (key TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL); PRAGMA user_version=1");
      const insert = db.prepare("INSERT INTO records VALUES (?,?,7)");
      insert.run("catalog-vessels/pauline", JSON.stringify({ description: old, price: 6000 }));
      insert.run("sailing/pauline", JSON.stringify({ description: custom }));
      insert.run("catalog-vessels/another", JSON.stringify({ description: old }));
    } finally { db.close(); }
    const updated = record("catalog-vessels/pauline");
    assert.match(updated.value.description, /^Pauline — парусная яхта Beason 31\./);
    assert.equal(updated.value.price, 6000);
    assert.equal(updated.revision, 8);
    assert.deepEqual(record("sailing/pauline"), { value: { description: custom }, revision: 7 });
    assert.deepEqual(record("catalog-vessels/another"), { value: { description: old }, revision: 7 });
    closeStore();
    assert.deepEqual(record("catalog-vessels/pauline"), updated);
  } finally {
    closeStore();
    if (previous === undefined) delete process.env.VIP_BOAT_DATA_DIR;
    else process.env.VIP_BOAT_DATA_DIR = previous;
    await rm(directory, { force: true, recursive: true, maxRetries: 3, retryDelay: 100 });
  }
});
