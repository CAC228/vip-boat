import { authorize, sameOrigin } from "@/lib/admin-auth";
import { deleteUploadedPhoto, listUploads, upload, uploadPage } from "@/lib/uploads";
import { Problem, problem } from "@/lib/management";
import { readBody } from "@/lib/urlencoded";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const query = params.get("q") || "";
  try { return Response.json(params.has("page") ? await uploadPage(params.get("page"), query) : { items: await listUploads(query) }, { headers }); }
  catch (error) { const f = problem(error); return Response.json({ error: f.message }, { status: f.status, headers }); }
}
export async function POST(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  try {
    return Response.json(await upload(request), { status: 201, headers });
  } catch (error) {
    const f = problem(error);
    return Response.json({ error: f.message }, { status: f.status, headers });
  }
}

export async function DELETE(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (!sameOrigin(request)) return new Response(null, { status: 403, headers });
  try {
    const text = await readBody(request, 1024);
    let url: unknown;
    let confirm: unknown;
    try { ({ url, confirm } = JSON.parse(text ?? "")); }
    catch { throw new Problem(400, "Проверьте формат запроса."); }
    if (typeof url !== "string" || confirm !== url) throw new Problem(422, "Подтвердите удаление фотографии.");
    await deleteUploadedPhoto(url);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    const f = problem(error);
    return Response.json({ error: f.message }, { status: f.status, headers });
  }
}
