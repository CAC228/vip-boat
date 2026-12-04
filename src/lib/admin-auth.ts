import { createHash, timingSafeEqual } from "node:crypto";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const hash = (value: string) => createHash("sha256").update(value).digest();

export function authorize(request: Request) {
  const password = process.env.VIP_BOAT_ADMIN_PASSWORD;
  if (!password)
    return Response.json({ error: "Вход в панель отключён." }, { status: 503, headers: privateHeaders });
  const auth = request.headers.get("authorization") ?? "";
  const supplied = auth.startsWith("Basic ") ? Buffer.from(auth.slice(6), "base64").toString("utf8") : "";
  if (!timingSafeEqual(hash("admin:" + password), hash(supplied))) {
    return Response.json(
      { error: "Требуется вход." },
      {
        status: 401,
        headers: { ...privateHeaders, "WWW-Authenticate": 'Basic realm="Vip Boat", charset="UTF-8"' },
      },
    );
  }
}

export function sameOrigin(request: Request) {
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
