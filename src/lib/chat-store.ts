import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ChatMessage, ChatMode, PublicChat } from "./chat-types";
import { enabledChannels } from "./notification-channels.ts";
import { aiConfigured } from "./gigachat.ts";
import { Problem } from "./problem.ts";
import { openStore, transaction } from "./store.ts";
import { publishChatChange } from "./chat-events.ts";

export const reviewMs = 7000;
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Draft = { id: string; stage: "queued" | "generating" | "review" | "failed"; body?: string; lease?: string };
type Thread = { id: string; visitorHash: string; source: string; mode: ChatMode; draft: Draft | null; due: bigint; revision: number };
export const chatVisitorKey = (token: string) => createHash("sha256").update(token).digest("hex");

async function messages(db: Prisma.TransactionClient, id: string, limit = 260): Promise<ChatMessage[]> {
  const rows = await db.chatMessage.findMany({
    where: { chat: id }, orderBy: { sequence: "desc" }, take: limit,
    select: { id: true, role: true, body: true, at: true },
  });
  return rows.reverse().map(row => ({ ...row, role: row.role as ChatMessage["role"], at: Number(row.at) }));
}

export async function visitorChat(key: string | null): Promise<PublicChat> {
  if (!key) return { status: "new", revision: 0, messages: [] };
  const db = await openStore();
  const chat = await db.chat.findUnique({ where: { visitorHash: key } }) as Thread | null;
  if (!chat) return { status: "new", revision: 0, messages: [] };
  const status = chat.mode === "manager" || !aiConfigured() || chat.draft?.stage === "failed" ? "manager" : chat.draft ? "working" : "ai";
  return { status, revision: chat.revision, messages: await messages(db, chat.id) };
}

async function append(db: Prisma.TransactionClient, chat: { id: string }, message: ChatMessage) {
  const saved = await db.chatMessage.createMany({
    data: [{ chat: chat.id, ...message }], skipDuplicates: true,
  });
  if (saved.count) return true;
  const previous = await db.chatMessage.findUnique({
    where: { chat_id: { chat: chat.id, id: message.id } }, select: { body: true, role: true },
  });
  if (previous?.body !== message.body || previous?.role !== message.role) {
    throw new Problem(409, "Не удалось повторить отправку. Отправьте сообщение ещё раз.");
  }
  return false;
}

class ChatChanged extends Error {}

async function changeChat(operation: (client: Prisma.TransactionClient) => Promise<Thread | void>) {
  for (let attempt = 0; attempt < 8; attempt++) {
    let changed: Thread | void;
    try { changed = await transaction(operation); }
    catch (error) {
      if (!(error instanceof ChatChanged)) throw error;
      continue;
    }
    if (changed) publishChatChange({ id: changed.id, visitor: changed.visitorHash });
    return;
  }
  throw new Problem(409, "Диалог изменился. Повторите отправку.");
}

async function updateChat(client: Prisma.TransactionClient, chat: Thread, data: Prisma.ChatUpdateManyMutationInput) {
  const updated = await client.chat.updateMany({
    where: { id: chat.id, revision: chat.revision }, data: { ...data, revision: { increment: 1 } },
  });
  if (!updated.count) throw new ChatChanged();
}

export function visitorSend(hash: string, source: string, id: string, body: string, accepted: boolean) {
  return changeChat(async client => {
    const now = Date.now();
    const configured = aiConfigured();
    const where = { visitorHash: hash };
    let chat = await client.chat.findUnique({ where }) as Thread | null;
    if (!chat) {
      if (!accepted) throw new Problem(422, "Подтвердите согласие перед первым сообщением.");
      await client.chat.createMany({
        data: [{ id: randomUUID(), visitorHash: hash, mode: configured ? "ai" : "manager", source, updated: now }],
        skipDuplicates: true,
      });
      chat = await client.chat.findUniqueOrThrow({ where }) as Thread;
    }
    if (!await append(client, chat, { id, role: "visitor", body, at: now })) return;
    const visitor = { chat: chat.id, role: "visitor" };
    const recent = await client.chatMessage.count({ where: { ...visitor, at: { gt: now - 60_000 } } });
    if (recent > 8) throw new Problem(429, "Сообщения отправляются слишком часто. Попробуйте через минуту.");
    const total = await client.chatMessage.count({ where: visitor });
    if (total > 120) throw new Problem(409, "Чат достиг ограничения по длине. Свяжитесь с менеджером через контакты на сайте.");
    const draft: Draft | null = configured && chat.mode === "ai" ? { id: randomUUID(), stage: "queued" } : null;
    await updateChat(client, chat, {
      draft: draft ?? Prisma.DbNull, due: draft ? now : 0, updated: now, lastVisitorPage: source,
    });
    if (enabledChannels().includes("email")) {
      await client.delivery.createMany({
        data: [{ lead: "chat/" + chat.id + "/" + id, channel: "email" }], skipDuplicates: true,
      });
    }
    return chat;
  });
}

export async function adminChat(id: string) {
  const db = await openStore();
  const chat = await db.chat.findUnique({ where: { id } }) as Thread | null;
  if (!chat) throw new Problem(404, "Диалог не найден.");
  const draft = chat.draft && {
    id: chat.draft.id, stage: chat.draft.stage,
    body: chat.draft.stage === "review" ? chat.draft.body : undefined,
    sendAt: chat.draft.stage === "review" ? Number(chat.due) : undefined,
  };
  return { id, mode: chat.mode, source: chat.source, draft, revision: chat.revision, configured: aiConfigured(), messages: await messages(db, id), now: Date.now() };
}

export async function chatList(offset: number) {
  const db = await openStore();
  const result = await db.chat.findMany({
    where: { messages: { some: {} } },
    orderBy: [{ updated: "desc" }, { id: "asc" }], take: 41, skip: offset,
    select: {
      id: true, source: true, mode: true, updated: true, draft: true,
      messages: { select: { body: true }, orderBy: { sequence: "desc" }, take: 1 },
    },
  });
  const chats = result.slice(0, 40).map(({ id, source, mode, updated, draft, messages }) => ({
    id, source, mode: mode as ChatMode, updated: Number(updated),
    stage: (draft as Draft | null)?.stage ?? null,
    summary: Array.from(messages[0].body).slice(0, 160).join(""),
  }));
  return { chats, more: result.length > 40 };
}

export function adminChange(id: string, action: { mode: ChatMode; draftId?: string } | { id: string; body: string }) {
  return changeChat(async client => {
    const chat = await client.chat.findUnique({ where: { id } }) as Thread | null;
    if (!chat) throw new Problem(404, "Диалог не найден.");
    const now = Date.now();
    if ("mode" in action) {
      if (action.draftId && (chat.draft?.stage !== "review" || chat.draft.id !== action.draftId))
        throw new Problem(409, "Черновик уже изменился. Проверьте обновлённый диалог.");
      if (action.mode === "ai" && !aiConfigured()) throw new Problem(409, "GigaChat пока не подключён.");
      if (!action.draftId && chat.mode === action.mode) return;
      const last = action.mode === "ai" ? (await messages(client, id, 1))[0] : undefined;
      const draft: Draft | null = last?.role === "visitor" ? { id: randomUUID(), stage: "queued" } : null;
      await updateChat(client, chat, { mode: action.mode, draft: draft ?? Prisma.DbNull, due: draft ? now : 0 });
      return chat;
    } else if (await append(client, chat, { ...action, role: "manager", at: now })) {
      await updateChat(client, chat, { mode: "manager", draft: Prisma.DbNull, due: 0, updated: now });
      return chat;
    }
  });
}

export async function claimDraft() {
  const db = await openStore();
  const now = Date.now();
  const candidates = await db.chat.findMany({
    where: { mode: "ai", due: { lte: now }, OR: ["queued", "generating"].map(stage => ({
      draft: { path: ["stage"], equals: stage },
    })) },
    orderBy: [{ due: "asc" }, { id: "asc" }], take: 8,
    select: { id: true, visitorHash: true, source: true, lastVisitorPage: true, revision: true, draft: true },
  });
  for (const chat of candidates) {
    const draft: Draft = { id: (chat.draft as Draft).id, stage: "generating", lease: randomUUID() };
    const claimed = await db.chat.updateMany({
      where: { id: chat.id, revision: chat.revision, mode: "ai", due: { lte: now } },
      data: { draft, due: now + 70_000, revision: { increment: 1 } },
    });
    if (!claimed.count) continue;
    publishChatChange({ id: chat.id, visitor: chat.visitorHash });
    return {
      id: chat.id, page: chat.lastVisitorPage ?? chat.source, draft, messages: await messages(db, chat.id, 16),
    };
  }
}

export async function resolveDraft(chat: string, draft: Draft, body?: string) {
  const db = await openStore();
  const value: Draft = body ? { id: draft.id, stage: "review", body } : { id: draft.id, stage: "failed" };
  if (!draft.lease) return;
  const updated = await db.chat.updateManyAndReturn({
    where: { id: chat, mode: "ai", AND: [
      { draft: { path: ["id"], equals: draft.id } },
      { draft: { path: ["lease"], equals: draft.lease } },
      { draft: { path: ["stage"], equals: "generating" } },
    ] },
    data: { draft: value, due: body ? Date.now() + reviewMs : 0, revision: { increment: 1 } },
    select: { id: true, visitorHash: true },
  });
  for (const row of updated) publishChatChange({ id: row.id, visitor: row.visitorHash });
}

export async function sendReviewedDrafts() {
  const db = await openStore();
  const now = Date.now();
  const ready = { mode: "ai", draft: { path: ["stage"], equals: "review" }, due: { lte: now } };
  const rows = await db.chat.findMany({
    where: ready, orderBy: [{ due: "asc" }, { id: "asc" }], take: 12,
    select: { id: true, visitorHash: true, revision: true, draft: true },
  });
  for (const chat of rows) {
    const draft = chat.draft as Draft & { body: string };
    const sent = await transaction(async client => {
      const claimed = await client.chat.updateMany({
        where: { ...ready, id: chat.id, revision: chat.revision },
        data: { draft: Prisma.DbNull, due: 0, updated: now, revision: { increment: 1 } },
      });
      if (claimed.count) await append(client, chat, { id: draft.id, role: "ai", body: draft.body, at: now });
      return claimed.count > 0;
    });
    if (sent) publishChatChange({ id: chat.id, visitor: chat.visitorHash });
  }
}
