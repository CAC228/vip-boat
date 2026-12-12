import { authorize, sameOrigin } from "@/lib/admin-auth";
import { catalogForOrder } from "@/lib/content";
import { isOrderedCatalog, readFleetOrder, saveFleetOrder } from "@/lib/fleet-order";
import { Problem, problem, version } from "@/lib/management";
import { readBody } from "@/lib/urlencoded";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ section: string }> };
const headers = { "Cache-Control": "private, no-store" };
async function handle(request: Request, { params }: Context) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    const { section } = await params;
    if (!isOrderedCatalog(section)) throw new Problem(404, "Каталог не найден.");
    const vessels = await catalogForOrder(section);
    if (request.method === "GET") return Response.json({
      order: vessels.map(vessel => vessel.slug), revision: (await readFleetOrder(section))?.revision ?? 0,
    }, { headers });
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    const text = await readBody(request, 32 * 1024);
    let order: unknown;
    try { order = JSON.parse(text ?? "").order; } catch { throw new Problem(400, "Проверьте формат JSON."); }
    if (!Array.isArray(order) || order.some(slug => typeof slug !== "string")) throw new Problem(422, "Передайте список адресов судов.");
    return Response.json(await saveFleetOrder(section, vessels, order, version(request.headers.get("if-match"))), { headers });
  } catch (error) {
    const result = problem(error);
    return Response.json({ error: result.message }, { status: result.status, headers });
  }
}
export const GET = handle;
export const PATCH = handle;
