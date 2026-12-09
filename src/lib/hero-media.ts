import { responsivePhoto } from "./media";
import { publicMediaUrl, videoSource } from "./media-urls";

const uploaded = /^\/uploads\/[a-f0-9]{64}\.(?:jpg|png|webp|mp4|webm)$/;
const imageFile = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

export function heroMediaType(value: string) {
  if (responsivePhoto(value, "")) return "photo";
  const url = publicMediaUrl(value);
  if (!url) return;
  const path = new URL(url, "https://rentmarine.ru").pathname;
  if (path.startsWith("/uploads/") && !uploaded.test(path)) return;
  if (videoSource(url)?.direct) return "video";
  if (imageFile.test(path)) return "photo";
  // Image delivery services can use extensionless HTTPS paths.
  if (url.startsWith("https://") && !videoSource(url) && !path.split("/").pop()?.includes(".")) return "photo";
}

export function restoreHeroSlide(value: string) {
  const match = /^(\/uploads\/[a-f0-9]{64}\.(?:mp4|webm|jpg|png|webp))([a-z0-9-]+)$/.exec(value);
  return match && responsivePhoto(match[2], "") ? match[1] : value;
}

export function heroPoster(slides: string[]) {
  return slides.find(asset => heroMediaType(asset) === "photo") || "hero";
}
