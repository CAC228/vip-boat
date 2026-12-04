import { uploadPanel, uploadScript } from "@/lib/admin-assets";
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
import { renderFields, parseFields, stamp } from "@/lib/admin-fields";
import { fleetSections, fleetSectionCopy, type FleetSection } from "@/data/rental";
import { readUrlEncoded } from "@/lib/urlencoded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const script =
  editorScript +
  uploadScript +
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
    "'; style-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const panelLabels = { ...groups, password: "Пароль" };
type PanelSection = keyof typeof panelLabels;
function url(section: PanelSection, params: Record<string, string> = {}) {
  return "/admin?" + new URLSearchParams({ section, ...params });
}
const link = (href: string, label: string, css = "") =>
  '<a class="' + css + '" href="' + escape(href) + '">' + escape(label) + "</a>";
const navSections = [
  ["Работа", ["enquiries", "vessels", "sales", "pricing"]],
  ["Программы", ["routes", "events", "cruises", "catering", "partners"]],
  ["Сайт", ["site", "landing", "media"]],
  ["Учётная запись", ["password"]],
] as const;
function page(group: PanelSection, title: string, content: string, status = 200) {
  const links = navSections
    .map(
      ([label, keys]) =>
        '<div class="nav-group"><span>' +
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
    '<details class="mobile"><summary>Разделы панели · ' +
    panelLabels[group] +
    "</summary><nav>" +
    links +
    "</nav></details>";
  return new Response(
    '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
      escape(title) +
      ' | Vip Boat</title><link rel="stylesheet" href="/admin-workspace.css"></head><body><header><a class="brand" href="/admin">VIP BOAT</a><span>Панель управления</span>' +
      link("/", "Открыть сайт ↗", "site-link") +
      "</header>" +
      mobile +
      '<div class="workspace"><aside><nav aria-label="Управление">' +
      links +
      '</nav></aside><main id="content"><h1>' +
      escape(title) +
      "</h1>" +
      content +
      "</main></div><script>" +
      script +
      "</script></body></html>",
    { status, headers },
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
const dl = (pairs: [string, unknown][]) =>
  "<dl>" +
  pairs
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => "<dt>" + escape(k) + "</dt><dd>" + escape(String(v)) + "</dd>")
    .join("") +
  "</dl>";
const statusOptions = (current: string) =>
  Object.entries(statuses)
    .map(([k, v]) => '<option value="' + k + '"' + (current === k ? " selected" : "") + ">" + v + "</option>")
    .join("");
function estimate(raw?: string) {
  if (!raw) return "";
  try {
    const q = JSON.parse(raw);
    if (!q || typeof q !== "object") throw new Error();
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
    return (
      "<h3>Смета аренды</h3>" +
      dl([
        ["Судно", q.vessel],
        ["Дата и начало", [q.date, q.start].filter(Boolean).join(" · ")],
        ["Продолжительность", q.duration],
        ["Гостей", q.guests],
        [
          services.length ? "Формат" : "Услуги",
          Array.isArray(q.options) ? (services.length ? q.options[0] : q.options.join(", ")) : "",
        ],
        ["Аренда", q.hire === undefined ? "" : cash(q.hire)],
        ["Кейтеринг", q.food === undefined ? "" : cash(q.food)],
        ...services,
        ["Предварительно", cash(q.total)],
      ])
    );
  } catch {
    return "<h3>Смета аренды</h3><p>" + escape(raw) + "</p>";
  }
}
async function leadDetail(id: string, form?: URLSearchParams) {
  const l = await lead(id);
  const fields: Record<string, string> = {
    boat: "Судно",
    type: "Тип",
    capacity: "Вместимость",
    pier: "Причал",
    rate: "Тариф",
    photos: "Фотографии",
  };
  return (
    link(url("enquiries"), "← Все заявки", "back") +
    '<section class="sheet"><h2>' +
    escape(l.name) +
    "</h2>" +
    dl([
      ["Контакт", l.contact],
      ["Получена, МСК", date(l.createdAt)],
      ["Язык", l.language],
      ["Сообщение", l.message],
    ]) +
    (l.boat
      ? "<h3>От судовладельца</h3>" + dl(Object.entries(l.boat).map(([k, v]) => [fields[k] ?? k, v]))
      : "") +
    estimate(l.estimate) +
    (l.campaign
      ? "<details><summary>Источник заявки</summary>" + dl(Object.entries(l.campaign)) + "</details>"
      : "") +
    (l.deliveries.length
      ? "<h3>Уведомления</h3>" +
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
      : "") +
    '</section><form method="post" class="edit">' +
    stamp("resource", "enquiries") +
    stamp("id", id) +
    stamp("revision", String(form?.get("revision") ?? l.revision)) +
    '<fieldset><legend>Обработка заявки</legend><label>Статус<select name="status">' +
    statusOptions(form?.get("status") ?? l.status) +
    '</select></label><label>Заметка менеджера<textarea rows="4" name="note" maxlength="4000">' +
    escape(form?.get("note") ?? l.note) +
    '</textarea></label></fieldset><button type="submit">Сохранить</button></form>'
  );
}
function filters(group: Resource, params: URLSearchParams, leads: boolean) {
  const q = params.get("q") || "",
    status = params.get("status") || "";
  return (
    '<form method="get" class="filters">' +
    stamp("section", group) +
    '<label>Поиск<input type="search" name="q" value="' +
    escape(q) +
    '" placeholder="' +
    (leads ? "Имя или контакт" : "Название или адрес") +
    '"></label>' +
    (leads
      ? '<label>Статус<select name="status"><option value="">Все статусы</option>' +
        statusOptions(status) +
        "</select></label>"
      : "") +
    "<button>Найти</button>" +
    (q || status ? link(url(group), "Сбросить") : "") +
    "</form>"
  );
}
function pager(group: Resource, params: URLSearchParams, n: number, limit: number, total: number) {
  const u = (p: number) =>
    url(group, {
      q: params.get("q") ?? "",
      status: params.get("status") ?? "",
      limit: String(limit),
      page: String(p),
    });
  return total > limit
    ? '<div class="pager">' +
        (n > 1 ? link(u(n - 1), "← Назад") : "") +
        "<span>Страница " +
        n +
        " из " +
        Math.ceil(total / limit) +
        "</span>" +
        (n * limit < total ? link(u(n + 1), "Дальше →") : "") +
        "</div>"
    : "";
}
async function leadList(params: URLSearchParams) {
  const list = await enquiries(params);
  const row = (l: Lead) =>
    "<li>" +
    link(url("enquiries", { id: l.id }), l.name) +
    "<span>" +
    escape(l.contact) +
    "</span><small>" +
    (l.boat ? "Судовладелец" : "Аренда") +
    " · " +
    date(l.createdAt) +
    '</small><span class="badge">' +
    escape(statuses[l.status ?? "new"]) +
    "</span></li>";
  return (
    filters("enquiries", params, true) +
    '<section class="sheet"><h2>Заявки <span class="count">' +
    list.total +
    "</span></h2>" +
    (list.items.length
      ? '<ul class="rows leads">' + list.items.map(row).join("") + "</ul>"
      : "<p>Заявок по этим условиям пока нет.</p>") +
    pager("enquiries", params, list.page, list.limit, list.total) +
    "</section>"
  );
}
async function catalog(group: Resource, params: URLSearchParams) {
  const { page: n, limit } = pages(params);
  const query = params.get("q")?.trim().toLowerCase() || "";
  const rows = (await items(group)).filter(
    (row) =>
      (typeof row.name === "string" ? row.name : row.name.ru).toLowerCase().includes(query) ||
      row.slug.includes(query),
  );
  const entries = rows.slice((n - 1) * limit, n * limit).map((row) => {
    const title = typeof row.name === "string" ? row.name : row.name.ru;
    return (
      "<li>" +
      link(url(group, { id: row.slug }), title) +
      "<small>" +
      ("section" in row
        ? escape(fleetSections[row.section].title) + " · " + escape(cash(row.price)) + "/ч"
        : escape(row.slug)) +
      '</small><span class="badge' +
      (row.published ? "" : " muted") +
      '">' +
      (row.published ? "Опубликовано" : "Скрыто") +
      "</span></li>"
    );
  });
  return (
    '<div class="toolbar">' +
    filters(group, params, false) +
    link(url(group, { new: "1" }), "Добавить карточку", "primary") +
    '</div><section class="sheet"><h2>Карточки <span class="count">' +
    rows.length +
    "</span></h2>" +
    (entries.length ? '<ul class="rows">' + entries.join("") + "</ul>" : "<p>Карточек пока нет.</p>") +
    pager(group, params, n, limit, rows.length) +
    "</section>"
  );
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
    '<nav class="calc-scopes" aria-label="Категория судна">' +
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
  let title: string = groups[group];
  if (group === "enquiries") {
    title = id ? "Заявка" : title;
    body = id ? await leadDetail(id, submitted) : await leadList(params);
  } else if (isSetting(group) || id || create) {
    const single = isSetting(group);
    const row: Record<string, unknown> = single
      ? await setting(group, id)
      : create
        ? { published: false }
        : { ...(await item(group, id!)) };
    if (!single)
      title = create
        ? "Новая карточка"
        : String(typeof row.name === "object" ? (row.name as { ru: string }).ru : row.name);
    if (group === "pricing" && id) title = "Калькулятор · " + fleetSectionCopy(id as FleetSection, "ru").name;
    const anchor = group === "vessels" ? "boats" : group;
    const publicPath =
      !row.published || !id
        ? ""
        : group === "vessels" || group === "sales"
          ? String(row.href)
          : group === "partners"
            ? "/catering/partners/" + id
            : "/" + group + "/" + id;
    body =
      (single
        ? ""
        : '<div class="toolbar">' +
          link(url(group), "← " + groups[group], "back") +
          (publicPath ? link(publicPath, "Открыть на сайте ↗") : "") +
          "</div>") +
      (group === "pricing"
        ? pricingNav(id) +
          '<p class="calc-inheritance">' +
          (!id
            ? "Эти настройки действуют для категорий, у которых ещё нет своего калькулятора."
            : row.inherited
              ? "Сейчас действуют общие настройки. Сохраните изменения, чтобы настроить эту категорию отдельно."
              : "Для этой категории действуют свои настройки.") +
          "</p>"
        : await uploadPanel()) +
      '<section id="' +
      anchor +
      '"><form method="post" class="edit">' +
      stamp("resource", group) +
      stamp("id", id ?? "") +
      stamp("create", create ? "1" : "") +
      stamp("revision", submitted?.get("revision") ?? String(row.revision ?? 0)) +
      renderFields(group, row, submitted, invalid) +
      '<div class="actions"><button type="submit">Сохранить</button>' +
      (group === "pricing" && id && !row.inherited
        ? '<button type="submit" class="secondary" name="inherit" value="1" formnovalidate>Вернуть общие настройки</button>'
        : "") +
      (single ? "" : link(url(group), "К списку")) +
      "</div></form></section>";
  } else body = await catalog(group, params);
  return page(group, title, notice + body, failure?.status);
}
async function passwordPage(failure?: Problem) {
  const file = await setupFile();
  const notice = failure ? '<p class="error" role="alert">' + escape(failure.message) + '</p>' : "";
  const setup = file
    ? '<p>Задайте личный пароль, чтобы открыть панель. Одноразовый код находится в файле <code>' +
      escape(file) + '</code> в каталоге данных на сервере.</p><label>Одноразовый код<input name="setupCode" autocomplete="one-time-code" required></label>'
    : "";
  return page("password", "Пароль администратора", notice + '<form class="edit password-form" method="post" action="/admin?section=password"><fieldset>' +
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
    const f = error instanceof InvalidInput ? new Problem(422, error.message) : problem(error);
    try {
      return await render(query, form, f, error instanceof InvalidInput ? error : undefined);
    } catch {
      return page(group, "Не удалось сохранить", escape(f.message), f.status);
    }
  }
}
