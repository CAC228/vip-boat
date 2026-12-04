import type { NextApiRequest, NextApiResponse } from "next";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { assetInfo, uploadDir } from "@/lib/uploads";

export const config = { api: { bodyParser: false, responseLimit: false } };

// The native Node response preserves Content-Length on HEAD and byte-range responses.
export default async function media(request: NextApiRequest, response: NextApiResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).end();
  }
  const name = request.query.file;
  const asset = typeof name === "string" && await assetInfo(name);
  if (!asset || typeof name !== "string") return response.status(404).end();
  const etag = '"' + name + '"';
  response.setHeader("Content-Type", asset.type);
  response.setHeader("Cache-Control", "public, max-age=31536000, immutable, no-transform");
  response.setHeader("Accept-Ranges", "bytes");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
  response.setHeader("ETag", etag);
  if (request.headers["if-none-match"] === etag) return response.status(304).end();
  let start = 0,
    end = asset.bytes - 1;
  const range = request.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    start = !m ? -1 : m[1] ? Number(m[1]) : Math.max(0, asset.bytes - Number(m[2]));
    if (m?.[1] && m[2]) end = Math.min(Number(m[2]), end);
    if (!m || (!m[1] && !m[2]) || start < 0 || start > end || start >= asset.bytes) {
      response.setHeader("Content-Range", "bytes */" + asset.bytes);
      return response.status(416).end();
    }
    response.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + asset.bytes);
  }
  response.setHeader("Content-Length", end - start + 1);
  response.status(range ? 206 : 200);
  if (request.method === "HEAD") return response.end();
  try {
    await pipeline(createReadStream(join(uploadDir(), name), { start, end }), response);
  } catch (error) {
    if (!request.destroyed && (error as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
  }
}
