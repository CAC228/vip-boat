import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/admin-auth";
import { chatCommand, chatSnapshot } from "@/lib/chat-commands";
import { chatError, chatHeaders, chatInput } from "@/lib/chat-http";
import { chatVisitorKey, visitorChat } from "@/lib/chat-store";
import { issueChatTicket } from "@/lib/chat-ticket";
import { Problem } from "@/lib/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cookieName = "vipboat_chat";
function credential(request: Request) {
  const match = /(?:^|;\s*)vipboat_chat=([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  return match?.[1] ?? null;
}
function json(request: Request, body: unknown, newToken?: string) {
  const response = NextResponse.json(body, { headers: chatHeaders });
  if (newToken) response.cookies.set(cookieName, newToken, {
    httpOnly: true, secure: new URL(request.headers.get("origin") || process.env.VIP_BOAT_SITE_URL || request.url).protocol === "https:",
    sameSite: "lax", path: "/api/v1/chat", maxAge: 30 * 24 * 60 * 60,
  });
  return response;
}

export async function GET(request: Request) {
  try {
    const token = credential(request);
    return json(request, await visitorChat(token && chatVisitorKey(token)), token ? undefined : randomBytes(32).toString("base64url"));
  } catch (error) { return chatError(error); }
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    const token = credential(request);
    if (new URL(request.url).searchParams.get("socket") === "1") {
      const current = token || randomBytes(32).toString("base64url");
      const subscription = { kind: "visitor" as const, key: chatVisitorKey(current) };
      return json(request, await issueChatTicket(request, subscription), token ? undefined : current);
    }
    if (!token) throw new Problem(401, "Откройте чат ещё раз.");
    const subscription = { kind: "visitor" as const, key: chatVisitorKey(token) };
    await chatCommand(subscription, await chatInput(request));
    return json(request, await chatSnapshot(subscription));
  } catch (error) { return chatError(error); }
}
