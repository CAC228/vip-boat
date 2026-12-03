import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { documents } from "@/data/editorial";
import { vesselFilters } from "@/data/fleet-filters";
import { languages, localized } from "@/data/locale";
import { isFleetSection } from "@/data/rental";
import type { VesselDeckPlan, VesselDescriptionBlock } from "@/data/types";
import { findVessel, fleetPaths, readMediaSettings, readPartners, readSailing, readVesselMedia, type MediaSettings, type Partner, type SailingListing, type VesselMedia } from "@/lib/content";
import { httpsUrl, publicMediaUrl, videoSource } from "@/lib/media-urls";
import { responsivePhoto } from "@/lib/media";
import { listJson, writeJson } from "@/lib/store";
import { readUrlEncoded } from "@/lib/urlencoded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const editorScript = `document.addEventListener("click", event => {
  const control = event.target instanceof Element ? event.target.closest("button[data-editor-action]") : null;
  const editor = control?.closest("[data-editor]");
  if (!editor) return;
  if (control.dataset.editorAction === "add") {
    const row = editor.querySelector("template").content.cloneNode(true);
    const input = row.querySelector("input");
    editor.querySelector("[data-editor-rows]").append(row);
    input.focus();
  } else {
    control.closest("[data-editor-row]").remove();
    editor.querySelector("button[data-editor-action='add']").focus();
  }
});
const invalidTable = document.querySelector("textarea[data-error-line]");
if (invalidTable) {
  const index = Number(invalidTable.dataset.errorLine) - 1;
  const lines = invalidTable.value.split("\\n");
  const start = lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
  invalidTable.focus();
  invalidTable.setSelectionRange(start, start + lines[index].length);
  invalidTable.scrollTop = index * parseFloat(getComputedStyle(invalidTable).lineHeight);
}`;
const scriptHash = createHash("sha256").update(editorScript).digest("base64");
const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": `default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'`,
};
const documentKeys = Object.keys(documents);
const menuNames = { banquet: "Банкетное меню", reception: "Фуршетное меню", lunch: "Меню обедов" };
const safeSlug = /^[a-z0-9][a-z0-9-]{0,62}$/;
const maxBody = 256 * 1024;

type Lead = {
  id: string;
  createdAt: string;
  name: string;
  contact: string;
  message: string;
  estimate?: string;
  campaign?: Record<string, string>;
  boat?: Record<string, string>;
};

type BlockInput = Omit<VesselDescriptionBlock, "table"> & { table?: string };

class InvalidInput extends Error {
  constructor(message: string, readonly table?: { blockIndex: number; line?: number }) {
    super(message);
  }
}

const escape = (value: string | number | undefined) => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
const hash = (value: string) => createHash("sha256").update(value).digest();

function authorize(request: Request) {
  const password = process.env.VIP_BOAT_ADMIN_PASSWORD;
  if (!password) return new Response("Administration is disabled", { status: 503, headers });
  const auth = request.headers.get("authorization") ?? "";
  const supplied = auth.startsWith("Basic ") ? Buffer.from(auth.slice(6), "base64").toString("utf8") : "";
  if (!timingSafeEqual(hash("admin:" + password), hash(supplied))) {
    return new Response("Authentication required", { status: 401, headers: { ...headers, "WWW-Authenticate": 'Basic realm="Vip Boat", charset="UTF-8"' } });
  }
}

function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return host === request.headers.get("host") || host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function page(title: string, content: string, status = 200) {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} | Vip Boat</title>
  <style>
    *{box-sizing:border-box}body{max-width:980px;margin:0 auto;padding:24px 16px 70px;background:#f2f6f5;color:#172e35;font:16px/1.5 system-ui,sans-serif}
    section{margin:18px 0;padding:clamp(12px,3vw,26px);background:white;border:1px solid #c7d4d1}h1,h2,h3,p{margin:0 0 12px}
    nav,.options{display:flex;flex-wrap:wrap;gap:12px}a{color:#245861;text-underline-offset:3px}label{min-width:0;display:grid;gap:3px;font-size:14px}
    input,textarea,select,button{width:100%;min-height:44px;padding:8px;font:inherit;color:inherit;background:white;border:1px solid #9cadab}
    textarea{min-height:70px;resize:vertical}button{width:fit-content;background:#245861;color:white;cursor:pointer;margin-top:8px}
    form{display:grid;gap:10px}fieldset{margin:0;border:1px solid #9cadab;padding:8px;min-width:0}.options label{display:flex;align-items:center;gap:6px}
    input[type=checkbox]{width:17px;min-height:17px;accent-color:#245861}.columns{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr))}
    .saved{padding:10px 12px;margin:15px 0;background:#dceee7}details+details{margin-top:7px}article{padding:9px 0;border-bottom:1px solid #c7d4d1;overflow-wrap:anywhere}
    .form-error{padding:9px 12px;margin:0;background:#fff0eb;color:#822c20}.field-error{font-size:14px;color:#822c20;margin:0}
    textarea[name="blockTable"]{min-height:106px;white-space:pre;overflow-wrap:normal}
    textarea[aria-invalid="true"]{border:2px solid #a93c2d;scroll-margin-block:20px}
    [data-editor-rows]{display:grid;gap:12px}[data-editor-row]{display:grid;gap:9px;padding:12px;background:#f2f6f5;border:1px solid #c7d4d1}
    button[data-editor-action="remove"]{background:white;color:#1e555e;margin:0}fieldset>p{font-size:14px;color:#3c5156}
    pre{white-space:pre-wrap;overflow-wrap:anywhere}
  </style><main><h1>${escape(title)}</h1>${content}</main></html>`, { headers, status });
}

const input = (name: string, label: string, value?: string | number, attributes = "") =>
  `<label>${escape(label)}<input name="${name}" value="${escape(value)}" ${attributes}></label>`;
const textArea = (name: string, label: string, value?: string, maxLength = 4000, attributes = "") =>
  `<label>${escape(label)}<textarea name="${name}" maxlength="${maxLength}" ${attributes}>\n${escape(value)}</textarea></label>`;
const formStart = (action: string, extra = "", destination = "/admin") =>
  `<form action="${escape(destination)}" method="post"><input type="hidden" name="action" value="${action}">${extra}`;
const save = "<button type=\"submit\">Сохранить</button></form>";
const option = (value: string, label: string, current?: string) =>
  `<option value="${escape(value)}"${value === current ? " selected" : ""}>${escape(label)}</option>`;

function blockRow(block: BlockInput = {}, error?: InvalidInput) {
  const line = error?.table?.line;
  const invalid = error ? 'aria-invalid="true" aria-describedby="table-error" autofocus' +
    (line ? ` data-error-line="${line}"` : "") : "";
  return `<div data-editor-row>
    ${input("blockTitle", "Заголовок блока", block.title, 'maxlength="160"')}
    ${textArea("blockText", "Текст", block.text, 5000)}
    ${input("blockPhoto", "Ссылка на фото блока", block.photo, 'maxlength="800"')}
    ${textArea("blockTable", "Таблица", block.table, 6000, invalid)}
    ${error ? `<p class="field-error" id="table-error">${escape(error.message)}</p>` : ""}
    <button type="button" data-editor-action="remove">Удалить блок</button>
  </div>`;
}

function planRow(plan?: VesselDeckPlan) {
  return `<div data-editor-row>
    <div class="columns">
      ${input("planTitle", "Название палубы или вида", plan?.title, 'maxlength="80"')}
      ${input("planPhoto", "Ссылка на схему", plan?.photo, 'maxlength="800"')}
    </div>
    <button type="button" data-editor-action="remove">Удалить схему</button>
  </div>`;
}

function vesselEditors(record?: VesselMedia, draft?: URLSearchParams, error?: InvalidInput) {
  let descriptionBlocks: BlockInput[] = record?.descriptionBlocks?.map(({ table, ...block }) => ({
    ...block, table: table?.map(row => row.join("\t")).join("\n"),
  })) ?? [];
  let deckPlans = record?.deckPlans ?? [];
  const submitted = draft?.get("layoutEditor") === "1";
  if (submitted) {
    const texts = draft.getAll("blockText");
    const photos = draft.getAll("blockPhoto");
    const tables = draft.getAll("blockTable");
    descriptionBlocks = draft.getAll("blockTitle").map((title, index) => ({
      title, text: texts[index], photo: photos[index], table: tables[index],
    }));
    const planPhotos = draft.getAll("planPhoto");
    deckPlans = draft.getAll("planTitle").map((title, index) => ({ title, photo: planPhotos[index] ?? "" }));
  }
  const blocks = descriptionBlocks.map((block, index) => blockRow(block, index === error?.table?.blockIndex ? error : undefined)).join("");
  const plans = deckPlans.map(planRow).join("");
  return `<input type="hidden" name="layoutEditor" value="1">
    <fieldset data-editor><legend>Блоки описания</legend>
      <p>Разделяйте абзацы пустой строкой. Для таблицы укажите заголовки в первой строке и разделите столбцы знаком |. Можно вставить ячейки из электронной таблицы.</p>
      <div data-editor-rows>${submitted ? blocks : blocks || blockRow()}</div><template>${blockRow()}</template>
      <button type="button" data-editor-action="add">Добавить блок</button>
    </fieldset>
    <fieldset data-editor><legend>Планировка судна</legend>
      <div data-editor-rows>${submitted ? plans : plans || planRow()}</div><template>${planRow()}</template>
      <button type="button" data-editor-action="add">Добавить схему</button>
    </fieldset>`;
}

async function renderAdmin(params: URLSearchParams, submission?: { values: URLSearchParams; error: InvalidInput }) {
  const [vessels, mediaEntries, partners, sailing, media, leads] = await Promise.all([
    fleetPaths(), readVesselMedia(), readPartners(), readSailing(), readMediaSettings(), listJson<Lead>("leads", 100),
  ]);
  const requested = submission?.values.get("slug") ?? params.get("boat");
  const boat = vessels.find(item => item.slug === requested) || vessels[0];
  const draft = requested === boat.slug ? submission?.values : undefined;
  const formError = submission?.error;
  const savedMedia = mediaEntries.find(item => item.slug === boat.slug);
  const published = await findVessel(boat.section, boat.slug);
  const inside = new Set(published?.interiorImages);
  const photoLines = (photos: string[] = []) => photos.map(asset => publicMediaUrl(asset) ?? responsivePhoto(asset, "")?.src ?? asset).join("\n");
  const tagOptions = isFleetSection(boat.section) ? vesselFilters[boat.section] : [];
  const selectedTags = draft?.getAll("tags") ?? savedMedia?.tags ?? [];
  const value = (name: string, saved?: string | number) => draft?.get(name) ?? String(saved ?? "");
  const partner = partners.find(item => item.slug === params.get("partner"));
  const sailingBoat = sailing.find(item => item.slug === params.get("sail"));

  const sections = [
    `<section id="boats"><h2>Суда</h2><form action="/admin#boats"><label>Судно<select name="boat">${vessels.map(item => option(item.slug, item.name, boat.slug)).join("")}</select></label><button>Открыть</button></form>
      ${formStart("boat", `<input type="hidden" name="slug" value="${escape(boat.slug)}"><h3>${escape(boat.name)}</h3><a href="${escape(boat.href)}" target="_blank" rel="noreferrer">Открыть карточку ↗</a>`, "/admin?boat=" + boat.slug + "#boats")}
      ${formError ? `<p class="form-error" role="alert">${escape(formError.table ? "Проверьте выделенную таблицу." : formError.message)}</p>` : ""}
      ${input("tour", "Ссылка на 3D-тур", value("tour", published?.tourUrl), 'type="url" maxlength="800"')}
      <input type="hidden" name="photoCollection" value="full">
      ${textArea("photos", "Фото экстерьера, по одной ссылке на строку. Первое фото — обложка", value("photos", photoLines(published?.images.filter(asset => !inside.has(asset)))), 24000)}
      ${textArea("interiorPhotos", "Фото интерьера, по одной ссылке на строку", value("interiorPhotos", photoLines(published?.interiorImages)), 24000)}
      ${input("previewVideo", "Короткий ролик на обложке (MP4/WebM, обычно 7–10 секунд)", value("previewVideo", savedMedia?.previewVideo), 'maxlength="800"')}
      ${input("video", "Полный видеообзор (VK, RuTube или MP4/WebM)", value("video", savedMedia?.video), 'maxlength="800"')}
      ${vesselEditors(savedMedia, draft, formError)}
      ${tagOptions.length ? `<fieldset><legend>Фильтры каталога</legend><div class="options">${tagOptions.map(tag => `<label><input type="checkbox" name="tags" value="${tag.id}"${selectedTags.includes(tag.id) ? " checked" : ""}>${escape(tag.text.ru)}</label>`).join("")}</div></fieldset>` : ""}
      <fieldset><legend>Базовый причал</legend>${input("pier", "Название", value("pier", savedMedia?.pier?.name), 'maxlength="160"')}
      <div class="columns">${input("lat", "Широта", value("lat", savedMedia?.pier?.lat), 'type="number" step="any" min="-90" max="90"')}${input("lon", "Долгота", value("lon", savedMedia?.pier?.lon), 'type="number" step="any" min="-180" max="180"')}</div>
      ${input("pierVideo", "Видеообзор причала (VK, RuTube или MP4/WebM)", value("pierVideo", savedMedia?.pierVideo), 'maxlength="800"')}</fieldset>
      <details><summary>Заголовок и описание для поиска (RU)</summary>
      ${input("seoTitle", "SEO-заголовок", value("seoTitle", savedMedia?.seo?.title), 'maxlength="180"')}
      ${textArea("seoDescription", "SEO-описание", value("seoDescription", savedMedia?.seo?.description), 400)}</details>${save}</section>`,
    `<section id="partners"><h2>Партнёры по кейтерингу</h2>
      <form action="/admin#partners"><label>Партнёр<select name="partner">${option("", "Добавить партнёра")}${partners.map(item => option(item.slug, item.name, partner?.slug)).join("")}</select></label><button>Открыть</button></form>
      ${formStart("partner")}${input("slug", "Адрес карточки латиницей", partner?.slug, 'required maxlength="63" pattern="[a-z0-9][a-z0-9\\-]{0,62}"' + (partner ? " readonly" : ""))}
      ${input("name", "Название", partner?.name, 'required maxlength="120"')}
      ${textArea("description", "Описание", partner?.description, 3000)}
      ${textArea("photos", "Фотографии, по одной ссылке на строку", partner?.photos.join("\n"))}
      ${input("video", "Видео VK, RuTube или MP4/WebM", partner?.video, 'maxlength="800"')}
      ${Object.entries(menuNames).map(([key, name]) => input(key, name, partner?.menus[key as keyof Partner["menus"]], 'maxlength="800"')).join("")}
      ${save}</section>`,
    `<section id="sailing"><h2>Парусные яхты</h2>
      <form action="/admin#sailing"><label>Яхта<select name="sail">${option("", "Добавить яхту")}${sailing.map(item => option(item.slug, item.name, sailingBoat?.slug)).join("")}</select></label><button>Открыть</button></form>
      ${formStart("sail")}${input("slug", "Адрес карточки латиницей", sailingBoat?.slug, 'required maxlength="63" pattern="[a-z0-9][a-z0-9\\-]{0,62}"' + (sailingBoat ? " readonly" : ""))}
      ${input("name", "Название", sailingBoat?.name, 'required maxlength="120"')}
      ${textArea("description", "Описание", sailingBoat?.description, 3000)}
      <div class="columns">${input("length", "Длина в метрах", sailingBoat?.length, 'maxlength="20"')}
      ${input("capacity", "Вместимость", sailingBoat?.capacity, 'required type="number" min="1" max="1000"')}
      ${input("price", "Тариф за час в рублях", sailingBoat?.price, 'required type="number" min="1" max="10000000"')}</div>
      ${textArea("photos", "Фотографии, по одной ссылке на строку", sailingBoat?.images.join("\n"))}
      ${save}</section>`,
    `<section id="media"><h2>Видео, отзывы и документы</h2>${formStart("media")}
      ${input("social", "Видео на главной (VK, RuTube или MP4/WebM)", media.social, 'maxlength="800"')}
      ${input("reviews", "Ссылка на профиль с отзывами в Яндекс Картах", media.reviews, 'type="url" maxlength="800"')}
      ${textArea("cruisePhotos", "Фотографии круизов, по одной ссылке на строку", media.cruisePhotos?.join("\n"))}
      ${input("cruiseVideo", "Видео круизов (VK, RuTube или MP4/WebM)", media.cruiseVideo, 'maxlength="800"')}
      <fieldset><legend>Ссылки на утверждённые документы</legend>
      ${documentKeys.map(key => input(key, documents[key], media.documents?.[key], 'maxlength="800"')).join("")}</fieldset>
      ${save}</section>`,
    `<section id="leads"><h2>Последние заявки</h2>${leads.length ? leads.map(lead => `<article>
      <h3>${escape(lead.name)}</h3><p>${escape(lead.createdAt)} · ${escape(lead.contact)}</p>
      ${lead.message ? "<p>" + escape(lead.message) + "</p>" : ""}
      ${lead.campaign ? "<details><summary>UTM-метки</summary>" + Object.entries(lead.campaign).map(([key, value]) => "<p>" + escape(key) + " · " + escape(value) + "</p>").join("") + "</details>" : ""}
      ${lead.boat ? "<h4>Судовладелец</h4><p>" + Object.values(lead.boat).filter(Boolean).map(escape).join(" · ") + "</p>" : ""}
      ${lead.estimate ? "<details><summary>Смета</summary><pre>" + escape(lead.estimate) + "</pre></details>" : ""}</article>`).join("") : "<p>Заявок пока нет.</p>"}</section>`,
  ];
  return page("Управление Vip Boat", `<nav><a href="#boats">Суда</a><a href="#partners">Кейтеринг</a><a href="#sailing">Парусные яхты</a><a href="#media">Медиа и документы</a><a href="#leads">Заявки</a></nav>
    ${!formError && params.has("saved") ? '<p class="saved" role="status">Изменения сохранены.</p>' : ""}${sections.join("")}<script>${editorScript}</script>`,
  formError ? 400 : 200);
}

export async function GET(request: Request) {
  const rejected = authorize(request);
  if (rejected) return rejected;
  return renderAdmin(new URL(request.url).searchParams);
}

function validate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidInput(message);
}

function blockTable(source: string, blockIndex: number) {
  const label = "Блок " + (blockIndex + 1);
  if (source.length > 6000) throw new InvalidInput(`${label}. Сократите таблицу до 6000 символов.`, { blockIndex });
  if (!source.trim()) return undefined;
  const rows = source.split(/\r?\n/).flatMap((text, index) => text.trim() ? [{
    line: index + 1, cells: text.split(text.includes("\t") ? "\t" : "|").map(cell => cell.trim()),
  }] : []);
  const [header, ...body] = rows;
  if (!header.cells.every(Boolean)) {
    throw new InvalidInput(`${label}, строка ${header.line}. Укажите заголовок каждого столбца.`, { blockIndex, line: header.line });
  }
  if (!body.length) throw new InvalidInput(`${label}. Добавьте строку под заголовками.`, { blockIndex, line: header.line });
  const mismatch = body.find(row => row.cells.length !== header.cells.length);
  if (mismatch) {
    throw new InvalidInput(`${label}, строка ${mismatch.line}. Количество столбцов должно совпадать с заголовками.`, { blockIndex, line: mismatch.line });
  }
  return rows.map(row => row.cells);
}

export async function POST(request: Request) {
  const rejected = authorize(request);
  if (rejected) return rejected;
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  const values = await readUrlEncoded(request, maxBody);
  if (!values) return page("Не удалось сохранить", '<p>Проверьте размер формы.</p><a href="/admin">Вернуться</a>', 400);
  const action = values.get("action");
  const field = (name: string, max = 800) => {
    const value = values.get(name)?.trim() ?? "";
    validate(value.length <= max, "Слишком длинное значение поля «" + name + "».");
    return value;
  };
  const repeated = (name: string, max: number) => values.getAll(name).map(raw => {
    const value = raw.trim();
    validate(value.length <= max, "Слишком длинное значение поля «" + name + "».");
    return value;
  });
  const url = (value: string, parser = publicMediaUrl) => {
    if (!value) return undefined;
    const parsed = parser(value);
    validate(parsed, "Ожидается HTTPS-ссылка или путь к опубликованному файлу.");
    return parsed;
  };
  const photos = (name: string) => field(name, action === "boat" ? 24000 : 4000).split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(item => {
    const path = url(item);
    validate(path, "Проверьте адрес фотографии.");
    return path;
  });
  const video = (name: string) => {
    const value = field(name);
    if (!value) return undefined;
    validate(videoSource(value), "Для видео укажите ссылку VK, RuTube или файл MP4/WebM.");
    return value;
  };
  const slug = () => {
    const value = field("slug", 63);
    validate(safeSlug.test(value), "Используйте латинские буквы, цифры и дефисы в адресе карточки.");
    return value;
  };
  const revalidate = (path: string) => {
    for (const language of languages) revalidatePath(localized(language, path));
  };

  const layout = () => {
    const previewVideo = field("previewVideo");
    validate(!previewVideo || videoSource(previewVideo)?.direct, "Для короткого ролика укажите ссылку на файл MP4 или WebM.");
    const titles = repeated("blockTitle", 160);
    const texts = repeated("blockText", 5000);
    const blockPhotos = repeated("blockPhoto", 800);
    const tables = values.getAll("blockTable");
    const descriptionBlocks: VesselDescriptionBlock[] = titles.map((title, index) => {
      return { title, text: texts[index], photo: url(blockPhotos[index] ?? ""), table: blockTable(tables[index] ?? "", index) };
    }).filter(block => block.title || block.text || block.photo || block.table);
    const planPhotos = repeated("planPhoto", 800);
    const deckPlans: VesselDeckPlan[] = repeated("planTitle", 80).flatMap((title, index) => {
      const photo = url(planPhotos[index] ?? "");
      if (!title && !photo) return [];
      validate(title && photo, "Укажите название и ссылку для каждой схемы.");
      return [{ title, photo }];
    });
    return { previewVideo, interiorPhotos: photos("interiorPhotos"), descriptionBlocks, deckPlans };
  };

  let destination: string;
  try {
    switch (action) {
      case "boat": {
        const id = slug();
        const vessels = await fleetPaths();
        const vessel = vessels.find(item => item.slug === id);
        validate(vessel && isFleetSection(vessel.section), "Выберите судно из каталога.");
        const pier = field("pier", 160), lat = field("lat"), lon = field("lon");
        validate(!(pier || lat || lon) || (pier && lat && lon && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180),
          "Укажите название, широту и долготу причала.");
        const tags = vesselFilters[vessel.section].filter(tag => values.getAll("tags").includes(tag.id)).map(tag => tag.id);
        validate(!(tags.includes("flybridge") && tags.includes("no-flybridge")), "Выберите один вариант флайбриджа.");
        const previous = (await readVesselMedia()).find(entry => entry.slug === id);
        const content = values.get("layoutEditor") === "1" ? layout() : {
          previewVideo: previous?.previewVideo, interiorPhotos: previous?.interiorPhotos,
          descriptionBlocks: previous?.descriptionBlocks, deckPlans: previous?.deckPlans,
        };
        const record: VesselMedia = { ...content, slug: id, tags, photos: photos("photos"),
          replacePhotos: values.get("photoCollection") === "full" || previous?.replacePhotos,
          tourUrl: url(field("tour"), httpsUrl) ?? "", video: video("video") ?? "",
          pier: pier ? { name: pier, lat: Number(lat), lon: Number(lon) } : null,
          pierVideo: values.has("pierVideo") ? video("pierVideo") ?? "" : previous?.pierVideo,
          seo: values.has("seoTitle") ? { title: field("seoTitle", 180), description: field("seoDescription", 400) } : previous?.seo,
        };
        await writeJson("vessels/" + id, record);
        revalidate("/");
        for (const item of vessels) {
          if (item.section === vessel.section) revalidate(item.href);
        }
        revalidate("/" + vessel.section);
        destination = "boat=" + id + "#boats";
        break;
      }
      case "partner": {
        const id = slug(), name = field("name", 120), description = field("description", 3000);
        validate(name && description, "Заполните название партнёра и описание.");
        const menus = Object.fromEntries(Object.keys(menuNames).map(key => [key, url(field(key))]));
        const record: Partner = { slug: id, name, description, photos: photos("photos"), video: video("video") ?? "", menus };
        await writeJson("partners/" + id, record);
        revalidate("/catering");
        revalidate("/catering/partners/" + id);
        revalidatePath("/sitemap.xml");
        destination = "partner=" + id + "#partners";
        break;
      }
      case "sail": {
        const id = slug(), name = field("name", 120), description = field("description", 3000);
        const images = photos("photos"), capacity = Number(field("capacity")), price = Number(field("price"));
        validate(name && description && images.length > 0, "Укажите название, описание и хотя бы одну фотографию.");
        validate(Number.isInteger(capacity) && capacity > 0 && capacity <= 1000 && Number.isInteger(price) && price > 0 && price <= 10000000,
          "Проверьте вместимость и тариф аренды.");
        validate(!(await fleetPaths()).some(item => item.slug === id && item.section !== "arenda-parusnyh-yacht"),
          "Такой адрес уже занят в другом разделе флота.");
        const length = field("length", 20);
        validate(!length || /^\d{1,3}([.,]\d{1,2})?$/.test(length), "Укажите длину в метрах числом.");
        const record: SailingListing = { slug: id, name, description, capacity, price, length, images };
        await writeJson("sailing/" + id, record);
        revalidate("/");
        revalidate("/arenda-parusnyh-yacht");
        revalidate("/arenda-parusnyh-yacht/" + id);
        revalidate("/izbrannoe");
        revalidatePath("/sitemap.xml");
        destination = "sail=" + id + "#sailing";
        break;
      }
      case "media": {
        const reviews = url(field("reviews"), httpsUrl);
        if (reviews) {
          const address = new URL(reviews);
          validate(/(^|\.)yandex\.(ru|com)$/.test(address.hostname) && address.pathname.startsWith("/maps/"), "Вставьте ссылку на профиль в Яндекс Картах.");
        }
        const legal = Object.fromEntries(documentKeys.flatMap(key => {
          const value = url(field(key));
          if (!value) return [];
          validate(!value.startsWith("/") || value.toLowerCase().endsWith(".pdf"), "Для документа укажите HTTPS-ссылку или путь к PDF.");
          return [[key, value]];
        }));
        const record: MediaSettings = { social: video("social") ?? "", reviews: reviews ?? "", cruisePhotos: photos("cruisePhotos"),
          cruiseVideo: video("cruiseVideo") ?? "", documents: legal };
        await writeJson("media", record);
        revalidatePath("/");
        revalidate("/cruises");
        revalidate("/cruises/ladoga");
        documentKeys.forEach(key => revalidatePath("/" + key));
        destination = "#media";
        break;
      }
      default: throw new InvalidInput("Выберите раздел для сохранения.");
    }
  } catch (error) {
    if (error instanceof InvalidInput) {
      if (action === "boat") return renderAdmin(new URL(request.url).searchParams, { values, error });
      return page("Не удалось сохранить", "<p>" + escape(error.message) + '</p><a href="/admin">Вернуться в панель</a>', 400);
    }
    console.error("Could not save Vip Boat content", (error as NodeJS.ErrnoException).code);
    return page("Не удалось сохранить", '<p>Хранилище временно недоступно.</p><a href="/admin">Вернуться в панель</a>', 503);
  }
  return new Response(null, { status: 303, headers: { ...headers, Location: "/admin?saved=1" + (destination.startsWith("#") ? "" : "&") + destination } });
}
