import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCalculator, estimateRental, nextRentalStart } from "../src/lib/estimate.ts";

const vessel = { price: 23_000, capacity: 50, configuration: { banquet: 35, buffet: 50 } };
const selection = { date: "2027-06-17", hour: 16, hours: 2, guests: 8, catering: "none", extras: [] };

test("charters start at the next St Petersburg hour across days and years", () => {
  assert.deepEqual(nextRentalStart(new Date("2026-12-04T10:27:12Z")), { date: "2026-12-04", hour: 14 });
  assert.deepEqual(nextRentalStart(new Date("2026-12-31T20:45:00Z")), { date: "2027-01-01", hour: 0 });
  assert.deepEqual(nextRentalStart(new Date("2026-12-31T21:00:00Z")), { date: "2027-01-01", hour: 1 });
});

test("banquet uses the seated capacity, while buffet uses its own limit", () => {
  assert.equal(estimateRental(vessel, { ...selection, catering: "banquet", guests: 36 }), null);
  assert.equal(estimateRental(vessel, { ...selection, catering: "banquet", guests: 35 }).food, 112_000);
  assert.equal(estimateRental(vessel, { ...selection, catering: "buffet", guests: 50 }).food, 110_000);
});

test("each rental hour uses the day and time it falls in", () => {
  const beforeFriday = estimateRental(vessel, { ...selection, hour: 23 });
  assert.equal(beforeFriday.hire, 38_640 + 42_504);
  const evening = estimateRental(vessel, { ...selection, hour: 17 });
  assert.equal(evening.hire, 34_500 + 38_640);
});

test("minimum catering charge and optional service appear once in the total", () => {
  const quote = estimateRental(vessel, { ...selection, catering: "buffet", extras: ["serving", "serving"] });
  assert.equal(quote.food, 20_000);
  assert.equal(quote.extras.length, 1);
  assert.equal(quote.total, 69_000 + 20_000 + 5_000);
});

test("invalid calendar dates, durations and guest counts cannot produce an estimate", () => {
  for (const change of [{ date: "" }, { date: "2027-02-29" }, { hour: 24 }, { hours: 0 }, { hours: 13 }, { guests: 51 }]) {
    assert.equal(estimateRental(vessel, { ...selection, ...change }), null);
  }
});

test("each category charges its services by booking, rental hour or guest", () => {
  const profile = { ...defaultCalculator, minHours: 3, maxHours: 6, buffetEnabled: false,
    extras: [
      {id:"guide", label:"Гид", price:1200, enabled:true, unit:"hour"},
      {id:"blanket", label:"Плед", price:300, enabled:true, unit:"guest"},
      {id:"flowers", label:"Цветы", price:400, enabled:true, unit:"booking"},
      {id:"music", label:"Музыка", price:900, enabled:false, unit:"booking"},
    ],
  };
  const trip = {...selection,date:"2027-01-11",hour:12,hours:3,guests:4,extras:["guide","blanket","flowers"]};
  const result = estimateRental({price:7000,capacity:6},trip,profile);
  assert.deepEqual(result.extras.map(({id,quantity,price}) => [id,quantity,price]), [["guide",3,3600],["blanket",4,1200],["flowers",1,400]]);
  assert.equal(result.total,26200);
  for (const invalid of [{hours:2},{hours:7},{catering:"buffet"},{extras:["music"]},{extras:["decor"]}]) {
    assert.equal(estimateRental(vessel,{...trip,...invalid},profile),null);
  }
  assert.equal(estimateRental(vessel,trip),null);
});
