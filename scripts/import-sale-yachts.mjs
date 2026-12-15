import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";

const root = resolve(dirname(new URL(import.meta.url).pathname), "..");
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", default: resolve(root, "prisma/migrations/0007_sale_yachts/migration.sql") },
    media: { type: "string", default: resolve(root, "public/media/sale") },
    translations: { type: "string", default: resolve(root, "scripts/translations/sale-yachts.json") },
    concurrency: { type: "string", default: "4" },
  },
});
if (!positionals[0]) {
  console.error("Укажите файл с яхтами: npm run sale:import -- путь/к/yachts.json");
  process.exit(1);
}

const source = JSON.parse(readFileSync(resolve(positionals[0]), "utf8"));
const translations = existsSync(options.translations) ? JSON.parse(readFileSync(options.translations, "utf8")) : {};
const languages = ["en", "zh"];

const countries = {
  "Италия": ["Italy", "意大利"], "Польша": ["Poland", "波兰"], "Великобритания": ["United Kingdom", "英国"], "Франция": ["France", "法国"],
  "Германия": ["Germany", "德国"], "Нидерланды": ["Netherlands", "荷兰"], "Турция": ["Turkey", "土耳其"], "США": ["USA", "美国"],
  "Испания": ["Spain", "西班牙"], "Монако": ["Monaco", "摩纳哥"], "Хорватия": ["Croatia", "克罗地亚"], "Греция": ["Greece", "希腊"],
  "ОАЭ": ["UAE", "阿联酋"], "Тайвань": ["Taiwan", "台湾"], "Китай": ["China", "中国"], "Россия": ["Russia", "俄罗斯"],
};
const terms = {
  "Полуводоизмещающий": ["Semi-displacement", "半排水型"], "Водоизмещающий": ["Displacement", "排水型"], "Глиссирующий": ["Planing", "滑行型"],
  "Нижняя палуба": ["Lower deck", "下层甲板"], "Главная палуба": ["Main deck", "主甲板"], "Верхняя палуба": ["Upper deck", "上层甲板"],
  "Стеклопластик": ["GRP", "玻璃钢"], "Алюминий": ["Aluminium", "铝合金"], "Сталь": ["Steel", "钢"], "Карбон": ["Carbon", "碳纤维"], "Дерево": ["Wood", "木材"],
  "Валовая линия": ["Shaft drive", "轴传动"], "Водомет": ["Waterjet", "喷水推进"], "Поворотно-откидная колонка": ["Sterndrive", "艉驱"],
  "Гироскоп": ["Gyro stabiliser", "陀螺稳定器"], "Плавниковые стабилизаторы": ["Fin stabilisers", "鳍式稳定器"], "Нет": ["None", "无"],
  "Флайбридж": ["Flybridge", "飞桥"], "Сандек": ["Sundeck", "日光甲板"], "Профиль": ["Profile", "侧视图"], "Палуба": ["Deck", "甲板"],
};
const units = {
  m: [" м", " m", " 米"], nm: [" миль", " nm", " 海里"], kn: [" уз", " kn", " 节"], l: [" л", " l", " 升"], t: [" т", " t", " 吨"], none: ["", "", ""],
};
const specs = [
  ["builder_model", ["Верфь и модель", "Builder and model", "船厂与型号"], "text"],
  ["year_built", ["Год постройки", "Year built", "建造年份"], "year"],
  ["delivery_year", ["Год сдачи", "Delivery year", "交付年份"], "year"],
  ["length_m", ["Длина", "Length", "长度"], "m"],
  ["waterline_length_m", ["Длина по ватерлинии", "Waterline length", "水线长度"], "m"],
  ["hull_type", ["Тип корпуса", "Hull type", "船体类型"], "text"],
  ["beam_m", ["Ширина", "Beam", "船宽"], "m"],
  ["draft_m", ["Осадка", "Draft", "吃水"], "m"],
  ["range_nm", ["Запас хода", "Range", "续航"], "nm"],
  ["tonnage", ["Валовая вместимость", "Gross tonnage", "总吨位"], "text"],
  ["class", ["Класс", "Class", "船级"], "text"],
  ["guests", ["Гостей", "Guests", "客人"], "none"],
  ["cabins", ["Каюты, гости + экипаж", "Cabins, guests + crew", "舱室（客人＋船员）"], "text"],
  ["berths", ["Спальные места, гости + экипаж", "Berths, guests + crew", "床位（客人＋船员）"], "text"],
  ["heads", ["Санузлы, гости + экипаж", "Heads, guests + crew", "卫生间（客人＋船员）"], "text"],
  ["crew", ["Экипаж", "Crew", "船员"], "none"],
  ["master_cabin", ["Мастер-каюта", "Master cabin", "主人舱"], "text"],
  ["exterior_design", ["Дизайн экстерьера", "Exterior design", "外观设计"], "text"],
  ["interior_design", ["Дизайн интерьера", "Interior design", "内饰设计"], "text"],
  ["hull", ["Корпус", "Hull", "船体材料"], "text"],
  ["superstructure", ["Надстройка", "Superstructure", "上层建筑"], "text"],
  ["engines", ["Двигатели", "Engines", "发动机"], "text"],
  ["drive", ["Привод", "Drive", "推进方式"], "text"],
  ["engine_hours", ["Моточасы", "Engine hours", "发动机工作时间"], "none"],
  ["max_speed_kn", ["Максимальная скорость", "Top speed", "最高航速"], "kn"],
  ["cruise_speed_kn", ["Крейсерская скорость", "Cruising speed", "巡航速度"], "kn"],
  ["fuel_l", ["Топливо", "Fuel", "燃油舱"], "l"],
  ["fresh_water_l", ["Пресная вода", "Fresh water", "淡水舱"], "l"],
  ["grey_water_l", ["Серая вода", "Grey water", "灰水舱"], "l"],
  ["black_water_l", ["Чёрная вода", "Black water", "黑水舱"], "l"],
  ["displacement", ["Водоизмещение", "Displacement", "排水量"], "t"],
  ["stabilization", ["Стабилизация", "Stabilisation", "减摇系统"], "text"],
];
const status = [["Статус", "Status", "状态"], ["Строится на верфи", "New build at the shipyard", "船厂在建"]];
const onRequest = ["Цена по запросу", "Price on request", "价格面议"];
const cyrillic = /[а-яё]/i;

function number(value, index) {
  const parsed = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  if (!Number.isFinite(parsed)) return undefined;
  if (index === 0) return parsed.toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/ /g, " ");
  return parsed.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function value(raw, kind, index) {
  if (raw === null || raw === undefined || raw === "") return undefined;
  if (kind === "year") return String(raw);
  if (kind === "text") {
    const text = String(raw).trim();
    if (index === 0) return text;
    const known = terms[text] ?? countries[text];
    if (known) return known[index - 1];
    const converted = text.replace(/л\.\s?с\./g, index === 1 ? "hp" : "马力");
    return cyrillic.test(converted) ? undefined : converted;
  }
  const formatted = number(raw, index);
  return formatted && formatted + units[kind][index];
}

function specification(yacht, index) {
  const lines = [];
  for (const [key, labels, kind] of specs) {
    const text = value(yacht.specs?.[key], kind, index);
    if (text) lines.push(labels[index] + " — " + text);
  }
  if (yacht.year_note) lines.splice(3, 0, status[0][index] + " — " + status[1][index]);
  return lines;
}

function meta(yacht, index) {
  const country = index === 0 ? yacht.country : countries[yacht.country]?.[index - 1];
  return [yacht.builder, number(yacht.length_m, index) + units.m[index], yacht.year, country].filter(Boolean).join(" / ");
}

function price(yacht, index) {
  if (!yacht.price_eur) return onRequest[index];
  return "€" + (index === 0 ? number(yacht.price_eur, 0) : number(yacht.price_eur, 1));
}

function slugOf(yacht) {
  const slug = new URL(yacht.url).pathname.split("/").filter(Boolean).pop()?.toLowerCase().replace(/[^a-z0-9-]/g, "-");
  if (!slug) throw new Error("Не удалось получить адрес яхты " + yacht.name);
  return slug;
}

const pause = ms => new Promise(done => setTimeout(done, ms));
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "User-Agent": "VipBoat media import" } });
      if (!response.ok) throw Object.assign(new Error("HTTP " + response.status), { status: response.status });
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt >= 4 || error.status === 404) throw new Error(`Не удалось скачать ${url}: ${error.message}`);
      await pause(1500 * attempt);
    }
  }
}

async function image(url, folder, name) {
  mkdirSync(folder, { recursive: true });
  const existing = readdirSync(folder).find(file => new RegExp("^" + name + "-\\d+x\\d+\\.webp$").test(file));
  if (existing) return existing;
  const picture = sharp(await download(url), { failOn: "error" }).rotate();
  const full = await picture.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const file = `${name}-${full.info.width}x${full.info.height}.webp`;
  if (full.info.width > 480) await picture.clone().resize({ width: 480 }).webp({ quality: 78 }).toFile(resolve(folder, name + "-480.webp"));
  writeFileSync(resolve(folder, file), full.data);
  return file;
}

async function run(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, limit) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  }));
  return results;
}

const records = [];
const problems = [];
for (const yacht of source.yachts ?? []) {
  const slug = slugOf(yacht);
  const folder = resolve(options.media, slug);
  const publicPath = file => "/media/sale/" + slug + "/" + file;
  const photos = [...(yacht.photos ?? [])].sort((a, b) => a.order - b.order);
  const jobs = [
    () => image(yacht.cover ?? photos[0]?.url, folder, "cover"),
    ...photos.map((photo, index) => () => image(photo.url, folder, String(index + 1).padStart(2, "0"))),
    ...(yacht.deck_plans ?? []).map((plan, index) => () => image(plan.url, folder, "plan-" + (index + 1))),
  ];
  let files;
  try {
    files = await run(jobs, Number(options.concurrency));
  } catch (error) {
    problems.push(`${yacht.name}: ${error.message}`);
    continue;
  }
  const [cover, ...rest] = files.map(publicPath);
  const gallery = rest.slice(0, photos.length);
  const plans = rest.slice(photos.length);
  const translated = translations[slug] ?? {};
  const localized = Object.fromEntries(languages.map((language, i) => {
    const description = translated[language];
    if (!description) problems.push(`${yacht.name}: нет перевода описания на ${language}, добавьте его в ${options.translations}`);
    return [language, {
      name: yacht.name,
      meta: meta(yacht, i + 1),
      price: price(yacht, i + 1),
      ...(description && { description: description.join("\n\n") }),
      specifications: specification(yacht, i + 1),
    }];
  }));
  records.push({
    slug, published: true, category: "motor-yachts",
    name: yacht.name, meta: meta(yacht, 0), price: price(yacht, 0), image: cover, href: "/prodazha-yacht/" + slug,
    builder: yacht.builder, model: yacht.model, year: yacht.year, length: yacht.length_m, ...(yacht.price_eur && { priceEur: yacht.price_eur }),
    description: (yacht.description ?? []).join("\n\n"),
    specifications: specification(yacht, 0),
    photos: gallery,
    interiorPhotos: gallery.filter((_, index) => photos[index].section === "interior"),
    deckPlans: (yacht.deck_plans ?? []).map((plan, index) => {
      const known = terms[plan.label];
      return { title: plan.label, ...(known && { titleEn: known[0], titleZh: known[1] }), photo: plans[index] };
    }),
    ...(yacht.video && { videoLink: yacht.video }),
    ...localized,
  });
  console.log(`${yacht.name}: ${files.length} изображений`);
}

for (const problem of problems) console.warn("! " + problem);
if (problems.some(problem => problem.includes("Не удалось скачать"))) {
  console.error("Миграция не записана: не все изображения скачались. Запустите скрипт ещё раз, готовые файлы пропускаются.");
  process.exit(1);
}
const rows = records.map(record => {
  const json = JSON.stringify(record);
  if (json.includes("$vipboat$")) throw new Error("Unexpected delimiter");
  return `  ('catalog-sales/${record.slug}', $vipboat$${json}$vipboat$::jsonb, 1)`;
});
mkdirSync(dirname(options.out), { recursive: true });
writeFileSync(options.out, "INSERT INTO vip_boat_records (key, payload, revision) VALUES\n" + rows.join(",\n") + "\nON CONFLICT (key) DO NOTHING;\n");
console.log(`Готово: ${records.length} яхт, миграция ${options.out}`);
