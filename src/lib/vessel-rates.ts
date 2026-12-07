export const seasonNames = {
  spring: "Весна · низкий сезон",
  summer: "Лето · средний сезон",
  peak: "Лето · высокий сезон",
  autumn: "Осень · низкий сезон",
} as const;

export type Season = keyof typeof seasonNames;
export type SeasonRate = { from: string; to: string; factor: number };
export type SpecialRate = { label: string; from: string; to: string; price: number };
export type VesselRates = {
  seasons: Record<Season, SeasonRate | null>;
  weekend: number;
  timeBand: { startHour: number; endHour: number; factor: number };
  specialDates: SpecialRate[];
};

export function categoryRates(config: { season: number; peak: number; weekend: number; evening: number }): VesselRates {
  return {
    seasons: {
      spring: null,
      summer: { from: "05-22", to: "09-13", factor: config.season },
      peak: { from: "06-10", to: "07-05", factor: config.peak },
      autumn: null,
    },
    weekend: config.weekend,
    timeBand: { startHour: 18, endHour: 8, factor: config.evening },
    specialDates: [],
  };
}

export function inSeason(day: string, range: SeasonRate) {
  return range.from <= range.to ? day >= range.from && day <= range.to : day >= range.from || day <= range.to;
}

const priority: Season[] = ["peak", "spring", "summer", "autumn"];

export function hourlyRate(base: number, hour: Date, rates: VesselRates) {
  const date = hour.toISOString().slice(0, 10);
  const special = rates.specialDates.find(row => row.from <= date && date <= row.to);
  if (special) return special.price;

  const day = date.slice(5);
  const season = priority.map(key => rates.seasons[key]).find(range => range && inSeason(day, range));
  const weekend = [0, 5, 6].includes(hour.getUTCDay()) ? rates.weekend : 1;
  const { startHour, endHour, factor } = rates.timeBand;
  const h = hour.getUTCHours();
  const withinBand = startHour < endHour ? h >= startHour && h < endHour : h >= startHour || h < endHour;
  return Math.round(base * (season?.factor ?? 1) * weekend * (withinBand ? factor : 1));
}
