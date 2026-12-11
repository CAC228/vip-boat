import { authenticateAdmin, authorize, sameOrigin } from "@/lib/admin-auth";
import { adminSubscription, chatCommand, chatSnapshot } from "@/lib/chat-commands";
import { chatError, chatHeaders, chatInput } from "@/lib/chat-http";
import { chatPrompt, saveChatPrompt } from "@/lib/chat-settings";
import { issueChatTicket } from "@/lib/chat-ticket";
import { Problem, version } from "@/lib/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown) => Response.json(body, { headers: chatHeaders });

export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    return json(params.get("settings") === "1" ? await chatPrompt() : await chatSnapshot(adminSubscription(params)));
  } catch (error) { return chatError(error); }
}

export async function POST(request: Request) {
  const auth = await authenticateAdmin(request);
  if (auth instanceof Response) return auth;
  try {
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    const params = new URL(request.url).searchParams;
    if (params.get("settings") === "1")
      return json(await saveChatPrompt((await chatInput(request)).text, version(request.headers.get("if-match"))));
    const subscription = adminSubscription(params);
    if (params.get("socket") === "1") {
      if (subscription.kind === "dialog") await chatSnapshot(subscription);
      return json(await issueChatTicket(request, subscription, auth.revision));
    }
    if (subscription.kind !== "dialog") throw new Problem(404, "Диалог не найден.");
    await chatCommand(subscription, await chatInput(request));
    return json(await chatSnapshot(subscription));
  } catch (error) { return chatError(error); }
}
