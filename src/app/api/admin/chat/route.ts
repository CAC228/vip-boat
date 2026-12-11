import { adminRevision, authenticateAdmin, authorize, sameOrigin } from "@/lib/admin-auth";
import { adminSubscription, chatCommand, chatSnapshot } from "@/lib/chat-commands";
import { chatError, chatHeaders, chatInput } from "@/lib/chat-http";
import { chatPrompt, saveChatPrompt } from "@/lib/chat-settings";
import { issueChatTicket, issuePromptTicket, takePromptTicket } from "@/lib/chat-ticket";
import { Problem, version } from "@/lib/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown) => Response.json(body, { headers: chatHeaders });
const savePrompt = async (request: Request) =>
  json(await saveChatPrompt((await chatInput(request)).text, version(request.headers.get("if-match"))));

export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    return json(params.get("settings") === "1" ? await chatPrompt() : await chatSnapshot(adminSubscription(params)));
  } catch (error) { return chatError(error); }
}

export async function POST(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const settings = params.get("settings") === "1";
    const ticket = settings && request.headers.get("x-chat-prompt-ticket");
    if (ticket) {
      if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
      const revision = await takePromptTicket(request, ticket);
      if (revision === undefined || revision !== await adminRevision())
        throw new Problem(401, "Вход для сохранения истёк. Повторите попытку.");
      return await savePrompt(request);
    }
    const auth = await authenticateAdmin(request);
    if (auth instanceof Response) return auth;
    if (!sameOrigin(request)) throw new Problem(403, "Источник запроса недопустим.");
    if (settings) return params.get("ticket") === "1" ? json(await issuePromptTicket(request, auth.revision)) : await savePrompt(request);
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
