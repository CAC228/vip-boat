import reviews from "../data/fleet-interiors.json" with { type: "json" };
import { photoKey } from "./media.ts";

const reviewed: Record<string, { interior?: string[]; onBoard?: string }> = reviews;

export function gallerySelection(images: string[], selection: string[] = []) {
  const available = new Map(images.map(asset => [photoKey(asset), asset]));
  const keys = new Set(selection.map(photoKey));
  return Array.from(keys).flatMap(key => available.get(key) ?? []);
}

export function catalogInteriors(slug: string, images: string[], defaults?: string[]) {
  return gallerySelection(images, reviewed[slug] ? reviewed[slug].interior : defaults);
}

export function cardPreview(slug: string, images: string[], interiors?: string[]) {
  const interior = gallerySelection(images, interiors).find(asset => asset !== images[0]);
  if (interior) return { index: images.indexOf(interior), kind: "interior" as const };

  const onBoard = reviewed[slug]?.onBoard;
  const index = onBoard ? images.findIndex(asset => photoKey(asset) === onBoard) : -1;
  if (index > 0) return { index, kind: "onBoard" as const };
}
