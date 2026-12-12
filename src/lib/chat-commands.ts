import { adminChange, adminChat, chatList, uuid, visitorChat, visitorSend } from "./chat-store";
import { Problem } from "./management";

export type ChatSubscription =
  | { kind: "visitor"; key: string }
  | { kind: "dialog"; id: string }
  | { kind: "inbox"; offset: number };

export function adminSubscription(params: URLSearchParams): Exclude<ChatSubscription, { kind: "visitor" }> {
  const id = params.get("id");
  if (id) {
    if (!uuid.test(id)) throw new Problem(404, "Диалог не найден.");
    return { kind: "dialog", id };
  }
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(params.get("page")) || 1)));
  return { kind: "inbox", offset: (page - 1) * 40 };
}

export function chatObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Problem(400, "Проверьте формат запроса.");
  return value as Record<string, unknown>;
}

function messageInput(input: Record<string, unknown>) {
  const id = typeof input.id === "string" ? input.id : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!uuid.test(id) || !body || body.length > 2000) throw new Problem(422, "Сообщение должно содержать от 1 до 2000 символов.");
  return { id, body };
}

export function chatSnapshot(subscription: ChatSubscription) {
  switch (subscription.kind) {
    case "visitor": return visitorChat(subscription.key);
    case "dialog": return adminChat(subscription.id);
    case "inbox": return chatList(subscription.offset);
  }
}

export async function chatCommand(subscription: ChatSubscription, input: Record<string, unknown>) {
  if (subscription.kind === "visitor") {
    const message = messageInput(input);
    const source = typeof input.source === "string" && input.source.length <= 180 &&
      /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?$/i.test(input.source) ? input.source : "/";
    await visitorSend(subscription.key, source.replace(/\/$/, "") || "/", message.id, message.body, input.accepted === true);
    return;
  }
  if (subscription.kind === "inbox") throw new Problem(405, "Откройте диалог для ответа.");
  const { id } = subscription;
  if (input.action === "reply") await adminChange(id, messageInput(input));
  else if (input.action === "takeover") await adminChange(id, { mode: "manager" });
  else if (input.action === "resume") await adminChange(id, { mode: "ai" });
  else if (input.action === "cancel" && typeof input.draftId === "string" && uuid.test(input.draftId))
    await adminChange(id, { mode: "manager", draftId: input.draftId });
  else throw new Problem(422, "Проверьте действие с диалогом.");
}
