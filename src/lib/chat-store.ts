import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ChatMessage, ChatMode, PublicChat } from "./chat-types";
import { enabledChannels } from "./notification-channels";
import { aiConfigured } from "./gigachat";
import { Problem } from "./management";
import { openStore, transaction } from "./store";

export const reviewMs = 7000;
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Draft = { id: string; stage: "queued" | "generating" | "review" | "failed"; body?: string; lease?: string };
type Thread = { id: string; source: string; mode: ChatMode; draft: Draft | null; due: bigint; revision: number };
const columns = Prisma.sql`id, source, mode, draft, due, revision`;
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

async function append(db: Prisma.TransactionClient, chat: Thread, message: ChatMessage) {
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

export function visitorSend(hash: string, source: string, id: string, body: string, accepted: boolean) {
  return transaction(async client => {
    const now = Date.now();
    const configured = aiConfigured();
    const lock = async () => (await client.$queryRaw<Thread[]>`
      SELECT ${columns} FROM vip_boat_chats WHERE visitor_hash=${hash} FOR UPDATE`)[0];
    let chat = await lock();
    if (!chat) {
      if (!accepted) throw new Problem(422, "Подтвердите согласие перед первым сообщением.");
      await client.chat.createMany({
        data: [{ id: randomUUID(), visitorHash: hash, mode: configured ? "ai" : "manager", source, updated: now }],
        skipDuplicates: true,
      });
      chat = await lock();
    }
    if (!await append(client, chat, { id, role: "visitor", body, at: now })) return;
    const [quota] = await client.$queryRaw<{ recent: number; total: number }[]>`
      SELECT count(*) FILTER(WHERE at > ${now - 60_000})::int AS recent, count(*)::int AS total
      FROM vip_boat_chat_messages WHERE chat=${chat.id}::uuid AND role='visitor'`;
    if (quota.recent > 8) throw new Problem(429, "Сообщения отправляются слишком часто. Попробуйте через минуту.");
    if (quota.total > 120) throw new Problem(409, "Чат достиг ограничения по длине. Свяжитесь с менеджером через контакты на сайте.");
    const draft: Draft | null = configured && chat.mode === "ai" ? { id: randomUUID(), stage: "queued" } : null;
    await client.chat.update({ where: { id: chat.id }, data: {
      draft: draft ?? Prisma.DbNull, due: draft ? now : 0, updated: now, lastVisitorPage: source, revision: { increment: 1 },
    } });
    if (enabledChannels().includes("email")) {
      await client.delivery.createMany({
        data: [{ lead: "chat/" + chat.id + "/" + id, channel: "email" }], skipDuplicates: true,
      });
    }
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
  const result = await db.$queryRaw<{ id: string; source: string; mode: ChatMode; updated: bigint; summary: string; stage: Draft["stage"] | null }[]>`
    SELECT c.id,c.source,c.mode,c.updated,c.draft->>'stage' AS stage, left(m.body,160) AS summary
    FROM vip_boat_chats c CROSS JOIN LATERAL (
      SELECT body FROM vip_boat_chat_messages WHERE chat=c.id ORDER BY sequence DESC LIMIT 1
    ) m ORDER BY c.updated DESC, c.id LIMIT 41 OFFSET ${offset}`;
  return { chats: result.slice(0, 40).map(row => ({ ...row, updated: Number(row.updated) })), more: result.length > 40 };
}

export function adminChange(id: string, action: { mode: ChatMode; draftId?: string } | { id: string; body: string }) {
  return transaction(async client => {
    const [chat] = await client.$queryRaw<Thread[]>`
      SELECT ${columns} FROM vip_boat_chats WHERE id=${id}::uuid FOR UPDATE`;
    if (!chat) throw new Problem(404, "Диалог не найден.");
    const now = Date.now();
    if ("mode" in action) {
      if (action.draftId && (chat.draft?.stage !== "review" || chat.draft.id !== action.draftId))
        throw new Problem(409, "Черновик уже изменился. Проверьте обновлённый диалог.");
      if (action.mode === "ai" && !aiConfigured()) throw new Problem(409, "GigaChat пока не подключён.");
      if (!action.draftId && chat.mode === action.mode) return;
      const last = action.mode === "ai" ? (await messages(client, id, 1))[0] : undefined;
      const draft: Draft | null = last?.role === "visitor" ? { id: randomUUID(), stage: "queued" } : null;
      await client.chat.update({ where: { id }, data: {
        mode: action.mode, draft: draft ?? Prisma.DbNull, due: draft ? now : 0, revision: { increment: 1 },
      } });
    } else if (await append(client, chat, { ...action, role: "manager", at: now })) {
      await client.chat.update({ where: { id }, data: {
        mode: "manager", draft: Prisma.DbNull, due: 0, updated: now, revision: { increment: 1 },
      } });
    }
  });
}

export async function claimDraft() {
  const db = await openStore();
  const lease = randomUUID();
  const now = Date.now();
  const [chat] = await db.$queryRaw<{ id: string; page: string; draft: Draft }[]>`
    WITH next AS (SELECT id FROM vip_boat_chats WHERE mode='ai' AND draft->>'stage' IN ('queued','generating')
      AND due <= ${now} ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE vip_boat_chats c SET draft=jsonb_build_object('id',c.draft->>'id','stage','generating','lease',${lease}::text), due=${now + 70_000}, revision=c.revision+1
    FROM next WHERE c.id=next.id RETURNING c.id, COALESCE(c.last_visitor_page, c.source) AS page, c.draft`;
  return chat && { ...chat, messages: await messages(db, chat.id, 16) };
}

export async function resolveDraft(chat: string, draft: Draft, body?: string) {
  const db = await openStore();
  const value: Draft = body ? { id: draft.id, stage: "review", body } : { id: draft.id, stage: "failed" };
  if (!draft.lease) return;
  await db.chat.updateMany({
    where: { id: chat, mode: "ai", AND: [
      { draft: { path: ["id"], equals: draft.id } },
      { draft: { path: ["lease"], equals: draft.lease } },
      { draft: { path: ["stage"], equals: "generating" } },
    ] },
    data: { draft: value, due: body ? Date.now() + reviewMs : 0, revision: { increment: 1 } },
  });
}

export function sendReviewedDrafts() {
  return transaction(async client => {
    const now = Date.now();
    const rows = await client.$queryRaw<(Thread & { draft: Draft & { body: string } })[]>`
      SELECT ${columns} FROM vip_boat_chats WHERE mode='ai' AND draft->>'stage'='review' AND due <= ${now}
      ORDER BY due LIMIT 12 FOR UPDATE SKIP LOCKED`;
    for (const chat of rows) {
      await append(client, chat, { id: chat.draft.id, role: "ai", body: chat.draft.body, at: now });
      await client.chat.update({ where: { id: chat.id }, data: {
        draft: Prisma.DbNull, due: 0, updated: now, revision: { increment: 1 },
      } });
    }
  });
}
