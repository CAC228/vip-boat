import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { translationRefusal as refusal } from "../src/lib/translation-check.ts";
import { trustExtraCertificates } from "../src/lib/trusted-ca.ts";

const root = resolve(import.meta.dirname, "..");
const { values: options } = parseArgs({
  options: {
    only: { type: "string" },
    limit: { type: "string" },
    concurrency: { type: "string", default: "1" },
    model: { type: "string" },
    out: { type: "string" },
    cache: { type: "string", default: resolve(root, ".cache/catalog-translations.json") },
    "dry-run": { type: "boolean", default: false },
    upsert: { type: "boolean", default: false },
  },
});

if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));

trustExtraCertificates();
const concurrency = Number(options.concurrency);
if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw new Error("--concurrency должен быть целым числом от 1");

const cyrillic = text => text.match(/[а-яё]/gi)?.length ?? 0;
const languages = {
  en: { label: "английский", strict: "В ответе не должно быть ни одной буквы кириллицы: русские названия улиц, набережных и судов транслитерируй латиницей." },
  zh: { label: "упрощённый китайский", strict: "В ответе не должно быть ни одной буквы кириллицы: русские имена, названия улиц, набережных и судов передай иероглифами по принятой транскрипции или латиницей." },
};
function quality(answer, language, source) {
  if (!answer?.trim() || refusal.test(answer)) return -1;
  if (language === "zh" && cyrillic(source) > 3 && !/[\u4e00-\u9fff]/.test(answer)) return -1;
  return cyrillic(answer);
}
const rules = [
  "Ты профессиональный переводчик сайта VIP Boat об аренде яхт, катеров и теплоходов в Санкт-Петербурге.",
  "Переводи полностью, ничего не добавляй, не сокращай и не пересказывай.",
  "Сохраняй Markdown-разметку (#, **, списки, нумерацию), ссылки и адреса картинок без изменений.",
  "Сохраняй числа, цены, даты, телефоны и единицы измерения. Рубли обозначай как RUB.",
  "Названия судов, моделей и верфей пиши латиницей; если название русское, транслитерируй его.",
  "Адреса, набережные и причалы передавай транслитерацией с переводом типа объекта.",
  "Ответь только переводом, без пояснений, кавычек и вступлений.",
].join("\n");

function readCards() {
  const sql = readFileSync(resolve(root, "prisma/migrations/0005_catalog_source/migration.sql"), "utf8");
  const cards = [];
  for (const match of sql.matchAll(/\('(source-catalog\/[^']+)', \$vipboat\$([\s\S]*?)\$vipboat\$::jsonb, 1\)/g)) {
    const card = JSON.parse(JSON.parse(match[2]));
    cards.push(card);
  }
  return cards.sort((a, b) => a.position - b.position);
}

const cache = existsSync(options.cache) ? JSON.parse(readFileSync(options.cache, "utf8")) : {};
function remember(key, value) {
  cache[key] = value;
  mkdirSync(dirname(options.cache), { recursive: true });
  writeFileSync(options.cache, JSON.stringify(cache, null, 1));
}
const cacheKey = (...parts) => createHash("sha256").update(parts.join("\u0000")).digest("hex");

const scopes = ["GIGACHAT_API_PERS", "GIGACHAT_API_B2B", "GIGACHAT_API_CORP"];
class FatalError extends Error {}

function authorizationKey() {
  const key = process.env.GIGACHAT_AUTH_KEY?.trim().replace(/^["']|["']$/g, "").replace(/^Basic\s+/i, "");
  if (!key) throw new FatalError("GIGACHAT_AUTH_KEY не задан в .env");
  const decoded = /^[A-Za-z0-9+/]+={0,2}$/.test(key) && key.length % 4 === 0 ? Buffer.from(key, "base64").toString("utf8") : "";
  if (!/^[^:\s]+:[^:\s]+$/.test(decoded))
    throw new FatalError("GIGACHAT_AUTH_KEY повреждён: это должна быть строка Base64 от «Client ID:Client Secret» без пробелов, кавычек и угловых скобок. "
      + "Скопируйте ключ авторизации заново в личном кабинете GigaChat API.");
  return key;
}

function scope() {
  const value = (process.env.GIGACHAT_SCOPE || "GIGACHAT_API_PERS").trim();
  if (!scopes.includes(value)) throw new FatalError("GIGACHAT_SCOPE должен быть одним из: " + scopes.join(", "));
  return value;
}

const oauthHints = {
  1: "в GIGACHAT_SCOPE опечатка",
  4: "ключ авторизации не читается, скопируйте его заново",
  5: "не задан GIGACHAT_SCOPE",
  6: "ключ не подходит к версии API, перевыпустите его в личном кабинете",
  7: "ключ выпущен для другой версии API: укажите в GIGACHAT_SCOPE ту, что видна в личном кабинете (PERS, B2B или CORP)",
};

async function errorText(response) {
  const text = await response.text().catch(() => "");
  try {
    const { code, message } = JSON.parse(text);
    return `${code ?? response.status}: ${message ?? text}${oauthHints[code] ? ` (${oauthHints[code]})` : ""}`;
  } catch {
    return text.slice(0, 200) || String(response.status);
  }
}

function retryDelay(response, attempt) {
  const header = Number(response?.headers.get("retry-after"));
  return Number.isFinite(header) && header > 0 ? header * 1000 : Math.min(60_000, 2_000 * 2 ** attempt);
}

let token, tokenRequest;
async function accessToken() {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  tokenRequest ??= (async () => {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(process.env.GIGACHAT_OAUTH_URL || "https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
        method: "POST",
        headers: { Authorization: "Basic " + authorizationKey(), RqUID: randomUUID(), Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ scope: scope() }),
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) {
        const { access_token: value, expires_at: expires } = await response.json();
        token = { value, expires: expires < 1e12 ? expires * 1000 : expires };
        return value;
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 6) {
        await response.body?.cancel();
        await pause(retryDelay(response, attempt));
        continue;
      }
      throw new FatalError(`Токен GigaChat не выдан, HTTP ${response.status} ${await errorText(response)}`);
    }
  })().finally(() => { tokenRequest = undefined; });
  return tokenRequest;
}

const pause = ms => new Promise(done => setTimeout(done, ms));
async function complete(system, text) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = await fetch(process.env.GIGACHAT_COMPLETIONS_URL || "https://api.giga.chat/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + await accessToken(), "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          model: options.model || process.env.GIGACHAT_TRANSLATE_MODEL || "GigaChat-2-Max",
          messages: [{ role: "system", content: system }, { role: "user", content: text }],
          temperature: 0.1, max_tokens: 6000, stream: false,
        }),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (error) {
      if (error instanceof FatalError || attempt >= 6) throw error;
      await pause(retryDelay(undefined, attempt));
      continue;
    }
    if (response.ok) {
      const { choices } = await response.json();
      const answer = choices?.[0]?.message?.content?.trim();
      if (answer) return answer.replace(/^(?:перевод|translation|译文)\s*[:：]\s*/i, "");
      if (attempt >= 3) throw new Error("GigaChat вернул пустой ответ");
      continue;
    }
    if (response.status === 401 && attempt < 3) { token = undefined; await response.body?.cancel(); continue; }
    if ((response.status === 429 || response.status >= 500) && attempt < 8) {
      await response.body?.cancel();
      await pause(retryDelay(response, attempt));
      continue;
    }
    const message = `GigaChat HTTP ${response.status} ${await errorText(response)}`;
    if ([401, 402, 403, 404].includes(response.status)) throw new FatalError(message + (response.status === 402 ? " (закончились токены пакета)" : response.status === 404 ? " (нет такой модели, задайте --model)" : ""));
    throw new Error(message);
  }
}

const vesselTypes = { en: "yacht, motorboat, riverboat, sailing yacht", zh: "游艇、快艇、游船、帆船" };
const chineseTypes = [[/\s+sailing yacht$/i, " 帆船"], [/\s+motorboat$/i, " 快艇"], [/\s+riverboat$/i, " 游船"], [/\s+yacht$/i, " 游艇"]];
async function translateText(text, language, kind = "text") {
  if (!text?.trim()) return text;
  const key = cacheKey(kind, language, text);
  if (cache[key] !== undefined && quality(cache[key], language, text) === 0) return cache[key];
  const base = kind === "vessel"
    ? rules + "\nЭто название судна в каталоге. Переведи его на " + languages[language].label
      + " язык в виде «название модели + тип судна» (" + vesselTypes[language] + "), без слова «аренда» и без кавычек."
      + (language === "en" ? " Пример: «Аренда теплохода «Фицджеральд»» → Fitzgerald riverboat." : " Пример: «Аренда яхты Azimut 62» → Azimut 62 游艇。")
    : rules + "\nПереведи текст пользователя с русского на " + languages[language].label + " язык.";
  let best = cache[key], score = best === undefined ? -1 : quality(best, language, text);
  for (let attempt = 0; attempt < 3 && score !== 0; attempt++) {
    const answer = await complete(attempt ? base + "\n" + languages[language].strict : base, text);
    const value = kind === "vessel" ? answer.replace(/^[«"“]|[»"”]$/g, "") : answer;
    const result = quality(value, language, text);
    if (result >= 0 && (score < 0 || result < score)) { best = value; score = result; }
  }
  if (score < 0) throw new Error(`GigaChat не перевёл фрагмент на ${language} (отказ или пустой ответ): «${text.slice(0, 60)}…». Добавьте перевод карточки в src/data/catalog-translations-manual.json`);
  if (score > 0) throw new Error(`${language}: осталась кириллица (${score} букв): «${best.slice(0, 80)}»`);
  remember(key, best);
  return best;
}

async function vesselName(card, language) {
  if (language === "zh") {
    const english = await translateText(card.name, "en", "vessel");
    const rule = chineseTypes.find(([pattern]) => pattern.test(english));
    if (rule && !cyrillic(english)) return english.replace(rule[0], rule[1]);
  }
  return translateText(card.name, language, "vessel");
}

function chunks(text, size = 2500) {
  const parts = [];
  let current = "";
  for (const paragraph of text.split(/\n{2,}/)) {
    if (current && current.length + paragraph.length + 2 > size) { parts.push(current); current = ""; }
    current = current ? current + "\n\n" + paragraph : paragraph;
  }
  if (current) parts.push(current);
  return parts;
}

async function translateLong(text, language) {
  if (!text?.trim()) return undefined;
  const parts = [];
  for (const part of chunks(text)) parts.push(await translateText(part, language));
  return parts.join("\n\n");
}

async function translateLines(items, language) {
  const good = item => { const value = cache[cacheKey("line", language, item)]; return value !== undefined && quality(value, language, item) === 0; };
  const missing = [...new Set(items.filter(item => item?.trim() && !good(item)))];
  for (let start = 0; start < missing.length; start += 30) {
    const batch = missing.slice(start, start + 30);
    const system = rules + "\nПереведи каждую строку пользователя с русского на " + languages[language].label
      + ` язык. В ответе должно быть ровно ${batch.length} строк в том же порядке, по одной строке перевода на строку исходника, без нумерации. `
      + languages[language].strict;
    const lines = (await complete(system, batch.join("\n"))).split("\n").map(line => line.trim()).filter(Boolean);
    if (lines.length === batch.length) batch.forEach((item, index) => { if (quality(lines[index], language, item) === 0) remember(cacheKey("line", language, item), lines[index]); });
    for (const item of batch) if (!good(item)) remember(cacheKey("line", language, item), await translateText(item, language));
  }
  return items.map(item => cache[cacheKey("line", language, item)] ?? item);
}

const problems = [];
const manualFile = resolve(root, "src/data/catalog-translations-manual.json");
const manual = existsSync(manualFile) ? JSON.parse(readFileSync(manualFile, "utf8")) : {};
async function translateCard(card) {
  const result = { path: "/" + card.section + "/" + card.slug };
  if (manual[result.path]) return { ...result, ...manual[result.path] };
  for (const language of Object.keys(languages)) {
    const vessel = card.section.startsWith("arenda-");
    const copy = {
      name: vessel ? await vesselName(card, language) : (await translateLines([card.name], language))[0],
      description: await translateLong(card.description, language),
      body: await translateLong(card.body, language),
      faq: await translateLong(card.faqRu, language),
      specifications: card.attributes?.length ? await translateLines(card.attributes, language) : undefined,
      amenities: card.amenities?.length ? await translateLines(card.amenities, language) : undefined,
      pier: card.pier?.name ? (await translateLines([card.pier.name], language))[0] : undefined,
    };
    result[language] = Object.fromEntries(Object.entries(copy).filter(([, value]) => value !== undefined));
  }
  return result;
}

async function translateCatalog() {
  let cards = readCards();
  if (options.only) cards = cards.filter(card => options.only.split(",").includes(card.slug));
  if (options.limit) cards = cards.slice(0, Number(options.limit));
  if (!cards.length) throw new Error("No catalog cards found");

  if (options["dry-run"]) {
    const size = cards.reduce((sum, card) => sum + [card.name, card.description, card.body, card.faqRu, ...(card.attributes ?? []), ...(card.amenities ?? []), card.pier?.name]
      .filter(Boolean).join("\n").length, 0);
    console.log(`${cards.length} карточек, ${size} символов русского текста, перевод на ${Object.keys(languages).join(" и ")}.`);
    return;
  }

  const results = Array(cards.length).fill(null);
  let next = 0, done = 0, fatal;
  try {
    authorizationKey();
    scope();
    await accessToken();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  await Promise.all(Array.from({ length: Math.min(cards.length, concurrency) }, async () => {
    while (next < cards.length && !fatal) {
      const index = next++;
      try {
        results[index] = await translateCard(cards[index]);
        console.log(`[${++done}/${cards.length}] ${cards[index].section}/${cards[index].slug}`);
      } catch (error) {
        done++;
        if (error instanceof FatalError) { fatal = error; next = cards.length; }
        problems.push(`${cards[index].section}/${cards[index].slug}: ${error.message}`);
        console.error(`[${done}/${cards.length}] ошибка ${cards[index].section}/${cards[index].slug}: ${error.message}`);
      }
    }
  }));

  if (fatal) {
    console.error("Остановлено: " + fatal.message + `\nГотовые переводы сохранены в ${options.cache}, повторный запуск продолжит с того же места.`);
    process.exitCode = 1;
    return;
  }
  for (const item of results) {
    if (!item) continue;
    for (const language of Object.keys(languages)) {
      const copy = item[language];
      if (!copy?.name?.trim() || !copy.description?.trim()) problems.push(item.path + " " + language + ": нет названия или описания");
      for (const [field, value] of Object.entries(copy ?? {})) {
        const text = [value].flat().join("\n");
        if (refusal.test(text) || cyrillic(text)) problems.push(item.path + " " + language + "." + field + ": проверьте перевод");
      }
    }
  }
  for (const problem of problems) console.warn("! " + problem);
  if (problems.length || results.includes(null)) {
    console.error(`Перевод неполный, миграция не записана. Запустите скрипт ещё раз: готовые части берутся из кэша ${options.cache}.`);
    process.exitCode = 1;
    return;
  }
  return results;
}

const migrations = resolve(root, "prisma/migrations");
function outputPath() {
  if (options.out) return resolve(options.out);
  if (!options.upsert) return resolve(root, ".cache/catalog-translations.sql");
  const next = Math.max(...readdirSync(migrations).map(name => Number(name.match(/^\d+/)?.[0] ?? 0))) + 1;
  return resolve(migrations, String(next).padStart(4, "0") + "_catalog_translations_fix/migration.sql");
}

function writeTranslations(results) {
  const rows = results.map(item => {
    const json = JSON.stringify(item);
    if (json.includes("$vipboat$")) throw new Error("Unexpected delimiter in translation");
    return `  ('source-translation${item.path}', $vipboat$${json}$vipboat$::jsonb, 1)`;
  });
  const out = outputPath();
  mkdirSync(dirname(out), { recursive: true });
  const conflict = options.upsert
    ? "ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, revision = vip_boat_records.revision + 1;"
    : "ON CONFLICT (key) DO NOTHING;";
  writeFileSync(out, "INSERT INTO vip_boat_records (key, payload, revision) VALUES\n" + rows.join(",\n") + "\n" + conflict + "\n", { flag: out.startsWith(migrations + sep) ? "wx" : "w" });
  console.log(`Готово: ${rows.length} карточек, файл ${out}`);
}

const results = await translateCatalog();
if (results) writeTranslations(results);
