import assert from "node:assert/strict";
import test from "node:test";
import { similarVessels } from "../src/data/fleet-filters.ts";

const yacht = (slug, capacity, tags = [], section = "arenda-yachty") =>
  ({ slug, capacity, tags, section, amenities: [] });

test("related vessels match party size, river use and flybridge and stay in the published category list", () => {
  const river = yacht("river", 11, ["river"]);
  const bridge = yacht("bridge", 11, ["flybridge"]);
  const fleet = [yacht("party", 40, ["river", "flybridge"]), yacht("other-type", 11, ["river"], "arenda-catera"),
    river, yacht("river-12", 12, ["river"]), bridge, yacht("fly-12", 12, ["flybridge"]), yacht("river-10", 10, ["river"])];
  const order = current => similarVessels(current, fleet).map(vessel => vessel.slug);
  assert.deepEqual(order(river), ["river-12", "river-10", "bridge", "fly-12", "party"]);
  assert.deepEqual(order(bridge), ["fly-12", "river", "river-12", "river-10", "party"]);
  assert.deepEqual(order(river), order(river));
  assert.deepEqual(similarVessels(river, [river]), []);
});

test("ships use the same deck configuration as catalog filters and untagged vessels still rank by capacity", () => {
  const ship = (slug, capacity, decks) => ({...yacht(slug, capacity, [], "arenda-teplohoda"), configuration:{decks}});
  const source = ship("source", 100, 2);
  assert.deepEqual(similarVessels(source, [ship("single", 100, 1), ship("large", 300, 2), ship("double", 104, 2)])
    .map(v => v.slug), ["double", "single", "large"]);
  assert.deepEqual(similarVessels(yacht("a", 9), [yacht("far", 12), yacht("near", 10), yacht("exact", 9)])
    .map(v => v.slug), ["exact", "near", "far"]);
});
