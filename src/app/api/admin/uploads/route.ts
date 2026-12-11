import { authorize, sameOrigin } from "@/lib/admin-auth";
import { listUploads, upload, uploadPage } from "@/lib/uploads";
import { problem } from "@/lib/management";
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
