import { authorize, sameOrigin } from "@/lib/admin-auth";
import { chatError, chatHeaders, chatInput, messageInput, streamChat } from "@/lib/chat-http";
import { adminChange, adminChat, chatList, uuid } from "@/lib/chat-store";
import { chatPrompt, saveChatPrompt } from "@/lib/chat-settings";
import { Problem, version } from "@/lib/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    if (params.get("settings") === "1") return Response.json(await chatPrompt(), { headers: chatHeaders });
    const id = params.get("id");
    if (id && !uuid.test(id)) throw new Problem(404, "Диалог не найден.");
    const page = Math.max(1, Math.min(1000, Math.trunc(Number(params.get("page")) || 1)));
    const load = () => id ? adminChat(id) : chatList((page - 1) * 40);
    if (params.has("stream")) return streamChat<Awaited<ReturnType<typeof adminChat> | ReturnType<typeof chatList>>>(load, request.signal);
    return Response.json(await load(), { headers: chatHeaders });
  } catch (error) { return chatError(error); }
}

export async function POST(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    const params = new URL(request.url).searchParams;
    const input = await chatInput(request);
    if (params.get("settings") === "1")
      return Response.json(await saveChatPrompt(input.text, version(request.headers.get("if-match"))), { headers: chatHeaders });
    const id = params.get("id") ?? "";
    if (!uuid.test(id)) throw new Problem(404, "Диалог не найден.");
    if (input.action === "reply") await adminChange(id, messageInput(input));
    else if (input.action === "takeover") await adminChange(id, { mode: "manager" });
    else if (input.action === "resume") await adminChange(id, { mode: "ai" });
    else if (input.action === "cancel" && typeof input.draftId === "string" && uuid.test(input.draftId))
      await adminChange(id, { mode: "manager", draftId: input.draftId });
    else throw new Problem(422, "Проверьте действие с диалогом.");
    return Response.json(await adminChat(id), { headers: chatHeaders });
  } catch (error) { return chatError(error); }
}
