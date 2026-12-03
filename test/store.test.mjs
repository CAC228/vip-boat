import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
