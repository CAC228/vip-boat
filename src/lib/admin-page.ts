import { createHash } from "node:crypto";
import { groups } from "./management";
import { escape } from "./admin-layout";
import upload from "@/app/admin/client/upload.browser.js";
import services from "@/app/admin/client/services.browser.js";
import chat from "@/app/admin/client/chat.browser.js";
import fleetOrder from "@/app/admin/client/fleetOrder.browser.js";
import editor from "@/app/admin/client/editor.browser.js";
import photoOrder from "@/app/admin/client/photoOrder.browser.js";
import rates from "@/app/admin/client/rates.browser.js";

function scriptsFor(group: PanelSection, editing = false) {
  const parts: string[] = [];
  if (group === "fleet-order") parts.push(fleetOrder);
  if (group === "chat") parts.push(chat);
  if (editing) {
    parts.push(editor);
    if (group === "pricing") parts.push(services, rates);
    else if (group !== "enquiries" && group !== "seo" && group !== "chat") parts.push(upload);
    if (group === "vessels") parts.push(rates, photoOrder);
  }
  // Браузер нормализует переводы строк до проверки CSP.
  return parts.join("\n;\n").replace(/\r\n?/g, "\n");
}

export const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'none'; style-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const panelLabels = { ...groups, password: "Пароль", seo: "SEO страниц", "fleet-order": "Порядок судов", chat: "Чаты" };
type PanelSection = keyof typeof panelLabels;
export function url(section: PanelSection, params: Record<string, string> = {}) {
  return "/admin?" + new URLSearchParams({ section, ...params });
}
export const link = (href: string, label: string, css = "") =>
  '<a class="' + css + '" href="' + escape(href) + '">' + escape(label) + "</a>";
const navSections = [
  ["Работа", ["enquiries", "chat", "vessels", "fleet-order", "sales", "pricing"]],
  ["Программы", ["routes", "events", "cruises", "catering", "partners"]],
  ["Сайт", ["site", "landing", "media", "seo"]],
  ["Учётная запись", ["password"]],
] as const;
export function page(group: PanelSection, title: string, content: string, status = 200, beforeTitle = "",
  options: { socketOrigin?: string; editing?: boolean } = {},
) {
  const script = scriptsFor(group, options.editing);
  let policy = headers["Content-Security-Policy"];
  if (script) {
    const hash = createHash("sha256").update(script).digest("base64");
    policy = policy.replace("script-src 'none'", "script-src 'sha256-" + hash + "'");
  }
  if (options.socketOrigin) policy = policy.replace("connect-src 'self'", "connect-src 'self' " + options.socketOrigin);
  if (group === "vessels" && options.editing) policy = policy.replace("img-src 'self' blob:;", "img-src 'self' blob: https:;");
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
      "</main></div>" +
      (script ? "<script>" + script + "</script>" : "") + "</body></html>",
    { status, headers: { ...headers, "Content-Security-Policy": policy } },
  );
}
