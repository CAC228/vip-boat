import { authorize, changePassword, sameOrigin } from "./admin-auth";
import { statuses, type Lead } from "./admin-schema";
import {
  change,
  fields,
  isResource,
  isSetting,
  item,
  items,
  lead,
  problem,
  Problem,
  setting,
  version,
} from "./management";
import { leadPage } from "./store";
import { readBody } from "./urlencoded";
import { quote } from "./enquiry-service";
import { listSeoPages } from "./admin-seo";
import { pageEditor, robotsEditor, saveSeo, saveRobots } from "./seo-settings";
import { fleetSections, isFleetSection, type FleetSection } from "@/data/rental";
import { fleetContent, saleContent } from "./content";

export type Context = { params: Promise<{ path: string[] }> };
export function pages(params: URLSearchParams) {
  function number(name: string, initial: number, max: number) {
    const raw = params.get(name);
    if (raw === null) return initial;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > max)
      throw new Problem(400, "Проверьте параметры списка.");
    return value;
  }
  return { page: number("page", 1, 1000000), limit: number("limit", 30, 200) };
}
export function enquiries(params: URLSearchParams) {
  const { page, limit } = pages(params);
  const status = params.get("status") || "";
  if (status && !Object.hasOwn(statuses, status)) throw new Problem(400, "Неизвестный статус.");
  return leadPage<Lead>((params.get("q") || "").trim().slice(0, 160), status, page, limit);
}
async function json(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Problem(415, "Нужен Content-Type application/json.");
  const text = await readBody(request, 256 * 1024);
  if (text === null) throw new Problem(413, "Слишком большой запрос.");
  try {
    return fields(JSON.parse(text));
  } catch {
    throw new Problem(400, "Проверьте формат JSON.");
  }
}

export function endpoint(admin: boolean) {
  return async (request: Request, context: Context) => {
    const headers = {
      "Cache-Control": admin ? "private, no-store" : "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    const send = (body: unknown, status = 200) =>
      Response.json(body, {
        status,
        headers: {
          ...headers,
          ...(admin && body && typeof body === "object" && "revision" in body
            ? { ETag: '"' + body.revision + '"' }
            : {}),
        },
      });
    try {
      const path = (await context.params).path;
      const password = admin && path.length === 1 && path[0] === "password" && request.method === "POST";
      if (admin) {
        const denied = await authorize(request, password);
        if (denied) return denied;
        if (request.method !== "GET" && !sameOrigin(request))
          throw new Problem(403, "Источник запроса недопустим.");
      }
      if (password) {
        const body = await json(request);
        const field = (name: string) => typeof body[name] === "string" ? body[name] as string : "";
        await changePassword(field("currentPassword"), field("newPassword"), field("confirmation"), field("setupCode"));
        return send({ saved: true });
      }
      const [group, id] = path;
      if (path.length > 2) throw new Problem(404, "Адрес не найден.");
      if (admin && group === "seo") {
        const query = new URL(request.url).searchParams;
        const address = query.get("path");
        if (id && id !== "robots") throw new Problem(404, "Адрес не найден.");
        if (request.method === "GET") {
          if (id === "robots") return send(await robotsEditor());
          if (address === null) return send(await listSeoPages(query));
          const entry = await pageEditor(address);
          if (!entry) throw new Problem(404, "Страница не найдена.");
          return send({ ...entry.config, revision: entry.revision });
        }
        if (request.method !== "PATCH") throw new Problem(405, "Метод недоступен.");
        const revision = version(request.headers.get("if-match"));
        const changes = await json(request);
        if (id === "robots") return send(await saveRobots(changes.rules, revision));
        if (address === null) throw new Problem(400, "Укажите адрес страницы.");
        const saved = await saveSeo(address, changes, revision);
        if (!saved) throw new Problem(404, "Страница не найдена.");
        return send(saved);
      }
      if (!admin && group === "estimate" && !id && request.method === "POST")
        return send(await quote(await json(request)));
      if (!isResource(group) || (!admin && group === "enquiries")) throw new Problem(404, "Раздел не найден.");
      const params = new URL(request.url).searchParams;
      const single = isSetting(group);
      if (single && id && group !== "pricing") throw new Problem(404, "Адрес не найден.");
      if (request.method === "GET") {
        if (group === "enquiries") return send(id ? await lead(id) : await enquiries(params));
        if (single || id) {
          const row = single ? await setting(group, id, !admin) : await item(group, id!);
          if (!admin && "published" in row && !row.published) throw new Problem(404, "Карточка не найдена.");
          const data = { ...row };
          if (!admin) {
            Reflect.deleteProperty(data, "revision");
            Reflect.deleteProperty(data, "published");
          }
          return send(data);
        }
        const { page, limit } = pages(params);
        const section = params.get("section"),
          query = params.get("q")?.trim().toLowerCase();
        const catalog = !admin && group === "vessels"
          ? section && isFleetSection(section)
            ? await fleetContent(section)
            : (await Promise.all((Object.keys(fleetSections) as FleetSection[]).map(section => fleetContent(section)))).flat()
          : !admin && group === "sales" ? await saleContent() : await items(group);
        const rows = catalog.filter(
          (row) =>
            (admin || row.published) &&
            (!section || ("section" in row && section === row.section)) &&
            (!query ||
              row.slug.includes(query) ||
              (typeof row.name === "string" ? row.name : row.name.ru).toLowerCase().includes(query)),
        );
        return send({
          page,
          limit,
          total: rows.length,
          items: rows.slice((page - 1) * limit, page * limit).map((row) => {
            if (admin) return row;
            const { published, revision, ...data } = row;
            void published;
            void revision;
            return data;
          }),
        });
      }
      if (!admin) throw new Problem(405, "Метод недоступен.");
      const creating = request.method === "POST";
      if (creating && (single || id || group === "enquiries"))
        throw new Problem(405, "Этот раздел не поддерживает создание.");
      if (request.method === "DELETE" && (single || !id || group === "enquiries"))
        throw new Problem(405, "Архивирование недоступно.");
      const revision = creating ? 0 : version(request.headers.get("if-match"));
      return send(
        await change(
          group,
          id,
          request.method === "DELETE" ? { published: false } : await json(request),
          revision,
          creating,
        ),
        creating ? 201 : 200,
      );
    } catch (error) {
      const failure = problem(error);
      return send({ error: failure.message }, failure.status);
    }
  };
}
