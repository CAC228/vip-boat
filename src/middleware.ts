import { NextResponse, type NextRequest } from "next/server";
import { isLanguage, languageCookie, languageOfPath, localized, type Language } from "@/data/locale";

const crawler = /bot|crawl|spider|slurp|yandex|bing|google|baidu|duckduck|facebookexternalhit|preview|lighthouse/i;

function browserLanguage(header: string | null): Language | undefined {
  const ranked = (header ?? "").split(",").map((part, index) => {
    const [tag, ...params] = part.trim().toLowerCase().split(";");
    const q = Number(params.find(param => param.trim().startsWith("q="))?.split("=")[1] ?? 1);
    return { tag, q: Number.isFinite(q) ? q : 0, index };
  }).filter(item => item.tag && item.q > 0).sort((a, b) => b.q - a.q || a.index - b.index);
  if (!ranked.length || ranked.some(item => /^(ru|uk|be|kk)\b/.test(item.tag))) return undefined;
  const first = ranked.find(item => /^(en|zh)\b/.test(item.tag) || item.tag !== "*");
  if (!first) return undefined;
  return first.tag.startsWith("zh") ? "zh" : "en";
}

function sameSite(request: NextRequest) {
  const referer = request.headers.get("referer");
  if (!referer) return undefined;
  try {
    const url = new URL(referer);
    return url.host === request.nextUrl.host ? url : undefined;
  } catch {
    return undefined;
  }
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const language = languageOfPath(pathname);
  const headers = new Headers(request.headers);
  headers.set("x-vip-language", language);
  const internal = sameSite(request);
  const saved = request.cookies.get(languageCookie)?.value;
  const remembered = saved && isLanguage(saved) ? saved : undefined;

  if (pathname === "/" && request.method === "GET" && !internal && !crawler.test(request.headers.get("user-agent") ?? "")) {
    const preferred = remembered ?? browserLanguage(request.headers.get("accept-language"));
    if (preferred && preferred !== "ru") {
      const response = NextResponse.redirect(new URL(localized(preferred) + search, request.url), 307);
      response.headers.set("Vary", "Accept-Language, Cookie");
      return response;
    }
  }

  const response = NextResponse.next({ request: { headers } });
  if (internal && languageOfPath(internal.pathname) !== language && remembered !== language)
    response.cookies.set(languageCookie, language, { path: "/", maxAge: 31536000, sameSite: "lax" });
  return response;
}

export const config = {
  matcher: ["/((?!api|admin|_next|media|uploads|menus|fonts|favicon|robots\\.txt|sitemap\\.xml|.*\\.[a-z0-9]+$).*)"],
};
