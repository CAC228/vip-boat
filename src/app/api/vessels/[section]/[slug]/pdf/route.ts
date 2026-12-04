import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import sharp from "sharp";
import { isFleetSection, vesselDescription } from "@/data/rental";
import { readSite, findVessel } from "@/lib/content";
import { rub } from "@/lib/img";
import { assetInfo, uploadDir } from "@/lib/uploads";
import { responsivePhoto } from "@/lib/media";

export const runtime = "nodejs";

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function GET(_request: Request, { params }: { params: Promise<{ section: string; slug: string }> }) {
  const { section, slug } = await params;
  if (!isFleetSection(section)) return new Response(null, { status: 404 });
  const vessel = await findVessel(section, slug);
  if (!vessel) return new Response(null, { status: 404 });

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(vessel.name + " | Vip Boat");
  doc.setAuthor("Vip Boat");
  const source = await readFile(join(process.cwd(), "public", "fonts", "manrope.ttf"));
  const font = await doc.embedFont(source, { subset: true });
  const page = doc.addPage([595.28, 841.89]);
  const ink = rgb(0.09, 0.18, 0.21);
  const accent = rgb(0.14, 0.35, 0.38);
  const width = 507;
  const left = 44;
  const draw = (value: string, y: number, size: number, color = ink) => page.drawText(value, { x: left, y, font, size, color, maxWidth: width });
  const headline = wrap(vessel.name, font, 32, width);
  const titleSize = headline.length > 2 || headline.some(line => font.widthOfTextAtSize(line, 32) > width) ? 23 : 32;

  draw("VIP BOAT", 780, 16, accent);
  page.drawLine({ start: { x: left, y: 765 }, end: { x: left + width, y: 765 }, thickness: 1, color: accent });
  let y = 714;
  for (const title of wrap(vessel.name, font, titleSize, width).slice(0, 3)) {
    draw(title, y, titleSize);
    y -= titleSize + 6;
  }

  const asset = vessel.images[0] ?? "";
  const variants = responsivePhoto(asset, "");
  const photo = variants?.srcSet.split(", ").at(-1)?.split(" ")[0] || asset;
  const uploaded = photo.startsWith("/uploads/") ? photo.slice("/uploads/".length) : "";
  const coverFile = uploaded && (await assetInfo(uploaded))?.type.startsWith("image/") ? join(uploadDir(), uploaded) :
    /^\/media\/(?:showcase\/)?[\w.-]+\.(?:webp|jpe?g|png)$/i.test(photo) ? join(process.cwd(), "public", photo.slice(1)) : undefined;
  if (coverFile) {
    try {
      const converted = await sharp(coverFile).resize(1014, 480, { fit: "cover" }).jpeg({ quality: 84 }).toBuffer();
      const embedded = await doc.embedJpg(converted);
      page.drawImage(embedded, { x: left, y: y - 245, width, height: 240 });
      y -= 273;
    } catch (error) {
      console.warn("Could not include a photo in the vessel PDF", (error as Error).message);
    }
  }

  draw("от " + rub(vessel.price) + " / час", y, 22, accent);
  y -= 30;
  draw([vessel.length && vessel.length + " м", "до " + vessel.capacity + " гостей"].filter(Boolean).join("  ·  "), y, 14);
  y -= 28;
  if (vessel.configuration) {
    const { buffet, banquet } = vessel.configuration;
    const capacity = [buffet && "Фуршет до " + buffet, banquet && "Банкет до " + banquet].filter(Boolean).join("  ·  ");
    if (capacity) {
      draw(capacity, y, 12);
      y -= 24;
    }
  }
  const description = vesselDescription(vessel);
  const facilities = vessel.amenities.length ? "\n" + vessel.amenities.join("  ·  ") : "";
  const pier = vessel.pier ? "\nБазовый причал — " + vessel.pier.name : "";
  const lines = (description + facilities + pier).split("\n").flatMap(paragraph => wrap(paragraph, font, 12, width));
  const availableLines = Math.floor((y - 112) / 17) + 1;
  for (const [index, line] of lines.slice(0, availableLines).entries()) {
    draw(line + (index === availableLines - 1 && lines.length > availableLines ? "…" : ""), y - index * 17, 12);
  }
  page.drawLine({ start: { x: left, y: 93 }, end: { x: left + width, y: 93 }, thickness: 1, color: accent });
  draw((await readSite()).phone + "  ·  vip-boat.ru", 65, 12, accent);
  const body = new Uint8Array(await doc.save());
  return new Response(body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + vessel.slug + '.pdf"',
      "Cache-Control": "public, max-age=120",
    },
  });
}
