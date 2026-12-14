import { escape } from "./admin-layout";
import { problem, Problem, version } from "./management";
import { pageDirectory, splitPage } from "./seo-pages";
import { pageEditor, robotsEditor, saveSeo, saveRobots } from "./seo-settings";
import { structuredPage } from "./metadata";
import { readUrlEncoded } from "./urlencoded";

const root = "/admin?section=seo";
export const seoLink = (path: string) => root + "&path=" + encodeURIComponent(path);
type Panel = { title: string; html: string; status?: number };
const options = (values: [string, string][], active: string) => values.map(([value, name]) =>
  `<option value="${value}"${value === active ? " selected" : ""}>${escape(name)}</option>`).join("");

export async function listSeoPages(query: URLSearchParams) {
  const search = (query.get("q") || "").trim().toLocaleLowerCase();
  const lang = query.get("lang") || "";
  const matches = (await pageDirectory()).filter(p => !p.redirected && (!lang || splitPage(p.address).language === lang) &&
    (!search || (p.address + " " + p.name).toLocaleLowerCase().includes(search)));
  const last = Math.max(1, Math.ceil(matches.length / 30));
  const page = Math.min(last, Math.max(1, Math.floor(Number(query.get("page"))) || 1));
  return { page, last, total: matches.length, items: matches.slice((page - 1) * 30, page * 30) };
}

export async function seoPanel(params: URLSearchParams, draft?: URLSearchParams, error?: Problem): Promise<Panel> {
  const address = params.get("path");
  const notice = error ? `<p class="error" role="alert">${escape(error.message)}</p>` :
    params.has("saved") ? '<p class="saved" role="status">Изменения сохранены.</p>' : "";
  const back = `<a class="back" href="${root}">← SEO страниц</a>`;
  if (params.get("robots") === "1") {
    const { rules, revision } = await robotsEditor();
    return { title: "Правила robots.txt", status: error?.status, html: back + notice +
      `<form class="edit" method="post" action="${root}&amp;robots=1"><input type="hidden" name="revision" value="${escape(draft?.get("revision") ?? revision)}">
      <label>Директивы robots.txt<textarea name="rules" rows="12" maxlength="50000">${escape(draft?.get("rules") ?? rules)}</textarea></label>
      <p>Адрес карты сайта добавляется автоматически. Очистите поле, чтобы вернуть исходные правила.</p>
      <div class="actions"><button>Сохранить</button><a href="/robots.txt">Открыть robots.txt</a></div></form>` };
  }
  if (address !== null) {
    const current = await pageEditor(address);
    if (!current) throw new Problem(404, "Страница не найдена.");
    const { info, config, revision } = current;
    const field = (key: "title" | "description" | "canonical" | "indexing" | "following") => escape(draft?.get(key) ?? config[key]);
    const raw = draft?.get("schema") ?? (config.schema ? JSON.stringify(config.schema, null, 2) : "");
    const { language, path } = splitPage(address);
    const schema = await structuredPage(language, path, true);
    const pageLink = info.draft ? "Черновик · " + escape(address) : `<a href="${escape(address)}" target="_blank" rel="noopener">${escape(address)} ↗</a>`;
    return { title: "SEO · " + info.name, status: error?.status, html: back + notice + `<p>${pageLink}</p>
      <form class="edit" method="post" action="${escape(seoLink(address))}"><input type="hidden" name="revision" value="${escape(draft?.get("revision") ?? revision)}">
      <fieldset><legend>В поиске</legend><div class="fields">
      <label>SEO-заголовок (title)<input name="title" maxlength="500" value="${field("title")}" placeholder="${escape(info.name)}"></label>
      <label>SEO-описание (description)<textarea name="description" rows="3" maxlength="12000" placeholder="${escape(info.description)}">${field("description")}</textarea></label></div>
      <p>Пустые поля берут название и описание самой страницы. Эти настройки действуют только для выбранного языка.</p></fieldset>
      <fieldset><legend>Индексация</legend><div class="fields">
      <label>Индексация страницы<select name="indexing">${options([["default", info.noindex ? "По умолчанию · noindex" : "По умолчанию · index"], ["index","Разрешить · index"], ["noindex","Запретить · noindex"]],field("indexing"))}</select></label>
      <label>Переход по ссылкам<select name="following">${options([["follow","Разрешить · follow"],["nofollow","Запретить · nofollow"]],field("following"))}</select></label></div>
      <label>Канонический адрес<input name="canonical" value="${field("canonical")}" placeholder="${escape(address)}" maxlength="2000"></label></fieldset>
      <fieldset><legend>Разметка Schema.org</legend><label for="seo-schema">JSON-LD</label><textarea id="seo-schema" name="schema" rows="9" maxlength="60000" spellcheck="false">${escape(raw)}</textarea>
      <p>Вставьте объект или массив JSON. Пустое поле включает автоматическую разметку страницы.</p>
      <details><summary>Посмотреть действующую разметку</summary><pre class="whitespace-pre-wrap wrap-anywhere">${escape(JSON.stringify(schema,null,2))}</pre></details></fieldset>
      <div class="actions"><button>Сохранить</button></div></form>` };
  }
  const { page, last, total, items } = await listSeoPages(params);
  const pager = (n: number) => escape(root + "&" + new URLSearchParams({ q: params.get("q") || "", lang: params.get("lang") || "", page: String(n) }));
  return { title: "SEO страниц", html: `<p><a href="${root}&amp;robots=1">Правила robots.txt</a> · <a href="/sitemap.xml">Карта сайта</a></p>
    <form class="filters" method="get"><input type="hidden" name="section" value="seo"><label>Название или адрес<input type="search" name="q" value="${escape(params.get("q") || "")}"></label>
    <label>Язык<select name="lang">${options([["","Все языки"],["ru","Русский"],["en","English"],["zh","中文"]], params.get("lang") || "")}</select></label><button>Найти</button></form>
    <p>Найдено страниц: ${total}</p><ul class="seo-list list-none p-0">${items.map(item => `<li><a href="${escape(seoLink(item.address))}">${escape(item.name)}<small>${item.draft ? "Черновик · " : ""}${escape(item.address)}</small></a></li>`).join("")}</ul>
    ${last > 1 ? `<nav class="pager" aria-label="Страницы списка">${page > 1 ? `<a href="${pager(page-1)}">← Назад</a>` : ""}<span>${page} из ${last}</span>${page < last ? `<a href="${pager(page+1)}">Дальше →</a>` : ""}</nav>` : ""}` };
}

export async function saveSeoForm(request: Request, params: URLSearchParams): Promise<Panel | URL> {
  const draft = await readUrlEncoded(request, 256 * 1024);
  if (!draft) throw new Problem(400, "Проверьте форму.");
  try {
    const revision = version(draft.get("revision"));
    if (params.get("robots") === "1") await saveRobots(draft.get("rules"), revision);
    else {
      let schema: unknown = null;
      const raw = draft.get("schema")?.trim();
      if (raw) {
        try { schema = JSON.parse(raw); } catch { throw new Problem(422, "Проверьте синтаксис JSON-LD. Изменения не сохранены."); }
      }
      const result = await saveSeo(params.get("path") ?? "", {
        title: draft.get("title"), description: draft.get("description"), canonical: draft.get("canonical"),
        indexing: draft.get("indexing"), following: draft.get("following"), schema,
      }, revision);
      if (!result) throw new Problem(404, "Страница не найдена.");
    }
    const redirect = new URL(request.url); redirect.searchParams.set("saved", "1"); return redirect;
  } catch (e) { return seoPanel(params, draft, problem(e)); }
}
