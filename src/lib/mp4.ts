import type { FileHandle } from "node:fs/promises";

const trackPath = ["moov", "trak", "mdia"];

// MP4 exporters can put the movie index after the media, and use different ftyp brands.
export async function hasMp4Video(file: FileHandle, bytes: number) {
  const window = Buffer.allocUnsafe(8192);
  let windowStart = 0;
  let windowEnd = 0;
  let videoTrack = false;
  let mediaData = false;

  async function scan(start: number, end: number, depth: number): Promise<boolean> {
    let position = start;
    while (position < end) {
      const remaining = end - position;
      if (remaining < 8) return false;
      // 16 bytes cover an extended box header, 12 more cover the handler type.
      const needed = Math.min(28, remaining);
      if (position < windowStart || position + needed > windowEnd) {
        const { bytesRead } = await file.read(window, 0, Math.min(window.length, bytes - position), position);
        if (bytesRead < needed) return false;
        windowStart = position;
        windowEnd = position + bytesRead;
      }
      const offset = position - windowStart;
      const type = window.toString("latin1", offset + 4, offset + 8);
      let size = window.readUInt32BE(offset);
      let header = 8;
      if (size === 1) {
        header = 16;
        if (remaining < header) return false;
        size = Number(window.readBigUInt64BE(offset + 8));
      } else if (size === 0) {
        size = remaining;
      }
      if (size < header || size > remaining) return false;
      const next = position + size;
      if (depth === 0 && type === "mdat" && size > header) {
        mediaData = true;
      } else if (type === trackPath[depth]) {
        if (!(await scan(position + header, next, depth + 1))) return false;
      } else if (depth === trackPath.length && type === "hdlr" && size >= header + 12) {
        const handler = offset + header + 8;
        if (window.toString("latin1", handler, handler + 4) === "vide") videoTrack = true;
      }
      if (videoTrack && mediaData) return true;
      position = next;
    }
    return true;
  }

  return (await scan(0, bytes, 0)) && videoTrack && mediaData;
}
