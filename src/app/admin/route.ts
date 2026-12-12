import { assetLibrary, uploadPanel, uploadScript } from "@/lib/admin-assets";
import { fleetOrderPanel, fleetOrderScript, submitFleetOrder } from "@/lib/admin-fleet-order";
import { salesCatalog } from "@/lib/fleet-order";
import { adminChatScript, chatPanel, submitChatPrompt } from "@/lib/admin-chat";
import { chatSocketPolicy } from "@/lib/chat-ticket";
import { seoLink, seoPanel, saveSeoForm } from "@/lib/admin-seo";
import { createHash } from "node:crypto";
import { authorize, changePassword, sameOrigin, setupFile } from "@/lib/admin-auth";
import { channelLabels, type Channel } from "@/lib/notification-channels";
import { retryDelivery } from "@/lib/store";
import {
  groups,
  isResource,
  isSetting,
  item,
  items,
  lead,
  setting,
  change,
  Problem,
  problem,
  version,
  type Resource,
} from "@/lib/management";
import { enquiries, pages } from "@/lib/api-handler";
import { statuses, type Lead } from "@/lib/admin-schema";
import { editorScript, escape, InvalidInput } from "@/lib/admin-layout";
import { editorValidation, renderFields, parseFields, stamp } from "@/lib/admin-fields";
import { serviceScript } from "@/lib/admin-calculators";
import { photoOrderScript } from "@/lib/admin-photo-order";
import { vesselRatesScript } from "@/lib/admin-vessel-rates";
import { calculatorFor } from "@/lib/calculator-settings";
import { fleetSections, fleetSectionCopy, isFleetSection, type FleetSection } from "@/data/rental";
import { readUrlEncoded } from "@/lib/urlencoded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const script =
  editorScript +
  serviceScript +
  vesselRatesScript +
  uploadScript +
  fleetOrderScript +
  adminChatScript +
  photoOrderScript +
  '\ndocument.addEventListener("change", e => { if (e.target.name !== "section") return; document.querySelectorAll("[data-tags]").forEach(el => { el.hidden = el.dataset.tags !== e.target.value; el.querySelectorAll("input").forEach(i => { i.disabled = el.hidden; }); }); });';
const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'sha256-" +
    createHash("sha256").update(script).digest("base64") +
    "'; style-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const panelLabels = { ...groups, password: "Пароль", seo: "SEO страниц", "fleet-order": "Порядок судов", chat: "Чаты" };
type PanelSection = keyof typeof panelLabels;
function url(section: PanelSection, params: Record<string, string> = {}) {
  return "/admin?" + new URLSearchParams({ section, ...params });
}
const link = (href: string, label: string, css = "") =>
  '<a class="' + css + '" href="' + escape(href) + '">' + escape(label) + "</a>";
const navSections = [
  ["Работа", ["enquiries", "chat", "vessels", "fleet-order", "sales", "pricing"]],
  ["Программы", ["routes", "events", "cruises", "catering", "partners"]],
  ["Сайт", ["site", "landing", "media", "seo"]],
  ["Учётная запись", ["password"]],
] as const;
function page(group: PanelSection, title: string, content: string, status = 200, beforeTitle = "",
  options: { socketOrigin?: string; photoEditor?: boolean } = {},
) {
  let policy = headers["Content-Security-Policy"];
  if (options.socketOrigin) policy = policy.replace("connect-src 'self'", "connect-src 'self' " + options.socketOrigin);
  if (options.photoEditor) policy = policy.replace("img-src 'self' blob:;", "img-src 'self' blob: https:;");
  const links = navSections
    .map(
      ([label, keys]) =>
        '<div class="nav-group grid gap-px mb-5.5"><span>' +
        label +
        "</span>" +
        keys
          .map(
            (k) =>
              '<a href="' +
              url(k) +
              '"' +
              (k === group ? ' aria-current="page"' : "") +
              ">" +
              panelLabels[k] +
              "</a>",
          )
          .join("") +
        "</div>",
    )
    .join("");
  const mobile =
    '<details class="mobile hidden border-b border-b-rule bg-white tablet:block"><summary class="px-4 py-3 text-brand">Разделы панели · ' +
    panelLabels[group] +
    '</summary><nav class="grid grid-cols-2 px-3 py-2" aria-label="Управление">' +
    links +
    "</nav></details>";
  return new Response(
    '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
      escape(title) +
      ' | Vip Boat</title><link rel="stylesheet" href="/admin-workspace.css"></head><body><a class="skip" href="#content" tabindex="0">Перейти к содержимому</a><header><a class="brand text-[22px] leading-none tracking-[0.18em] text-white whitespace-nowrap no-underline phone:text-[19px]" href="/admin">VIP BOAT</a><span>Панель управления</span>' +
      link("/", "Открыть сайт ↗", "site-link") +
      "</header>" +
      mobile +
      '<div class="workspace max-w-[1512px] m-auto grid"><aside class="tablet:hidden"><nav aria-label="Управление">' +
      links +
      '</nav></aside><main id="content" tabindex="-1">' + beforeTitle + '<h1>' +
      escape(title) +
      "</h1>" +
      content +
      "</main></div><script>" +
      script +
      "</script></body></html>",
    { status, headers: { ...headers, "Content-Security-Policy": policy } },
  );
}
const cash = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) ? new Intl.NumberFormat("ru-RU").format(n) + " ₽" : "—";
const date = (stamp: string) => {
  const time = new Date(stamp);
  return Number.isNaN(time.getTime())
    ? "—"
    : time.toLocaleString("ru-RU", { timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short" });
};
function tripDate(raw: unknown) {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const day = new Date(raw + "T00:00:00Z");
  return Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== raw
    ? raw
    : day.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
function statusMark(status: Lead["status"] = "new") {
  return `<span class="badge" data-status="${escape(status)}">${escape(statuses[status] ?? status)}</span>`;
}
function contact(value: string) {
  if (/^[^\s@?#,;:<>]+@[^\s@?#,;:<>]+\.[^\s@?#,;:<>]+$/.test(value)) {
    const [user, domain] = value.split("@");
    return link("mailto:" + encodeURIComponent(user) + "@" + encodeURIComponent(domain), value);
  }
  const digits = value.replace(/[ ()-]/g, "");
  if (/^\+?\d{7,15}$/.test(digits)) return link("tel:" + digits, value);
  return escape(value);
}
function dl(pairs: [string, unknown][]) {
  const values = pairs
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => {
      const term = escape(label).replace(/[\u00a0\u202f]/g, "$&<wbr>");
      return `<dt>${term}</dt><dd>${escape(String(value))}</dd>`;
    })
    .join("");
  return values ? "<dl>" + values + "</dl>" : "";
}
const statusOptions = (current: string) =>
  Object.entries(statuses)
    .map(([k, v]) => '<option value="' + k + '"' + (current === k ? " selected" : "") + ">" + v + "</option>")
    .join("");
function estimate(raw?: string) {
  if (!raw) return "";
  try {
    const q = JSON.parse(raw);
    if (!q || typeof q !== "object" || Array.isArray(q) || !["vessel", "date", "total", "hire", "extras", "options"].some((key) => key in q)) throw new Error();
    const services: [string, string][] = [];
    if (Array.isArray(q.extras))
      for (const service of q.extras) {
        if (!service || typeof service.label !== "string" || typeof service.price !== "number") continue;
        const unit = service.unit === "hour" ? " ч" : service.unit === "guest" ? " гост." : "";
        const amount =
          unit && typeof service.unitPrice === "number" && typeof service.quantity === "number"
            ? cash(service.unitPrice) + " × " + service.quantity + unit + " = " + cash(service.price)
            : cash(service.price);
        services.push([service.label, amount]);
      }
    const breakdown = dl([
      [services.length ? "Формат" : "Услуги", Array.isArray(q.options) ? (services.length ? q.options[0] : q.options.join(", ")) : ""],
      ["Аренда", typeof q.hire === "number" ? cash(q.hire) : ""],
      ["Кейтеринг", typeof q.food === "number" ? cash(q.food) : ""],
      ...services,
    ]);
    return (
      '<section class="sheet quote"><div class="quote-heading"><h2>Смета аренды</h2>' +
      (typeof q.total === "number" ? '<p class="quote-total flex flex-wrap items-baseline"><span>Предварительно</span><strong>' + cash(q.total) + "</strong></p>" : "") +
      "</div>" +
      dl([
        ["Судно", q.vessel],
        ["Дата и начало", [tripDate(q.date), q.start].filter(Boolean).join(" · ")],
        ["Продолжительность", q.duration],
        ["Гостей", q.guests],
      ]) +
      (breakdown ? '<details class="quote-breakdown"><summary>Из чего складывается стоимость</summary>' + breakdown + "</details>" : "") +
      "</section>"
    );
  } catch {
    return '<section class="sheet quote"><h2>Смета аренды</h2><details><summary>Посмотреть исходный расчёт</summary><pre>' + escape(raw) + "</pre></details></section>";
  }
}
function leadDetail(id: string, l: Awaited<ReturnType<typeof lead>>, form?: URLSearchParams) {
  const fields: Record<string, string> = {
    boat: "Судно",
    type: "Тип",
    capacity: "Вместимость",
    pier: "Причал",
    rate: "Тариф",
    photos: "Фотографии",
  };
  const campaign: Record<string, string> = { utm_source: "Источник", utm_medium: "Канал", utm_campaign: "Кампания", utm_term: "Ключевое слово", utm_content: "Объявление" };
  const languages: Record<string, string> = { ru: "Русский", en: "Английский", zh: "Китайский" };
  const context =
    (l.campaign && Object.keys(l.campaign).length
      ? "<details><summary>Источник заявки</summary>" + dl(Object.entries(l.campaign).map(([k,v]) => [campaign[k] ?? k,v])) + "</details>"
      : "") +
    (l.deliveries.length
      ? "<h2>Уведомления</h2>" +
        dl(
          l.deliveries.map((d) => [
            channelLabels[d.channel as Channel],
            { pending: "В очереди", sending: "Отправляется", sent: "Отправлено", failed: "Ошибка доставки" }[
              d.state
            ],
          ]),
        ) +
        (l.deliveries.some((d) => d.state === "failed")
          ? '<form method="post">' +
            stamp("resource", "enquiries") +
            stamp("id", id) +
            stamp("retry", "1") +
            "<button>Повторить доставку</button></form>"
          : "")
      : "") +
    (l.consent?.length
      ? "<details><summary>Согласия</summary><p>" +
        l.consent
          .map(
            (k) =>
              ({
                privacy: "Политика конфиденциальности",
                terms: "Условия заказа",
                data: "Обработка персональных данных",
              })[k] ?? escape(k),
          )
          .join(" · ") +
        "</p></details>"
      : "");
  return (
    '<section class="sheet lead-contact" aria-label="Обращение клиента"><div class="lead-meta">' +
    statusMark(l.status) + "<span>" + (l.boat ? "От судовладельца" : "Аренда") + " · " + date(l.createdAt) + " МСК</span></div>" +
    '<dl><dt>Контакт</dt><dd>' + contact(l.contact) + "</dd>" +
    (l.message ? "<dt>Сообщение</dt><dd>" + escape(l.message) + "</dd>" : "") +
    (l.language ? "<dt>Язык</dt><dd>" + escape(languages[l.language] ?? l.language) + "</dd>" : "") + "</dl>" +
    (l.boat ? "<h2>Сведения о судне</h2>" + dl(Object.entries(l.boat).map(([k, v]) => [fields[k] ?? k, v])) : "") + "</section>" +
    estimate(l.estimate) +
    '<form method="post" class="edit"' + (form ? " data-unsaved" : "") + ">" +
    stamp("resource", "enquiries") +
    stamp("id", id) +
    stamp("revision", String(form?.get("revision") ?? l.revision)) +
    '<fieldset><legend>Обработка заявки</legend><label>Статус<select name="status">' +
    statusOptions(form?.get("status") ?? l.status) +
    '</select></label><label>Заметка менеджера<textarea rows="4" name="note" maxlength="4000">' +
    escape(form?.get("note") ?? l.note) +
    '</textarea></label></fieldset><button type="submit">Сохранить</button></form>' +
    (context ? '<section class="sheet lead-history" aria-label="Сведения о заявке">' + context + "</section>" : "")
  );
}
type Collection = Exclude<Resource, "enquiries" | "site" | "media" | "landing" | "pricing">;
const collectionCopy: Record<Collection, { add: string; create: string; empty: string }> = {
  vessels: { add: "Добавить судно", create: "Новое судно", empty: "Во флоте пока нет судов" },
  sales: { add: "Добавить предложение", create: "Новое предложение", empty: "Пока нет предложений о продаже" },
  routes: { add: "Добавить маршрут", create: "Новый маршрут", empty: "Пока нет маршрутов" },
  events: { add: "Добавить мероприятие", create: "Новое мероприятие", empty: "Пока нет мероприятий" },
  cruises: { add: "Добавить круиз", create: "Новый круиз", empty: "Пока нет круизов" },
  catering: { add: "Добавить формат", create: "Новый формат кейтеринга", empty: "Пока нет форматов кейтеринга" },
  partners: { add: "Добавить партнёра", create: "Новый партнёр", empty: "Пока нет партнёров" },
};
function filters(group: Resource, params: URLSearchParams, total: number) {
  const leads = group === "enquiries";
  const q = params.get("q")?.trim() || "";
  const status = leads ? params.get("status") || "" : "";
  return (
    '<form method="get" class="filters">' + stamp("section", group) +
    '<label>Поиск<input type="search" name="q" value="' + escape(q) + '" placeholder="' +
    (leads ? "Имя или контакт" : "Название или адрес") + '"></label>' +
    (leads ? '<label>Статус<select name="status"><option value="">Все статусы</option>' + statusOptions(status) + "</select></label>" : "") +
    "<button>Найти</button>" +
    (total && (q || status) ? link(url(group), leads ? "Сбросить фильтры" : "Очистить поиск") : "") +
    "</form>"
  );
}
function emptyList(group: Collection | "enquiries", params: URLSearchParams) {
  const leads = group === "enquiries";
  const filtered = params.get("q")?.trim() || (leads && params.get("status"));
  const heading = filtered ? (leads ? "Заявки не найдены" : "Совпадений нет") : leads ? "Заявок пока нет" : collectionCopy[group].empty;
  const action = filtered
    ? link(url(group), leads ? "Показать все заявки" : "Очистить поиск")
    : leads ? "Здесь появятся обращения, отправленные с сайта." : "";
  return '<div class="empty-list py-3 px-0"><h2>' + heading + "</h2>" + (action ? "<p>" + action + "</p>" : "") + "</div>";
}
function listFooter(group: Resource, params: URLSearchParams, page: number, limit: number, total: number) {
  const last = Math.ceil(total / limit);
  const u = (n: number) => url(group, { q: params.get("q") ?? "", status: params.get("status") ?? "", limit: String(limit), page: String(n) });
  const count = params.get("q")?.trim() || (group === "enquiries" && params.get("status")) ? "Найдено" : "Всего";
  if (last < 2) return '<p class="pt-2.5 m-0 border-t border-t-rule text-[#506662] text-[13px]">' + count + " — " + total + "</p>";
  return '<nav class="pager" aria-label="Страницы списка">' +
    (page > 1 ? link(u(page - 1), "← Назад") : "") + "<span>" +
    ((page - 1) * limit + 1) + "–" + Math.min(page * limit, total) + " из " + total + "</span>" +
    (page < last ? link(u(page + 1), "Дальше →") : "") + "</nav>";
}
function recordTable(caption: string, columns: string[], rows: string) {
  return '<table class="records" role="table"><caption class="sr-only">' + escape(caption) +
    "</caption><thead><tr>" + columns.map(c => '<th scope="col">' + c + "</th>").join("") +
    "</tr></thead><tbody>" + rows + "</tbody></table>";
}
async function leadList(params: URLSearchParams) {
  let list = await enquiries(params);
  const last = Math.max(1, Math.ceil(list.total / list.limit));
  if (list.total && list.page > last) {
    const corrected = new URLSearchParams(params);
    corrected.set("page", String(last));
    list = await enquiries(corrected);
  }
  const rows = list.items.map((l: Lead) => "<tr><td>" + link(url("enquiries", { id: l.id }), l.name) +
    "<small>" + escape(l.contact) + "</small></td><td>" + (l.boat ? "От судовладельца" : "Аренда") +
    "<small>" + date(l.createdAt) + " МСК</small></td><td>" + statusMark(l.status) + "</td></tr>").join("");
  return filters("enquiries", params, list.total) + '<div class="sheet list-sheet">' +
    (rows ? recordTable("Заявки", ["Клиент", "Обращение", "Статус"], rows) +
      listFooter("enquiries", params, list.page, list.limit, list.total) : emptyList("enquiries", params)) + "</div>";
}
async function catalog(group: Collection, params: URLSearchParams) {
  const { page: requested, limit } = pages(params);
  const query = params.get("q")?.trim().toLowerCase() || "";
  const rows = (await items(group)).filter((row) =>
    (typeof row.name === "string" ? row.name : row.name.ru).toLowerCase().includes(query) || row.slug.includes(query),
  );
  const page = Math.min(requested, Math.max(1, Math.ceil(rows.length / limit)));
  const entries = rows.slice((page - 1) * limit, page * limit).map((row) => {
    const title = typeof row.name === "string" ? row.name : row.name.ru;
    return "<tr><td>" + link(url(group, { id: row.slug }), title) + "</td><td>" +
      ("section" in row ? escape(fleetSections[row.section].title) + "<small>" + escape(cash(row.price)) + "/ч</small>" : escape(row.slug)) +
      '</td><td><span class="badge' + (row.published ? "" : " muted") + '">' +
      (row.published ? "Опубликовано" : "Скрыто") + "</span></td></tr>";
  }).join("");
  return '<div class="toolbar justify-between mb-4.5">' + filters(group, params, rows.length) +
    (group === "vessels" ? link(url("fleet-order"), "Порядок показа", "secondary") : "") +
    (group === "sales" ? link(url("fleet-order", { category: salesCatalog }), "Порядок показа", "secondary") : "") +
    link(url(group, { new: "1" }), collectionCopy[group].add, "primary") + '</div><div class="sheet list-sheet">' +
    (entries ? recordTable(groups[group], ["Название", group === "vessels" ? "Категория и тариф" : "Адрес карточки", "Публикация"], entries) +
      listFooter(group, params, page, limit, rows.length) : emptyList(group, params)) + "</div>";
}

function pricingNav(id?: string) {
  const tabs = [
    ["", "Общие настройки"],
    ...(Object.keys(fleetSections) as FleetSection[]).map((section) => [
      section,
      fleetSectionCopy(section, "ru").name,
    ]),
  ];
  return (
    '<nav class="calc-scopes flex flex-wrap gap-1.5 mt-0 mb-3 mx-0" aria-label="Категория судна">' +
    tabs
      .map(
        ([scope, label]) =>
          '<a href="' +
          escape(url("pricing", scope ? { id: scope } : {})) +
          '"' +
          (scope === (id ?? "") ? ' aria-current="page"' : "") +
          ">" +
          escape(label) +
          "</a>",
      )
      .join("") +
    "</nav>"
  );
}

function selection(params: URLSearchParams): { group: Resource; id?: string; create?: boolean } {
  const legacy: Record<string, Resource> = { boat: "vessels", sail: "vessels", partner: "partners" };
  for (const [k, group] of Object.entries(legacy)) if (params.get(k)) return { group, id: params.get(k)! };
  const group = params.get("section") ?? "enquiries";
  if (!isResource(group)) throw new Problem(404, "Раздел не найден.");
  return { group, id: params.get("id") || undefined, create: params.get("new") === "1" };
}
async function render(
  params: URLSearchParams,
  submitted?: URLSearchParams,
  failure?: Problem,
  invalid?: InvalidInput,
) {
  const { group, id, create } = selection(params);
  const notice = failure
    ? '<p class="error" role="alert">' +
      escape(failure.message) +
      (failure.status === 409 ? " " + link(url(group, id ? { id } : {}), "Открыть свежую версию") : "") +
      "</p>"
    : params.has("saved")
      ? '<p class="saved" role="status">Изменения сохранены.</p>'
      : "";
  let body: string;
  let beforeTitle = "";
  let title: string = groups[group];
  if (group === "enquiries") {
    if (id) {
      const current = await lead(id);
      title = current.name;
      beforeTitle = link(url(group), "← Все заявки", "back");
      body = leadDetail(id, current, submitted);
    } else body = await leadList(params);
  } else if (isSetting(group) || id || create) {
    const single = isSetting(group);
    const row: Record<string, unknown> = single
      ? await setting(group, id)
      : create
        ? { published: false }
        : { ...(await item(group, id!)) };
    if (!single)
      title = create
        ? collectionCopy[group].create
        : String(typeof row.name === "object" ? (row.name as { ru: string }).ru : row.name);
    if (group === "pricing" && id) title = "Калькулятор · " + fleetSectionCopy(id as FleetSection, "ru").name;
    const anchor = group === "vessels" ? "boats" : group;
    const publicPath =
      !id
        ? ""
        : group === "vessels" || group === "sales"
          ? String(row.href)
          : group === "partners"
            ? "/catering/partners/" + id
            : "/" + group + "/" + id;
    if (!single)
      beforeTitle = '<div class="record-links">' + link(url(group), "← " + groups[group], "back") +
        (publicPath && row.published ? link(publicPath, "Открыть на сайте ↗") : "") +
        (publicPath && group !== "sales" ? link(seoLink(publicPath), "SEO страницы") : "") + "</div>";
    const category = String(submitted?.get("section") ?? row.section ?? "arenda-yachty");
    const categoryCalculator = group === "vessels" && isFleetSection(category) ? await calculatorFor(category) : undefined;
    const formUrl = url(group, id ? { id } : create ? { new: "1" } : {});
    body =
      (group === "pricing"
        ? pricingNav(id) +
          '<p class="text-[#435b58] mb-5.5">' +
          (!id
            ? "Эти настройки действуют для категорий, у которых ещё нет своего калькулятора."
            : row.inherited
              ? "Сейчас действуют общие настройки. Сохраните изменения, чтобы настроить эту категорию отдельно."
              : "Для этой категории действуют свои настройки.") +
          ' Индивидуальные сезоны и цены на события задаются в ' + link(url("vessels"), "карточке судна") + ' в разделе «Коэффициенты аренды».</p>'
        : await uploadPanel(params)) +
      '<section id="' +
      anchor +
      '"><form method="post" class="edit" action="' + escape(formUrl) + '"' + (submitted ? " data-unsaved" : "") + ">" +
      stamp("resource", group) +
      stamp("id", id ?? "") +
      stamp("create", create ? "1" : "") +
      stamp("revision", submitted?.get("revision") ?? String(row.revision ?? 0)) +
      renderFields(group, row, submitted, invalid, categoryCalculator) +
      '<div class="actions"><button type="submit">Сохранить</button>' +
      (group === "pricing" && id && !row.inherited
        ? '<button type="submit" class="secondary" name="inherit" value="1" formnovalidate>Вернуть общие настройки</button>'
        : "") +
      (single ? "" : link(url(group), "К списку")) +
      "</div></form></section>";
  } else body = await catalog(group, params);
  return page(group, title, notice + body, failure?.status, beforeTitle, { photoEditor: group === "vessels" && Boolean(id || create) });
}
async function passwordPage(failure?: Problem) {
  const file = await setupFile();
  const notice = failure ? '<p class="error" role="alert">' + escape(failure.message) + '</p>' : "";
  const setup = file
    ? '<p>Задайте личный пароль, чтобы открыть панель. Одноразовый код находится в файле <code>' +
      escape(file) + '</code> в каталоге данных на сервере.</p><label>Одноразовый код<input name="setupCode" autocomplete="one-time-code" required></label>'
    : "";
  return page("password", "Пароль администратора", notice + '<form class="edit password-form max-w-[34rem]" method="post" action="/admin?section=password"><fieldset>' +
    '<legend>Смена пароля</legend>' + setup +
    '<label>Текущий пароль<input name="currentPassword" type="password" autocomplete="current-password" required></label>' +
    '<label>Новый пароль<input name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" aria-describedby="password-length" required></label>' +
    '<small id="password-length">От 8 до 128 символов.</small>' +
    '<label>Повторите новый пароль<input name="confirmation" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>' +
    '</fieldset><div class="actions"><button type="submit">Сохранить пароль</button></div></form>', failure?.status);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const password = params.get("section") === "password";
  const denied = await authorize(request, password);
  if (denied) return denied;
  try {
    if (params.get("section") === "chat") {
      const current = await chatPanel(params);
      return page("chat", current.title, current.body, 200, "", { socketOrigin: chatSocketPolicy(request) });
    }
    if (params.get("section") === "fleet-order") return page("fleet-order", "Порядок судов", await fleetOrderPanel(params));
    if (params.get("section") === "seo") {
      const panel = await seoPanel(params);
      return page("seo", panel.title, panel.html, panel.status);
    }
    if (!password && request.headers.get("X-Asset-Page") === "1") return new Response(await assetLibrary(params), { headers });
    return password ? await passwordPage() : await render(params);
  } catch (error) {
    const f = problem(error);
    return page("enquiries", "Не удалось открыть", escape(f.message), f.status);
  }
}
export async function POST(request: Request) {
  const password = new URL(request.url).searchParams.get("section") === "password";
  const denied = await authorize(request, password);
  if (denied) return denied;
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  const params = new URL(request.url).searchParams;
  if (params.get("section") === "chat" && params.get("prompt") === "1") {
    try {
      const location = await submitChatPrompt(request);
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    } catch (error) {
      const f = problem(error);
      const current = await chatPanel(params, f.message);
      return page("chat", current.title, current.body, f.status);
    }
  }
  if (params.get("section") === "fleet-order") {
    try {
      const location = await submitFleetOrder(request, params);
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    } catch (error) {
      const f = problem(error);
      return page("fleet-order", "Порядок судов", '<p class="error" role="alert">' + escape(f.message) + '</p>' + await fleetOrderPanel(params).catch(() => ""), f.status);
    }
  }
  if (params.get("section") === "seo") {
    try {
      const result = await saveSeoForm(request, params);
      if (result instanceof URL) return new Response(null, { status: 303, headers: { ...headers, Location: result.pathname + result.search } });
      return page("seo", result.title, result.html, result.status);
    } catch (error) { const f = problem(error); return page("seo", "SEO страниц", escape(f.message), f.status); }
  }
  if (password) {
    try {
      const form = await readUrlEncoded(request, 4096);
      if (!form) throw new Problem(400, "Проверьте форму смены пароля.");
      await changePassword(form.get("currentPassword") ?? "", form.get("newPassword") ?? "", form.get("confirmation") ?? "", form.get("setupCode") ?? "");
      return page("password", "Пароль изменён", '<p class="saved" role="status">Новый пароль сохранён.</p>' + link("/admin", "Войти с новым паролем", "primary"));
    } catch (error) {
      const failure = problem(error);
      if (failure.status >= 500) return page("password", "Не удалось изменить пароль", escape(failure.message), failure.status);
      return passwordPage(failure);
    }
  }
  const form = await readUrlEncoded(request, 256 * 1024);
  const group = form?.get("resource") ?? "";
  if (!form || !isResource(group))
    return page("enquiries", "Проверьте форму", "Откройте раздел панели и повторите сохранение.", 400);
  const id = form.get("id") || undefined,
    create = form.get("create") === "1";
  const query = new URLSearchParams({
    section: group,
    ...(id ? { id } : {}),
    ...(create ? { new: "1" } : {}),
  });
  try {
    if (group === "enquiries" && id && form.get("retry") === "1") {
      await lead(id);
      await retryDelivery(id);
      return new Response(null, {
        status: 303,
        headers: { ...headers, Location: url(group, { id, saved: "1" }) },
      });
    }
    const patch =
      group === "enquiries"
        ? { status: form.get("status"), note: form.get("note") }
        : parseFields(group, form);
    const result = await change(group, id, patch, version(form.get("revision")), create, true);
    const next = id || ("slug" in result ? result.slug : "");
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: url(group, { saved: "1", ...(next ? { id: next } : {}) }) },
    });
  } catch (error) {
    const invalid = editorValidation(group, error);
    const f = invalid ? new Problem(422, invalid.message) : problem(error);
    try {
      return await render(query, form, f, invalid);
    } catch {
      return page(group, "Не удалось сохранить", escape(f.message), f.status);
    }
  }
}
