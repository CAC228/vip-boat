import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCalculator, estimateRental, minimumHours, moscowRentalTime, nextRentalStart } from "../src/lib/estimate.ts";
import { elevatedHour, categoryRates } from "../src/lib/vessel-rates.ts";

const vessel = { price: 23_000, capacity: 50, configuration: { banquet: 35, buffet: 50 } };
const selection = { date: "2027-06-17", hour: 16, hours: 2, guests: 8, catering: "none", extras: [] };

test("charters start at the next St Petersburg hour across days and years", () => {
  assert.equal(moscowRentalTime(new Date("2026-12-31T20:59:59Z")).date, "2026-12-31");
  assert.equal(moscowRentalTime(new Date("2026-12-31T21:00:00Z")).date, "2027-01-01");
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

test("vessel seasons recur, peak wins, and every hour uses its own date and time band", () => {
  const rates = {
    seasons: {
      spring: { from: "03-01", to: "05-20", factor: .8 },
      summer: { from: "05-21", to: "09-10", factor: 1.2 },
      peak: { from: "06-18", to: "06-24", factor: 1.6 },
      autumn: { from: "09-11", to: "11-20", factor: .9 },
    },
    weekend: 1, timeBand: { startHour: 21, endHour: 7, factor: 1.3 },
    specialDates: [{ label: "Праздник", from: "2027-05-09", to: "2027-05-10", price: 18000 }],
  };
  const config = { ...defaultCalculator, rentalRates: rates };
  const hire = (date, hour = 12, hours = 1) =>
    estimateRental({ price: 10000, capacity: 10 }, { ...selection, date, hour, hours }, config).hire;
  for (const [date, expected] of [
    ["2027-03-01",8000], ["2027-05-20",8000], ["2027-05-21",12000],
    ["2027-06-18",16000], ["2028-06-24",16000], ["2028-06-25",12000],
    ["2027-09-11",9000], ["2027-11-20",9000], ["2027-11-21",10000],
    ["2027-05-09",18000], ["2028-05-09",8000],
  ]) assert.equal(hire(date), expected, date);
  assert.equal(hire("2027-05-08", 23, 2), 10400 + 18000);
  assert.equal(hire("2027-05-10", 23, 2), 18000 + 10400);
  assert.equal(hire("2027-05-11", 6, 2), 10400 + 8000);
  assert.equal(hire("2027-05-11", 20, 2), 8000 + 10400);
  rates.seasons.spring = { from: "12-20", to: "02-29", factor: .7 };
  rates.timeBand = { startHour: 10, endHour: 16, factor: 1.5 };
  assert.equal(hire("2027-12-31", 23, 2), 14000);
  assert.equal(hire("2028-02-29", 15, 2), 10500 + 7000);
  rates.weekend = 2;
  assert.equal(hire("2027-05-09", 12), 18000);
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

test("minimum duration depends on the start time, weekdays and season", () => {
  const config = {
    ...defaultCalculator, minHours: 1,
    minHoursRules: [
      { days: "weekend", period: "any", fromHour: 0, toHour: 24, hours: 4 },
      { days: "all", period: "any", fromHour: 17, toHour: 8, hours: 4 },
      { days: "all", period: "peak", fromHour: 10, toHour: 15, hours: 2 },
      { days: "all", period: "peak", fromHour: 15, toHour: 18, hours: 3 },
    ],
  };
  assert.equal(minimumHours(config, "2027-03-03", 12), 1);
  assert.equal(minimumHours(config, "2027-03-05", 12), 4);
  assert.equal(minimumHours(config, "2027-03-03", 19), 4);
  assert.equal(minimumHours(config, "2027-03-03", 6), 4);
  assert.equal(minimumHours(config, "2027-06-16", 11), 2);
  assert.equal(minimumHours(config, "2027-06-16", 16), 3);
  assert.equal(minimumHours(config, "2027-06-16", 17), 4);
  assert.equal(estimateRental(vessel, { ...selection, date: "2027-03-05", hour: 12, hours: 3 }, config), null);
  assert.ok(estimateRental(vessel, { ...selection, date: "2027-03-05", hour: 12, hours: 4 }, config));
});

test("category calendars set season dates, evening start and shared events", () => {
  const rates = {
    seasons: { spring: null, summer: { from: "05-01", to: "09-30", factor: 1.2 }, peak: null, autumn: null },
    weekend: 1, timeBand: { startHour: 17, endHour: 8, factor: 1.5 },
    specialDates: [
      { label: "ПМЭФ", from: "2027-06-02", to: "2027-06-05", factor: 2 },
      { label: "Алые паруса", from: "2027-06-26", to: "2027-06-26", price: 99_000 },
    ],
  };
  const config = { ...defaultCalculator, rates };
  const day = { ...selection, date: "2027-05-12", hour: 12, hours: 1 };
  assert.equal(estimateRental(vessel, day, config).hire, 27_600);
  assert.equal(estimateRental(vessel, { ...day, hour: 17 }, config).hire, 41_400);
  assert.equal(estimateRental(vessel, { ...day, date: "2027-06-03" }, config).hire, 46_000);
  assert.equal(estimateRental(vessel, { ...day, date: "2027-06-26" }, config).hire, 99_000);
  assert.equal(elevatedHour("2027-05-12", 12, categoryRates(config)), false);
  assert.equal(elevatedHour("2027-05-12", 18, categoryRates(config)), true);
  assert.equal(elevatedHour("2027-06-26", 12, categoryRates(config)), true);
  assert.equal(categoryRates(defaultCalculator).timeBand.startHour, 18);
});

test("riverboats need at least 4 hours on Friday to Sunday and in the evening by default", async () => {
  const { minimumHours, riverboatMinHours, defaultCalculator } = await import("../src/lib/estimate.ts");
  const config = { ...defaultCalculator, minHoursRules: riverboatMinHours };
  assert.equal(minimumHours(config, "2027-06-02", 12), defaultCalculator.minHours);
  assert.equal(minimumHours(config, "2027-06-02", 17), defaultCalculator.minHours);
  assert.equal(minimumHours(config, "2027-06-02", 18), 4);
  assert.equal(minimumHours(config, "2027-06-02", 7), 4);
  assert.equal(minimumHours(config, "2027-06-04", 12), 4);
});
