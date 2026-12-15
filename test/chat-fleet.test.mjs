import assert from "node:assert/strict";
import test from "node:test";
import { selectChatFleet } from "../src/lib/chat-fleet.ts";

const page = "/arenda-yachty/meridian-381";
const fleet = [
  ["arenda-yachty", "meridian-381", "Яхта Meridian 381", 11, 15999],
  ["arenda-teplohoda", "odissey", "Теплоход «Одиссей»", 25, 12000],
  ["arenda-teplohoda", "siesta", "Теплоход «Сиеста»", 30, 14500],
  ["arenda-yachty", "broward-98", "Яхта Broward 98", 50, 70000],
  ["arenda-catera", "nord", "Катер «Норд»", 7, 7500],
].map(([section, slug, name, capacity, price]) => ({ section, slug, name, capacity, price, href: "/" + section + "/" + slug }));
const first = "Хотим арендовать Meridian 381 на 6 гостей. Сколько человек вмещает яхта, какая цена за час и можно ли заказать сервировку?";
const next = "Нас теперь будет 25 человек. Поместимся на Meridian 381? Если нет, предложи одно подходящее судно и укажи его вместимость.";

test("the open yacht explains the limit, but does not displace a 25-seat match after the group grows", () => {
  const initial = selectChatFleet(fleet, page, [first]);
  assert.equal(initial.guests, 6);
  assert.equal(initial.focus.slug, "meridian-381");
  assert.equal(initial.focus.capacity, 11);
  const changed = selectChatFleet(fleet, page, [first, next]);
  assert.equal(changed.guests, 25);
  assert.equal(changed.focus.slug, "meridian-381");
  assert.deepEqual(changed.choices.map(v => v.slug), ["odissey"]);
  const later = selectChatFleet(fleet, page, [first, next, "А если 12 января?"]);
  assert.equal(later.guests, 25);
  assert.equal(later.choices[0].slug, "odissey");
  assert.ok(later.choices.every(v => v.capacity >= 25));
});

test("rank by the nearest sufficient capacity, then by known price, using the current published fleet", () => {
  const boats = [[50, 9000], [24, 8000], [30, 0], [30, 18000], [30, 12000]]
    .map(([capacity, price], i) => ({ capacity, price, name: "Катер " + i, section: "arenda-catera", href: "/arenda-catera/" + i }));
  const query = ["Нас будет 25. Какие варианты?"];
  const result = selectChatFleet(boats, boats[0].href, query);
  assert.deepEqual(result.choices.map(v => v.price), [12000, 18000, 0]);
  assert.equal(boats[0].capacity, 50);
  assert.equal(selectChatFleet(boats.slice(0, 2), page, query).choices[0].capacity, 50);
  assert.deepEqual(selectChatFleet(boats, page, ["60 чел."]).choices, []);
});

test("an explicit type matters, whereas the previously viewed category is only context", () => {
  const only = selectChatFleet(fleet, page, ["Нас 25, нужна именно яхта."]);
  assert.deepEqual(only.choices.map(v => v.slug), ["broward-98"]);
  const followup = ["Рассматриваем только яхты", "Нас будет 25."];
  assert.equal(selectChatFleet(fleet, page, followup).choices[0].slug, "broward-98");
  assert.equal(selectChatFleet(fleet, page, [...followup, "Теперь любое судно"]).choices[0].slug, "odissey");
  assert.deepEqual(selectChatFleet(fleet, page, ["Только катер на 25 гостей."]).choices, []);
  const flexible = selectChatFleet(fleet, page, ["Ищем яхту на 6 чел.", "Нас будет 25. Какое судно подойдёт?"]);
  assert.equal(flexible.choices[0].slug, "odissey");
  const withoutSize = selectChatFleet(fleet, page, ["Сколько стоит прогулка?"]);
  assert.equal(withoutSize.choices[0].href, page);
});
