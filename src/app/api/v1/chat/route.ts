import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/admin-auth";
import { chatError, chatHeaders, chatInput, messageInput, streamChat } from "@/lib/chat-http";
import { visitorChat, visitorSend } from "@/lib/chat-store";
import { Problem } from "@/lib/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cookieName = "vipboat_chat";
function credential(request: Request) {
  const match = /(?:^|;\s*)vipboat_chat=([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  return match?.[1] ?? null;
}

export async function GET(request: Request) {
  try {
    const token = credential(request);
    if (new URL(request.url).searchParams.has("stream")) {
      if (!token) throw new Problem(401, "Откройте чат ещё раз.");
      return streamChat(() => visitorChat(token), request.signal);
    }
    const response = NextResponse.json(await visitorChat(token), { headers: chatHeaders });
    if (!token) response.cookies.set(cookieName, randomBytes(32).toString("base64url"), {
      httpOnly: true, secure: new URL(process.env.VIP_BOAT_SITE_URL || request.url).protocol === "https:",
      sameSite: "lax", path: "/api/v1/chat", maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  } catch (error) { return chatError(error); }
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    const token = credential(request);
    if (!token) throw new Problem(401, "Откройте чат ещё раз.");
    const input = await chatInput(request);
    const message = messageInput(input);
    const source = typeof input.source === "string" && input.source.length <= 180 &&
      /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?$/i.test(input.source) ? input.source : "/";
    await visitorSend(token, source.replace(/\/$/, "") || "/", message.id, message.body, input.accepted === true);
    return Response.json(await visitorChat(token), { headers: chatHeaders });
  } catch (error) { return chatError(error); }
}
