import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { open, readFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { hasMp4Video } from "../src/lib/mp4.ts";

const source = await readFile(new URL("./layout/fixtures/square.mp4", import.meta.url));

async function detect(contents) {
  const filename = join(tmpdir(), "vip-boat-" + randomUUID() + ".part");
  const file = await open(filename, "wx+");
  try {
    await file.writeFile(contents);
    return await hasMp4Video(file, contents.length);
  } finally {
    await file.close();
    await unlink(filename);
  }
}

test("a video with leading padding and its index after media data is an MP4", async () => {
  const brandSize = source.readUInt32BE(0);
  const movieSize = source.readUInt32BE(brandSize);
  assert.equal(source.toString("latin1", brandSize + 4, brandSize + 8), "moov");
  const movie = source.subarray(brandSize, brandSize + movieSize);
  // Keep the original media offsets while moving the index to the end of the file.
  const padding = Buffer.alloc(movieSize);
  padding.writeUInt32BE(1);
  padding.write("free", 4);
  padding.writeBigUInt64BE(BigInt(movieSize), 8);
  const reordered = Buffer.concat([padding, source.subarray(0, brandSize), source.subarray(brandSize + movieSize), movie]);
  assert.equal(await detect(reordered), true);
});

test("a movie index without the uploaded media data is incomplete", async () => {
  const brandSize = source.readUInt32BE(0);
  const movieSize = source.readUInt32BE(brandSize);
  assert.equal(await detect(source.subarray(0, brandSize + movieSize)), false);
  assert.equal(await detect(source.subarray(0, source.length - 1)), false);
});
