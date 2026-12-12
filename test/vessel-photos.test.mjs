import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../src/data/imported-catalog.json" with { type: "json" };
import local from "../src/data/imported-images.json" with { type: "json" };
import reviews from "../src/data/fleet-interiors.json" with { type: "json" };
import { sailingExamples } from "../src/data/showcase.ts";
import { cardPreview, catalogInteriors, gallerySelection } from "../src/lib/vessel-photos.ts";

test("each reviewed preview and interior photo belongs to its own source gallery", () => {
  const vessels = catalog.filter(row => row.section.startsWith("arenda-"))
    .map(row => ({ slug: row.slug, images: [...new Set(row.images.map(url => local[url]).filter(Boolean))] }));
  for (const { slug, images } of [...vessels, ...sailingExamples]) {
    const review = reviews[slug];
    assert.ok(review, slug);
    const interiors = catalogInteriors(slug, images);
    assert.deepEqual(interiors, review.interior ?? [], slug);
    const preview = cardPreview(slug, images, interiors);
    assert.ok(preview?.index > 0, slug);
    assert.equal(preview.kind, review.onBoard ? "onBoard" : "interior", slug);
    assert.equal(images[preview.index], review.onBoard ?? interiors[0], slug);
  }
});

test("a manager can change or remove the preview without selecting the cover or a missing photo", () => {
  const slug = "meridian-381";
  const images = ["meridian-381", "meridian-381-salon-3", "meridian-381-salon"];
  const selection = [images[0], "/uploads/removed.webp", "/media/meridian-381-salon-480.webp", images[2], images[1]];
  assert.deepEqual(gallerySelection(images, selection), [images[0], images[2], images[1]]);
  assert.deepEqual(cardPreview(slug, images, selection), { index: 2, kind: "interior" });
  assert.deepEqual(cardPreview(slug, images, [images[1]]), { index: 1, kind: "interior" });
  assert.equal(cardPreview(slug, images, []), undefined);
  assert.equal(cardPreview(slug, images, [images[0]]), undefined);
  assert.equal(cardPreview("nord", ["nord", "/uploads/custom.webp"], []), undefined);
  const updated = ["nord", reviews.nord.onBoard, "/uploads/custom.webp"];
  assert.deepEqual(cardPreview("nord", updated, [updated[2]]), { index: 2, kind: "interior" });
});
