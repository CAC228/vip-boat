import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { documents } from "@/data/editorial";
import { consentDocuments } from "@/data/enquiries";
import { vesselFilters } from "@/data/fleet-filters";
import { languages, localized } from "@/data/locale";
import { isFleetSection } from "@/data/rental";
import { findVessel, fleetPaths, readMediaSettings, readPartners, readSailing, readVesselMedia, type MediaSettings, type Partner, type SailingListing, type VesselMedia } from "@/lib/content";
import { httpsUrl, publicMediaUrl, videoSource } from "@/lib/media-urls";
import { listJson, writeJson } from "@/lib/store";
import { readUrlEncoded } from "@/lib/urlencoded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const documentKeys = consentDocuments.map(([, href]) => href.slice(1));
const menuNames = { banquet: "Банкетное меню", reception: "Фуршетное меню", lunch: "Меню обедов" };
const safeSlug = /^[a-z0-9][a-z0-9-]{0,62}$/;
const maxBody = 96 * 1024;

type Lead = {
  id: string;
  createdAt: string;
  name: string;
  contact: string;
  message: string;
  estimate?: string;
  boat?: Record<string, string>;
};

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
    pre{white-space:pre-wrap;overflow-wrap:anywhere}
  </style><main><h1>${escape(title)}</h1>${content}</main></html>`, { headers, status });
}

const input = (name: string, label: string, value?: string | number, attributes = "") =>
  `<label>${escape(label)}<input name="${name}" value="${escape(value)}" ${attributes}></label>`;
const textArea = (name: string, label: string, value?: string, maxLength = 4000) =>
  `<label>${escape(label)}<textarea name="${name}" maxlength="${maxLength}">${escape(value)}</textarea></label>`;
const formStart = (action: string, extra = "") => `<form action="/admin" method="post"><input type="hidden" name="action" value="${action}">${extra}`;
const save = "<button type=\"submit\">Сохранить</button></form>";
const option = (value: string, label: string, current?: string) =>
  `<option value="${escape(value)}"${value === current ? " selected" : ""}>${escape(label)}</option>`;

export async function GET(request: Request) {
  const rejected = authorize(request);
  if (rejected) return rejected;
  const params = new URL(request.url).searchParams;
  const [vessels, mediaEntries, partners, sailing, media, leads] = await Promise.all([
    fleetPaths(), readVesselMedia(), readPartners(), readSailing(), readMediaSettings(), listJson<Lead>("leads", 100),
  ]);
  const boat = vessels.find(item => item.slug === params.get("boat")) || vessels[0];
  const savedMedia = mediaEntries.find(item => item.slug === boat.slug);
  const knownTour = (await findVessel(boat.section, boat.slug))?.tourUrl;
  const tagOptions = isFleetSection(boat.section) ? vesselFilters[boat.section] : [];
  const partner = partners.find(item => item.slug === params.get("partner"));
  const sailingBoat = sailing.find(item => item.slug === params.get("sail"));

  const sections = [
    `<section id="boats"><h2>Суда</h2><form action="/admin#boats"><label>Судно<select name="boat">${vessels.map(item => option(item.slug, item.name, boat.slug)).join("")}</select></label><button>Открыть</button></form>
      ${formStart("boat", `<input type="hidden" name="slug" value="${escape(boat.slug)}"><h3>${escape(boat.name)}</h3>`)}
      ${input("tour", "Ссылка на 3D-тур", savedMedia?.tourUrl || knownTour, 'type="url" maxlength="800"')}
      ${textArea("photos", "Дополнительные фотографии, по одной ссылке на строку", savedMedia?.photos.join("\n"))}
      ${input("video", "Видео VK, RuTube или MP4/WebM", savedMedia?.video, 'maxlength="800"')}
      ${tagOptions.length ? `<fieldset><legend>Фильтры каталога</legend><div class="options">${tagOptions.map(tag => `<label><input type="checkbox" name="tags" value="${tag.id}"${savedMedia?.tags.includes(tag.id) ? " checked" : ""}>${escape(tag.text.ru)}</label>`).join("")}</div></fieldset>` : ""}
      <fieldset><legend>Базовый причал</legend>${input("pier", "Название", savedMedia?.pier?.name, 'maxlength="160"')}
      <div class="columns">${input("lat", "Широта", savedMedia?.pier?.lat, 'type="number" step="any" min="-90" max="90"')}${input("lon", "Долгота", savedMedia?.pier?.lon, 'type="number" step="any" min="-180" max="180"')}</div></fieldset>${save}</section>`,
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
      ${lead.boat ? "<h4>Судовладелец</h4><p>" + Object.values(lead.boat).filter(Boolean).map(escape).join(" · ") + "</p>" : ""}
      ${lead.estimate ? "<details><summary>Смета</summary><pre>" + escape(lead.estimate) + "</pre></details>" : ""}</article>`).join("") : "<p>Заявок пока нет.</p>"}</section>`,
  ];
  return page("Управление Vip Boat", `<nav><a href="#boats">Суда</a><a href="#partners">Кейтеринг</a><a href="#sailing">Парусные яхты</a><a href="#media">Медиа и документы</a><a href="#leads">Заявки</a></nav>
    ${params.has("saved") ? '<p class="saved" role="status">Изменения сохранены.</p>' : ""}${sections.join("")}`);
}

class InvalidInput extends Error {}
function validate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidInput(message);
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
  const url = (value: string, parser = publicMediaUrl) => {
    if (!value) return undefined;
    const parsed = parser(value);
    validate(parsed, "Ожидается HTTPS-ссылка или путь к опубликованному файлу.");
    return parsed;
  };
  const photos = (name: string) => field(name, 4000).split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(item => {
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

  let destination: string;
  try {
    switch (action) {
      case "boat": {
        const id = slug();
        const vessel = (await fleetPaths()).find(item => item.slug === id);
        validate(vessel && isFleetSection(vessel.section), "Выберите судно из каталога.");
        const pier = field("pier", 160), lat = field("lat"), lon = field("lon");
        validate(!(pier || lat || lon) || (pier && lat && lon && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180),
          "Укажите название, широту и долготу причала.");
        const tags = vesselFilters[vessel.section].filter(tag => values.getAll("tags").includes(tag.id)).map(tag => tag.id);
        validate(!(tags.includes("flybridge") && tags.includes("no-flybridge")), "Выберите один вариант флайбриджа.");
        const record: VesselMedia = { slug: id, tags, photos: photos("photos"), tourUrl: url(field("tour"), httpsUrl), video: video("video"),
          ...(pier ? { pier: { name: pier, lat: Number(lat), lon: Number(lon) } } : {}) };
        await writeJson("vessels/" + id, record);
        revalidate(vessel.href);
        destination = "boat=" + id + "#boats";
        break;
      }
      case "partner": {
        const id = slug(), name = field("name", 120), description = field("description", 3000);
        validate(name && description, "Заполните название партнёра и описание.");
        const menus = Object.fromEntries(Object.keys(menuNames).map(key => [key, url(field(key))]));
        const record: Partner = { slug: id, name, description, photos: photos("photos"), video: video("video"), menus };
        await writeJson("partners/" + id, record);
        revalidate("/catering");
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
        revalidatePath("/");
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
        const record: MediaSettings = { social: video("social"), reviews, cruisePhotos: photos("cruisePhotos"),
          cruiseVideo: video("cruiseVideo"), documents: legal };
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
      return page("Не удалось сохранить", "<p>" + escape(error.message) + '</p><a href="/admin">Вернуться в панель</a>', 400);
    }
    console.error("Could not save Vip Boat content", (error as NodeJS.ErrnoException).code);
    return page("Не удалось сохранить", '<p>Хранилище временно недоступно.</p><a href="/admin">Вернуться в панель</a>', 503);
  }
  return new Response(null, { status: 303, headers: { ...headers, Location: "/admin?saved=1" + (destination.startsWith("#") ? "" : "&") + destination } });
}
